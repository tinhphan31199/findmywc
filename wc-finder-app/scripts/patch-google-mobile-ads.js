// RN 0.79 codegen không parse được tên type có namespace (CodegenTypes.UnsafeObject):
// parser đọc typeName.name của TSQualifiedName ra undefined rồi throw
// "Unrecognized generic type 'undefined'". react-native-google-mobile-ads@16.5.0
// chỉ dùng namespace đó ở NativeAppModule.ts — đổi sang import trực tiếp như các
// spec khác của chính thư viện. Idempotent.
const fs = require("fs");
const path = require("path");

const file = path.join(
  __dirname,
  "..",
  "node_modules/react-native-google-mobile-ads/src/specs/modules/NativeAppModule.ts",
);

if (!fs.existsSync(file)) process.exit(0);
let src = fs.readFileSync(file, "utf8");
if (!src.includes("CodegenTypes.")) process.exit(0);

const edits = [
  [
    "import type { CodegenTypes } from 'react-native';",
    "import type { UnsafeObject } from 'react-native/Libraries/Types/CodegenTypes';",
  ],
];

for (const [from, to] of edits) {
  if (!src.includes(from)) {
    console.error(
      "[patch-google-mobile-ads] Anchor not found; NativeAppModule.ts changed? " +
        "Re-check against the installed react-native-google-mobile-ads version.",
    );
    process.exit(1);
  }
  src = src.replace(from, to);
}

src = src.replaceAll("CodegenTypes.UnsafeObject", "UnsafeObject");
fs.writeFileSync(file, src);
console.log(
  "[patch-google-mobile-ads] NativeAppModule.ts uses direct UnsafeObject import.",
);
