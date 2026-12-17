// expo-image@2.4.1 luôn kéo AVIF decoder (libavif_android.so ~1,6 MB) và
// penfeizhou Glide plugin dò AVIF bằng native AvifDecoder.isAvifImage() cho
// mọi ảnh đi qua Glide. APK đã loại libavif_android.so (xem
// plugins/withAndroidGradleTuning.js) nên phải tắt đường dò AVIF trong các
// request Glide của expo-image để jpg/png/webp không gọi native bị thiếu.
// Idempotent.
const fs = require("fs");
const path = require("path");

const dir = path.join(
  __dirname,
  "..",
  "node_modules/expo-image/android/src/main/java/expo/modules/image",
);
const wrapperFile = path.join(dir, "ExpoImageViewWrapper.kt");
const loadTaskFile = path.join(dir, "ImageLoadTask.kt");

if (!fs.existsSync(wrapperFile) || !fs.existsSync(loadTaskFile)) {
  process.exit(0);
}

const MARKER = "DISABLE_ANIMATION_AVIF_DECODER";

function patchFile(file, edits) {
  let src = fs.readFileSync(file, "utf8");
  if (src.includes(MARKER)) {
    return false;
  }
  for (const [from, to] of edits) {
    if (!src.includes(from)) {
      console.error(
        `[patch-expo-image-avif] Anchor not found in ${path.basename(file)}; ` +
          "re-check against the installed expo-image version.",
      );
      process.exit(1);
    }
    src = src.replace(from, to);
  }
  fs.writeFileSync(file, src);
  return true;
}

const wrapperChanged = patchFile(wrapperFile, [
  [
    "import com.bumptech.glide.request.RequestOptions\n",
    "import com.bumptech.glide.request.RequestOptions\n" +
      "import com.github.penfeizhou.animation.glide.AnimationDecoderOption\n",
  ],
  [
    "    private fun createNewRequestManager(activity: Activity): RequestManager = Glide.with(activity)\n",
    "    private fun createNewRequestManager(activity: Activity): RequestManager = Glide.with(activity)\n" +
      "      .applyDefaultRequestOptions(\n" +
      "        RequestOptions().set(AnimationDecoderOption.DISABLE_ANIMATION_AVIF_DECODER, true)\n" +
      "      )\n",
  ],
]);

const loadTaskChanged = patchFile(loadTaskFile, [
  [
    "import com.bumptech.glide.Glide\n",
    "import com.bumptech.glide.Glide\n" +
      "import com.bumptech.glide.request.RequestOptions\n" +
      "import com.github.penfeizhou.animation.glide.AnimationDecoderOption\n",
  ],
  [
    "        Glide\n" +
      "          .with(context)\n" +
      "          .asDrawable()\n",
    "        Glide\n" +
      "          .with(context)\n" +
      "          .applyDefaultRequestOptions(\n" +
      "            RequestOptions().set(AnimationDecoderOption.DISABLE_ANIMATION_AVIF_DECODER, true)\n" +
      "          )\n" +
      "          .asDrawable()\n",
  ],
]);

if (wrapperChanged || loadTaskChanged) {
  console.log(
    "[patch-expo-image-avif] Disabled penfeizhou AVIF probe on expo-image Glide requests.",
  );
}
