// Backport of react-native-maps PR #5913 (fixed in 1.29.5): on Android
// Fabric, custom marker views are snapshotted into a bitmap sized from the
// Yoga box alone, which clips the rendered bitmap (markers show only their
// top-left corner). 1.29.x cannot build on RN 0.79 (needs RN 0.80 cmake
// helpers), so patch 1.20.1's MapMarker.java in place. Idempotent.
const fs = require("fs");
const path = require("path");

const file = path.join(
  __dirname,
  "..",
  "node_modules/react-native-maps/android/src/main/java/com/rnmaps/maps/MapMarker.java",
);

if (!fs.existsSync(file)) process.exit(0);
let src = fs.readFileSync(file, "utf8");
if (src.includes("expandSnapshotSizeFromSubtree")) process.exit(0);

const edits = [
  [
    "import android.view.View;\nimport android.widget.LinearLayout;",
    "import android.view.View;\nimport android.view.ViewGroup;\nimport android.widget.LinearLayout;",
  ],
  [
    "  private Bitmap mLastBitmapCreated = null;\n\n  private void clearDrawableCache() {",
    `  private Bitmap mLastBitmapCreated = null;

  // Walks the subtree to find the union of descendant bounds for bitmap sizing.
  // Uses only laid-out dimensions — do NOT call View#measure() here (Fabric assertion).
  private void expandSnapshotSizeFromSubtree(View view, int offsetX, int offsetY, int[] outWh) {
    int w = view.getWidth() > 0 ? view.getWidth() : view.getMeasuredWidth();
    int h = view.getHeight() > 0 ? view.getHeight() : view.getMeasuredHeight();
    outWh[0] = Math.max(outWh[0], offsetX + w);
    outWh[1] = Math.max(outWh[1], offsetY + h);
    if (view instanceof ViewGroup) {
      ViewGroup group = (ViewGroup) view;
      for (int i = 0; i < group.getChildCount(); i++) {
        View child = group.getChildAt(i);
        expandSnapshotSizeFromSubtree(child, offsetX + child.getLeft(), offsetY + child.getTop(), outWh);
      }
    }
  }

  private void clearDrawableCache() {`,
  ],
  [
    "    int width = this.width <= 0 ? 100 : this.width;\n    int height = this.height <= 0 ? 100 : this.height;\n    this.buildDrawingCache();",
    `    int width = this.width <= 0 ? 100 : this.width;
    int height = this.height <= 0 ? 100 : this.height;

    // Bitmap must cover laid-out custom-marker subtree; Yoga box alone can be too small (Fabric).
    if (hasCustomMarkerView) {
      int[] expanded = new int[] { width, height };
      for (int i = 0; i < getChildCount(); i++) {
        View child = getChildAt(i);
        if (child instanceof MapCallout) {
          continue;
        }
        expandSnapshotSizeFromSubtree(child, child.getLeft(), child.getTop(), expanded);
      }
      width = expanded[0];
      height = expanded[1];
    }

    if (width <= 0) {
      width = 100;
    }
    if (height <= 0) {
      height = 100;
    }

    this.buildDrawingCache();`,
  ],
];

for (const [from, to] of edits) {
  if (!src.includes(from)) {
    console.error(
      "[patch-react-native-maps] Anchor not found; react-native-maps layout changed? " +
        "Re-check the marker bitmap fix against the installed version.",
    );
    process.exit(1);
  }
  src = src.replace(from, to);
}

fs.writeFileSync(file, src);
console.log("[patch-react-native-maps] MapMarker.java marker bitmap fix applied.");
