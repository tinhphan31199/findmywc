// expo-image@2.4.1 luôn kéo AVIF decoder (libavif_android.so ~1,6 MB) và
// penfeizhou Glide plugin dò AVIF bằng native AvifDecoder.isAvifImage() cho
// mọi ảnh đi qua Glide. APK đã loại libavif_android.so (xem
// plugins/withAndroidGradleTuning.js) nên phải tắt đường dò AVIF trong các
// request Glide của expo-image để jpg/png/webp không gọi native bị thiếu.
// Ngoài ra Glide avif-integration prepend AvifByteBufferBitmapDecoder: handles()
// gọi native isAvifImage() cho MỌI ảnh ByteBuffer (không có option tắt) nên
// phải bỏ hẳn dependency để kapt không đăng ký AvifGlideModule nữa.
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
const buildGradleFile = path.join(
  __dirname,
  "..",
  "node_modules/expo-image/android/build.gradle",
);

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

const GRADLE_MARKER = "DISABLE_GLIDE_AVIF_INTEGRATION";
const AVIF_INTEGRATION_DEP =
  'implementation "com.github.bumptech.glide:avif-integration:${GLIDE_VERSION}"';

let gradleChanged = false;
if (fs.existsSync(buildGradleFile)) {
  let gradle = fs.readFileSync(buildGradleFile, "utf8");
  if (!gradle.includes(GRADLE_MARKER)) {
    if (!gradle.includes(AVIF_INTEGRATION_DEP)) {
      console.error(
        "[patch-expo-image-avif] avif-integration dependency not found in " +
          "expo-image android/build.gradle; re-check against the installed version.",
      );
      process.exit(1);
    }
    gradle = gradle.replace(
      AVIF_INTEGRATION_DEP,
      `// ${GRADLE_MARKER}: ${AVIF_INTEGRATION_DEP}`,
    );
    fs.writeFileSync(buildGradleFile, gradle);
    gradleChanged = true;
  }
}

if (wrapperChanged || loadTaskChanged || gradleChanged) {
  console.log(
    "[patch-expo-image-avif] Disabled penfeizhou AVIF probe + Glide avif-integration on expo-image.",
  );
}
