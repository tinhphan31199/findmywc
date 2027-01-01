const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
function loadTs(relative) {
  const file = path.resolve(root, relative);
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  const localRequire = (name) => {
    if (name.startsWith('.')) {
      const target = path.resolve(path.dirname(file), name);
      const resolved = fs.existsSync(target + '.ts') ? target + '.ts' : target + '.tsx';
      return loadTs(path.relative(root, resolved));
    }
    return require(name);
  };
  vm.runInThisContext(
    '(function(require,module,exports){' + source + '\n})',
    { filename: file },
  )(localRequire, module, module.exports);
  return module.exports;
}

function read(relative) {
  return fs.readFileSync(path.resolve(root, relative), 'utf8');
}

function loadModule(relative, overrides = {}) {
  const cache = new Map();
  function load(rel) {
    const file = path.resolve(root, rel);
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
      },
    }).outputText;
    const localRequire = (name) => {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      if (name.startsWith('.')) {
        const target = path.resolve(path.dirname(file), name);
        const resolved = fs.existsSync(target + '.ts') ? target + '.ts' : target + '.tsx';
        return load(path.relative(root, resolved));
      }
      return require(name);
    };
    vm.runInThisContext(
      '(function(require,module,exports){' + source + '\n})',
      { filename: file },
    )(localRequire, module, module.exports);
    return module.exports;
  }
  return load(relative);
}

/**
 * Chỉ giữ phần mã: comment được phép nhắc tới chính điều mã cấm làm
 * ("không gọi Gemini Cloud") nên soi comment sẽ cho kết quả sai.
 */
function code(relative) {
  return read(relative)
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
}

const SPEC_BODY =
  'Thiết bị của bạn hiện chưa hỗ trợ Gemini Nano hoặc model AI chưa sẵn sàng. Bạn chưa thể sử dụng tính năng tìm kiếm bằng AI.';

// ---------------------------------------------------------------- prompt/parse

test('prompt forbids invented coordinates and demands bare JSON', () => {
  const { buildWcSearchPrompt } = loadTs('src/utils/aiQuery.ts');
  const prompt = buildWcSearchPrompt('  WC   sạch\nmiễn phí  ');
  assert.match(prompt, /chỉ trả về một object JSON/i);
  assert.match(prompt, /KHÔNG tự tạo latitude hay longitude/);
  // Câu hỏi được gọn khoảng trắng/ký tự điều khiển trước khi đưa vào prompt.
  assert.match(prompt, /Yêu cầu của người dùng: "WC sạch miễn phí"/);
});

test('prompt caps long input', () => {
  const { buildWcSearchPrompt, AI_QUERY_MAX } = loadTs('src/utils/aiQuery.ts');
  const prompt = buildWcSearchPrompt('a'.repeat(AI_QUERY_MAX * 3));
  assert.ok(prompt.includes('a'.repeat(AI_QUERY_MAX)));
  assert.ok(!prompt.includes('a'.repeat(AI_QUERY_MAX + 1)));
});

test('prompt guides conversational reply and urgency without coordinates', () => {
  const { buildWcSearchPrompt } = loadTs('src/utils/aiQuery.ts');
  const prompt = buildWcSearchPrompt('Cứu tôi, tìm WC gấp!');
  assert.match(prompt, /urgent/);
  assert.match(prompt, /reply/);
  assert.match(prompt, /cảm thán/i);
  assert.match(prompt, /KHÔNG tự tạo latitude hay longitude/);
});

test('parseAiCriteria reads reply and forces nearest sorting when urgent', () => {
  const { parseAiCriteria, AI_REPLY_MAX } = loadTs('src/utils/aiQuery.ts');
  const res = parseAiCriteria(
    JSON.stringify({
      urgent: true,
      sortBy: 'rating',
      isFree: true,
      reply: '  Bạn bình tĩnh nhé!\nMình tìm ngay.  ',
    }),
  );
  assert.equal(res.ok, true);
  assert.equal(res.urgent, true);
  assert.equal(res.criteria.sortBy, 'distance');
  assert.equal(res.criteria.isFree, true);
  assert.equal(res.reply, 'Bạn bình tĩnh nhé! Mình tìm ngay.');

  const long = parseAiCriteria(JSON.stringify({ reply: 'a'.repeat(AI_REPLY_MAX + 40) }));
  assert.equal(long.ok, true);
  assert.equal(long.reply.length, AI_REPLY_MAX);
  const plain = parseAiCriteria('{"isFree":true}');
  assert.equal(plain.urgent, false);
  assert.equal(plain.reply, undefined);
});

test('detectUserTone recognises urgency, exclamations and accents', () => {
  const { detectUserTone, fallbackAiReply } = loadTs('src/utils/aiQuery.ts');
  assert.deepEqual(detectUserTone('Tìm WC gấp quá!!!'), {
    urgent: true,
    exclamatory: true,
  });
  assert.equal(detectUserTone('Cứu tôi với').urgent, true);
  assert.equal(detectUserTone('tim wc gap').urgent, true);
  assert.equal(detectUserTone('Trời ơi!').exclamatory, true);
  assert.equal(detectUserTone('WC sạch miễn phí').urgent, false);
  assert.equal(detectUserTone('WC sạch miễn phí').exclamatory, false);
  assert.ok(fallbackAiReply({ urgent: true, exclamatory: true }));
  assert.equal(fallbackAiReply({ urgent: false, exclamatory: false }), undefined);
});

test('parseAiCriteria rejects empty and non-JSON answers', () => {
  const { parseAiCriteria } = loadTs('src/utils/aiQuery.ts');
  assert.equal(parseAiCriteria('').ok, false);
  assert.equal(parseAiCriteria(null).reason, 'empty');
  assert.equal(parseAiCriteria('Mình không rõ ý bạn').ok, false);
  assert.equal(parseAiCriteria('{"radius": }').reason, 'json');
  const array = parseAiCriteria('[1,2]');
  // sliceJson cắt từ "{" tới "}" nên mảng bị loại ngay ở bước JSON, không vào tới
  // nhánh shape — cả hai đường đều phải trả message an toàn cho người dùng.
  assert.equal(array.ok, false);
  assert.equal(array.reason, 'json');
  assert.match(array.message, /JSON/);
});

test('parseAiCriteria tolerates markdown fences and trailing prose', () => {
  const { parseAiCriteria } = loadTs('src/utils/aiQuery.ts');
  const res = parseAiCriteria('```json\n{"isFree": true}\n```\nHy vọng giúp ích!');
  assert.equal(res.ok, true);
  assert.equal(res.criteria.isFree, true);
});

test('parseAiCriteria drops model-made coordinates and reports them', () => {
  const { parseAiCriteria } = loadTs('src/utils/aiQuery.ts');
  const res = parseAiCriteria(
    '{"latitude":10.7,"longitude":106.6,"lat":1,"lng":2,"radius":900}',
  );
  assert.equal(res.ok, true);
  assert.deepEqual(res.ignored.sort(), ['lat', 'latitude', 'lng', 'longitude']);
  assert.equal(res.criteria.latitude, undefined);
  assert.equal(res.criteria.longitude, undefined);
  assert.equal(res.criteria.radius, 900);
});

test('parseAiCriteria clamps radius, normalises facilities, coerces booleans', () => {
  const { parseAiCriteria, RADIUS_MAX, RADIUS_MIN } = loadTs('src/utils/aiQuery.ts');
  assert.equal(parseAiCriteria('{"radius":50000}').criteria.radius, RADIUS_MAX);
  assert.equal(parseAiCriteria('{"radius":5}').criteria.radius, RADIUS_MIN);
  assert.equal(parseAiCriteria('{"radius":"abc"}').criteria.radius, undefined);
  assert.equal(parseAiCriteria('{"isFree":"có"}').criteria.isFree, true);
  assert.equal(parseAiCriteria('{"openNow":"0"}').criteria.openNow, undefined);
  const fac = parseAiCriteria(
    '{"facilities":[" WiFi ","wifi","sạch",7,"x1","x2","x3","x4"]}',
  ).criteria.facilities;
  assert.deepEqual(fac, ['wifi', 'sạch', 'x1', 'x2', 'x3', 'x4']);
});

test('parseAiCriteria drops explicit false booleans so model defaults cannot hard-filter', () => {
  const { parseAiCriteria } = loadTs('src/utils/aiQuery.ts');
  const res = parseAiCriteria(
    '{"isFree":false,"openNow":true,"wheelchair":false,"radius":5000}',
  );
  assert.equal(res.ok, true);
  assert.equal(res.criteria.isFree, undefined);
  assert.equal('isFree' in res.criteria, false);
  assert.equal(res.criteria.openNow, true);
  assert.equal(res.criteria.wheelchair, undefined);
  assert.equal('wheelchair' in res.criteria, false);
});

test('parseAiCriteria maps cong cong/public facility tokens to PUBLIC type', () => {
  const { parseAiCriteria } = loadTs('src/utils/aiQuery.ts');
  const a = parseAiCriteria('{"facilities":["công cộng"],"openNow":true}').criteria;
  assert.equal(a.toiletType, 'PUBLIC');
  assert.deepEqual(a.facilities, []);
  const b = parseAiCriteria('{"facilities":["cong cong","sạch"]}').criteria;
  assert.equal(b.toiletType, 'PUBLIC');
  assert.deepEqual(b.facilities, ['sạch']);
  const c = parseAiCriteria('{"toiletType":"MALL","facilities":["Public"]}').criteria;
  assert.equal(c.toiletType, 'MALL');
  assert.deepEqual(c.facilities, []);
});

test('parseAiCriteria treats null/blank radius as unspecified and falls back to smart', () => {
  const { parseAiCriteria } = loadTs('src/utils/aiQuery.ts');
  for (const raw of [
    '{"radius":null}',
    '{"radius":""}',
    '{"radius":true}',
    '{"radius":"abc"}',
  ]) {
    const res = parseAiCriteria(raw);
    assert.equal(res.ok, true);
    assert.equal(res.criteria.radius, undefined, raw);
    assert.equal(res.criteria.sortBy, 'smart', raw);
  }
  // Chuỗi số vẫn được nhận như trước.
  assert.equal(parseAiCriteria('{"radius":"1500"}').criteria.radius, 1500);
});

test('parseAiCriteria keeps only known toiletType values and query', () => {
  const { parseAiCriteria } = loadTs('src/utils/aiQuery.ts');
  assert.equal(parseAiCriteria('{"toiletType":"park"}').criteria.toiletType, 'PARK');
  assert.equal(
    parseAiCriteria('{"toiletType":"gas station"}').criteria.toiletType,
    'GAS_STATION',
  );
  // Enum lạ: backend sẽ bỏ + báo ignored, client không được giữ để hiện chip giả.
  assert.equal(parseAiCriteria('{"toiletType":"CASTLE"}').criteria.toiletType, undefined);
  assert.equal(parseAiCriteria('{"toiletType":"2 wrong"}').criteria.toiletType, undefined);
  assert.equal(parseAiCriteria('{"place":"Chợ Bến Thành"}').criteria.query, 'Chợ Bến Thành');
  assert.equal(parseAiCriteria('{"query":"   "}').criteria.query, undefined);
});

test('sortBy falls back sensibly per spec', () => {
  const { parseAiCriteria } = loadTs('src/utils/aiQuery.ts');
  assert.equal(parseAiCriteria('{}').criteria.sortBy, 'smart');
  assert.equal(parseAiCriteria('{"sortBy":"closest"}').criteria.sortBy, 'smart');
  assert.equal(parseAiCriteria('{"sortBy":"RATING"}').criteria.sortBy, 'rating');
  // Bán kính rõ ràng mà không nêu sort -> tìm gần nhất.
  assert.equal(parseAiCriteria('{"radius":1200}').criteria.sortBy, 'distance');
});

test('criteria echo labels are Vietnamese and mention radius/sort', () => {
  const { describeCriteria, formatRadius, describeIgnoredCriteria } = loadTs('src/utils/aiQuery.ts');
  const labels = describeCriteria({
    isFree: true,
    wheelchair: true,
    radius: 1500,
    facilities: [],
    toiletType: 'PARK',
    query: 'Thảo Điền',
    sortBy: 'distance',
  });
  assert.deepEqual(labels, [
    'Miễn phí',
    'Cho người khuyết tật',
    'park',
    'Quanh “Thảo Điền”',
    'Bán kính 1.5 km',
    'Ưu tiên gần nhất',
  ]);
  assert.equal(formatRadius(800), '800 m');
  assert.equal(formatRadius(2000), '2 km');
  assert.deepEqual(
    describeIgnoredCriteria([
      'radius',
      'sortBy',
      'toiletType',
      'facilities:wifi',
      'facilities:sạch',
      'facilities:wifi',
    ]),
    ['bán kính', 'cách sắp xếp', 'loại WC', 'wifi', 'sạch'],
  );
  assert.deepEqual(describeIgnoredCriteria(['facilities:wifi', 'facilities']), [
    'wifi',
    'tiêu chí phụ khác',
  ]);
});

// ------------------------------------------------------- native module (Kotlin)

test('native module maps every ML Kit FeatureStatus per spec §3.1', () => {
  // Soi bản đã bỏ comment: giữa "=>" và "Availability(" có ghi chú giải thích.
  const kt = code('modules/device-ai/android/src/main/java/expo/modules/deviceai/DeviceAIManager.kt');
  const maps = (feature, status) =>
    assert.match(
      kt,
      new RegExp(`FeatureStatus\\.${feature}\\s*->\\s*Availability\\(\\s*DeviceAIStatus\\.${status}`),
      `${feature} must map to ${status}`,
    );
  maps('AVAILABLE', 'READY');
  maps('DOWNLOADABLE', 'NOT_READY');
  maps('DOWNLOADING', 'NOT_READY');
  maps('UNAVAILABLE', 'NOT_SUPPORTED');
  assert.match(kt, /catch \(t: Throwable\)[\s\S]*DeviceAIStatus\.ERROR/);
  // checkStatus() là suspend: gọi nó từ fun thường là lỗi biên dịch Kotlin.
  assert.match(kt, /private suspend fun readStatus/);
  // Không được đoán theo tên máy/danh sách thiết bị cố định.
  assert.doesNotMatch(kt, /Build\.MODEL|MANUFACTURER/i);
  // Model phải được đóng khi lỗi/hủy để không giữ session AICore.
  assert.match(kt, /\.close\(\)/);
});

test('DOWNLOADABLE runs the documented ML Kit download() flow', () => {
  const kt = code('modules/device-ai/android/src/main/java/expo/modules/deviceai/DeviceAIManager.kt');
  assert.match(kt, /import com\.google\.mlkit\.genai\.common\.DownloadStatus/);
  // Tài liệu Google: DOWNLOADABLE -> gọi download() và collect DownloadStatus.
  assert.match(kt, /\.download\(\)\.collect\s*\{/);
  for (const status of [
    'DownloadStarted',
    'DownloadProgress',
    'DownloadCompleted',
    'DownloadFailed',
  ]) {
    assert.ok(kt.includes(`DownloadStatus.${status}`), `${status} missing`);
  }
  assert.match(kt, /totalBytesDownloaded/);
  assert.match(kt, /status\.e\.message/);
  // Chỉ một lượt tải tại một thời điểm, và vẫn NOT_READY tới khi AVAILABLE.
  assert.match(kt, /if \(downloadJob\?\.isActive == true\) return/);
});

test('expo module exposes the three spec functions with the agreed shape', () => {
  const kt = read('modules/device-ai/android/src/main/java/expo/modules/deviceai/DeviceAIModule.kt');
  for (const fn of ['checkAvailability', 'recheckAvailability', 'generateContent']) {
    assert.ok(kt.includes(`AsyncFunction("${fn}")`), `${fn} missing`);
  }
  for (const key of ['"supported"', '"available"', '"status"', '"message"']) {
    assert.ok(kt.includes(key), `${key} missing`);
  }
  assert.match(read('modules/device-ai/expo-module.config.json'), /DeviceAIModule/);
});

test('dependency is the on-device ML Kit GenAI lib only, no cloud SDK', () => {
  const gradle = read('modules/device-ai/android/build.gradle');
  assert.match(gradle, /com\.google\.mlkit:genai-prompt/);
  assert.doesNotMatch(gradle, /generativeai|google\.ai\.generativelanguage/i);
  // expo-module-gradle-plugin fail ở bước cấu hình nếu thiếu hai dòng này.
  assert.match(gradle, /defaultConfig \{[\s\S]*versionCode \d+[\s\S]*versionName "/);
  // Module tự khai minSdk cao hơn app thì manifest merger chặn cả bản build.
  assert.doesNotMatch(gradle, /minSdkVersion/);
});

// ------------------------------------------------------------ JS bridge/store

test('DeviceAIService never falls back to a cloud model', () => {
  const svc = code('src/services/DeviceAIService.ts');
  const flow = code('src/services/aiSearch.ts');
  assert.doesNotMatch(svc, /fetch\(|axios|generativelanguage|Gemini Cloud|api\.google/i);
  assert.doesNotMatch(flow, /fetch\(|axios|generativelanguage|Gemini Cloud|api\.google/i);
  // Không có module (iOS/OTA/APK cũ) -> NOT_SUPPORTED, không ném lỗi.
  assert.match(svc, /status: "NOT_SUPPORTED"/);
  assert.ok(svc.includes('export const NOT_READY_MESSAGE'));
  assert.ok(svc.includes(SPEC_BODY));
});

test('availability store is in-memory only and re-derives READY', () => {
  const store = read('src/stores/deviceAi.ts');
  assert.doesNotMatch(store, /AsyncStorage| MMKV|persist\(/);
  assert.match(store, /status: "CHECKING"/);
  assert.match(store, /export function isAiSearchReady/);
  assert.match(store, /state\.status === "READY" && state\.available === true/);
});

test('runtime re-checks on start and on resume from background', () => {
  const runtime = read('src/components/DeviceAIRuntime.tsx');
  assert.match(runtime, /AppState\.addEventListener\("change"/);
  assert.match(runtime, /void refresh\(\);/);
  assert.match(runtime, /if \(state === "active"\) void refresh\(true\)/);
  assert.match(read('App.tsx'), /<DeviceAIRuntime \/>/);
});

// ---------------------------------------------------------------------- UI gate

test('AI sheet shows the prompt only when READY and the spec copy otherwise', () => {
  // Thứ tự dựng cây chỉ có nghĩa trên phần mã: header comment nhắc tới cả hai chuỗi.
  const sheet = code('src/components/AiSearchSheet.tsx');
  assert.match(sheet, /const ready = status === "READY"/);
  assert.match(sheet, /\) : !ready \? \(/);
  const checking = sheet.indexOf('status === "CHECKING"');
  const locked = sheet.indexOf('AI Search không khả dụng');
  const input = sheet.indexOf('<BottomSheetTextInput');
  assert.ok(locked > checking, 'locked copy must render after the checking branch');
  assert.ok(input > locked, 'prompt input must only exist in the READY branch');
  assert.match(sheet, /lockedTitle/);
  assert.ok(sheet.includes('NOT_READY_MESSAGE'));
  assert.match(sheet, /export const AiSearchSheet = forwardRef/);
});

test('map screen entry replaces the address sheet slot with AI search', () => {
  const screen = read('src/screens/NearbyMapScreen.tsx');
  assert.match(screen, /import \{ AiSearchSheet \} from "\.\.\/components\/AiSearchSheet";/);
  assert.match(screen, /<AiSearchSheet[\s\S]*?ref=\{aiRef\}/);
  assert.match(screen, /onPress=\{\(\) => aiRef\.current\?\.snapToIndex\(0\)\}/);
  assert.match(screen, /accessibilityLabel="Tìm WC bằng AI"/);
  // Sheet địa chỉ vẫn tới được từ trạng thái AI chưa khả dụng.
  assert.match(screen, /onOpenAddress=\{\(\) => \{/);
});

test('address sheet syncs with the AI sheet: content-fit height and native CTA', () => {
  const sheet = read('src/components/AddressSearchSheet.tsx');
  assert.match(sheet, /enableDynamicSizing/);
  assert.match(sheet, /maxDynamicContentSize=\{maxDynamicContentSize\}/);
  assert.doesNotMatch(sheet, /snapPoints=\{snapPoints\}/);
  // Nút ảnh addressFind đúc sẵn nhãn "Tìm WC bằng AI" -> thay bằng CTA native.
  assert.doesNotMatch(sheet, /ArtButton/);
  assert.doesNotMatch(sheet, /addressFind/);
  assert.doesNotMatch(sheet, /addressRetry/);
  assert.match(sheet, /Tìm địa chỉ/);
  assert.match(sheet, /<CloseGlyph size=\{20\}/);
  assert.match(sheet, /accessibilityLabel="Đóng tìm kiếm theo địa chỉ"/);
});

test('start point sheet uses the unified content-fit sheet format', () => {
  const sheet = read('src/components/StartPointSheet.tsx');
  assert.match(sheet, /enableDynamicSizing/);
  assert.match(sheet, /maxDynamicContentSize=\{maxDynamicContentSize\}/);
  assert.doesNotMatch(sheet, /snapPoints=/);
  assert.doesNotMatch(sheet, /SNAP_POINTS/);
  assert.doesNotMatch(sheet, /ArtButton/);
  assert.match(sheet, /borderTopWidth: 3,/);
  assert.match(sheet, /borderTopColor: colors\.aqua,/);
  assert.match(sheet, /borderTopLeftRadius: radius\.sheet/);
  assert.match(sheet, /<CloseGlyph size=\{20\} color=\{colors\.body\} \/>/);
  assert.match(sheet, /accessibilityLabel="Đóng chọn điểm đi"/);
  assert.match(sheet, /Chọn địa chỉ làm điểm xuất phát\./);
  assert.match(sheet, /accessibilityLabel="Xóa điểm đi"/);
  assert.match(sheet, /accessibilityLabel="Thử lại tìm địa chỉ điểm đi"/);
  assert.match(sheet, /Chọn điểm này/);
});

test('filter sheet uses the unified content-fit sheet format and native buttons', () => {
  const sheet = read('src/components/FilterSheet.tsx');
  assert.match(sheet, /enableDynamicSizing/);
  assert.match(sheet, /maxDynamicContentSize=\{maxDynamicContentSize\}/);
  assert.doesNotMatch(sheet, /snapPoints=/);
  assert.doesNotMatch(sheet, /BottomSheetBackdrop/);
  assert.doesNotMatch(sheet, /ArtButton/);
  assert.doesNotMatch(sheet, /filterApply/);
  assert.doesNotMatch(sheet, /filterClear/);
  assert.doesNotMatch(sheet, /filterApplyBusy/);
  assert.match(sheet, /borderTopWidth: 3,/);
  assert.match(sheet, /borderTopColor: colors\.aqua,/);
  assert.match(sheet, /borderTopLeftRadius: radius\.sheet/);
  assert.match(sheet, /<CloseGlyph size=\{20\} color=\{colors\.body\} \/>/);
  assert.match(sheet, /accessibilityLabel="Đóng bộ lọc"/);
  assert.match(sheet, /accessibilityLabel="Quay lại bộ lọc"/);
  assert.match(sheet, /Áp dụng khu vực/);
  assert.match(sheet, /accessibilityLabel="Xóa bộ lọc"/);
  assert.match(sheet, /Chọn tỉnh \/ thành phố/);
  assert.match(sheet, /Chọn phường \/ xã/);
});

test('WC list sheet uses the unified content-fit sheet format and native CTAs', () => {
  const screen = read('src/screens/NearbyMapScreen.tsx');
  assert.match(screen, /enableDynamicSizing/);
  assert.match(screen, /maxDynamicContentSize=\{listMaxContentSize\}/);
  assert.doesNotMatch(screen, /listSnaps/);
  assert.doesNotMatch(screen, /snapToIndex\(2\)/);
  assert.doesNotMatch(screen, /homeRetry/);
  assert.doesNotMatch(screen, /homeWiden/);
  assert.doesNotMatch(screen, /sheetHandleWrap/);
  assert.doesNotMatch(screen, /stateGhost:/);
  assert.match(screen, /borderTopWidth: 3,/);
  assert.match(screen, /borderTopColor: colors\.aqua,/);
  assert.match(screen, /borderTopLeftRadius: radius\.sheet/);
  assert.match(screen, /onPress=\{\(\) => listRef\.current\?\.close\(\)\}/);
  assert.match(screen, /<CloseGlyph size=\{20\} color=\{colors\.body\} \/>/);
  assert.match(screen, /accessibilityLabel="Đóng danh sách WC"/);
  assert.match(screen, /WC quanh đây/);
  assert.match(screen, /accessibilityLabel="Thử lại"/);
  assert.match(screen, /accessibilityLabel="Nới rộng 5km"/);
  assert.match(screen, /accessibilityLabel="Xóa hết bộ lọc"/);
});

test('inference failures trigger an availability recheck, not a retry elsewhere', () => {
  const sheet = read('src/components/AiSearchSheet.tsx');
  assert.match(sheet, /result\.modelIssue/);
  assert.match(sheet, /await reportInferenceFailure\(result\.message\)/);
});

test('AI flow surfaces backend ignored criteria and allows retrying inference errors', () => {
  const flow = read('src/services/aiSearch.ts');
  assert.match(flow, /serverIgnored: result\.ignored/);
  const api = read('src/services/toilets.ts');
  assert.match(api, /aiSearch\([\s\S]*?Promise<AiSearchResponse>/);
  const sheet = read('src/components/AiSearchSheet.tsx');
  assert.match(sheet, /describeIgnoredCriteria\(outcome\.serverIgnored\)/);
  // Lỗi inference sau recheck vẫn READY phải có nút Thử lại như parse/network.
  assert.match(
    sheet,
    /outcome\.stage === "parse" \|\|[\s\S]*?outcome\.stage === "network" \|\|[\s\S]*?outcome\.stage === "inference"/,
  );
});

// -------------------------------------------------------------- api + backend

test('client posts criteria plus the real device position, never model coords', () => {
  const api = read('src/services/toilets.ts');
  assert.match(api, /api\.post<AiSearchResponse>\("\/toilets\/ai-search"/);
  assert.match(api, /location,/);
  assert.match(api, /currentLocation/);
  const flow = read('src/services/aiSearch.ts');
  // Origin bắt buộc có: không gửi tìm kiếm với tọa độ thiếu.
  assert.match(flow, /if \(!origin\)/);
  assert.match(
    flow,
    /toiletApi\.aiSearch\(\s*criteria,\s*origin,\s*20,\s*currentLocation \?\? null,?\s*\)/,
  );
  const sheet = read('src/components/AiSearchSheet.tsx');
  assert.match(sheet, /runAiWcSearch\(text, origin, userLocation\)/);
});

test('runAiWcSearch returns conversational reply and sends current location', async () => {
  const calls = { generate: [], api: [] };
  const mod = loadModule('src/services/aiSearch.ts', {
    './DeviceAIService': {
      DeviceAIError: class DeviceAIError extends Error {},
      generateDeviceAIContent: async (prompt) => {
        calls.generate.push(prompt);
        return JSON.stringify({
          urgent: true,
          sortBy: 'rating',
          isFree: true,
          reply: '  Bạn bình tĩnh nhé! Mình tìm WC gần nhất ngay.  ',
        });
      },
    },
    './toilets': {
      toiletApi: {
        aiSearch: async (...args) => {
          calls.api.push(args);
          return { items: [], total: 0, ignored: [] };
        },
      },
    },
  });
  const origin = { latitude: 10.77, longitude: 106.7 };
  const current = { latitude: 10.78, longitude: 106.71 };
  const res = await mod.runAiWcSearch('Cứu tôi với, tìm WC gấp!!!', origin, current);
  assert.equal(res.ok, true);
  assert.equal(res.reply, 'Bạn bình tĩnh nhé! Mình tìm WC gần nhất ngay.');
  assert.equal(res.urgent, true);
  assert.equal(res.criteria.sortBy, 'distance');
  assert.equal(res.criteria.isFree, true);
  assert.equal(calls.api.length, 1);
  const [criteria, location, limit, currentLocation] = calls.api[0];
  assert.equal(criteria.sortBy, 'distance');
  assert.deepEqual(location, origin);
  assert.equal(limit, 20);
  assert.deepEqual(currentLocation, current);
});

test('runAiWcSearch supplies fallback reply for urgent text missing reply', async () => {
  const calls = [];
  const mod = loadModule('src/services/aiSearch.ts', {
    './DeviceAIService': {
      DeviceAIError: class DeviceAIError extends Error {},
      generateDeviceAIContent: async () => '{"isFree":true}',
    },
    './toilets': {
      toiletApi: {
        aiSearch: async (...args) => {
          calls.push(args);
          return { items: [], total: 0, ignored: [] };
        },
      },
    },
  });
  const origin = { latitude: 10.77, longitude: 106.7 };
  const res = await mod.runAiWcSearch('tìm gấp WC miễn phí', origin, null);
  assert.equal(res.ok, true);
  assert.equal(res.criteria.sortBy, 'distance');
  assert.equal(res.criteria.isFree, true);
  assert.match(res.reply, /gấp|ưu tiên/i);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][3], null);
});

test('runAiWcSearch searches nearest for urgent non-JSON, normal still fails parse', async () => {
  const calls = [];
  const mod = loadModule('src/services/aiSearch.ts', {
    './DeviceAIService': {
      DeviceAIError: class DeviceAIError extends Error {},
      generateDeviceAIContent: async () => 'Trời ơi, bạn bình tĩnh!',
    },
    './toilets': {
      toiletApi: {
        aiSearch: async (...args) => {
          calls.push(args);
          return { items: [], total: 0, ignored: [] };
        },
      },
    },
  });
  const origin = { latitude: 10.77, longitude: 106.7 };
  const urgent = await mod.runAiWcSearch('Trời ơi cứu tôi!!!', origin, origin);
  assert.equal(urgent.ok, true);
  assert.equal(urgent.criteria.sortBy, 'distance');
  assert.equal(urgent.criteria.isFree, undefined);
  assert.ok(urgent.reply);
  assert.equal(calls.length, 1);

  const normal = await mod.runAiWcSearch('WC sạch miễn phí', origin, null);
  assert.equal(normal.ok, false);
  assert.equal(normal.stage, 'parse');
  assert.equal(calls.length, 1);
});

test('AI sheet shows conversational reply right below the search button', () => {
  const sheet = read('src/components/AiSearchSheet.tsx');
  const button = sheet.indexOf('accessibilityLabel="Tìm WC bằng AI"');
  const reply = sheet.indexOf('styles.replyBox');
  const count = sheet.indexOf('styles.count');
  assert.ok(button >= 0 && reply > button && count > reply, 'reply must sit below search button');
  assert.match(sheet, /outcome\.reply/);
  assert.match(sheet, /accessibilityLiveRegion="polite"/);
  assert.match(sheet, /replyText:/);
});

test('backend re-validates the AI payload and pins the origin server-side', () => {
  const schema = read('../wc-finder-api/app/schemas/toilet.py');
  assert.match(schema, /class AiSearchCriteria[\s\S]*?"extra": "ignore"/);
  assert.doesNotMatch(schema.split('class AiSearchCriteria')[1].split('class AiSearchLocation')[0], /latitude: float/);
  assert.match(schema, /class AiSearchLocation[\s\S]*latitude: float = Field\(ge=-90, le=90\)/);
  assert.match(
    schema,
    /current_location: AiSearchLocation \| None = Field\(default=None, alias="currentLocation"\)/,
  );
  const route = read('../wc-finder-api/app/api/routes/toilets.py');
  assert.match(route, /@router\.post\("\/ai-search"\)\n@limiter\.limit\("30\/minute"\)/);
  assert.match(route, /lat, lng = resolve_search_origin\(body\.location, body\.current_location\)/);
  assert.match(route, /lat=lat, lng=lng/);
  // AI đi chung luồng Nearby đã kiểm chứng, không có đường vòng riêng.
  assert.match(route, /def nearby\(request: Request[\s\S]*return _nearby_search\(/);
});

// ------------------------------------------------------- voice search (Android)

test('native module exposes Android voice recognition with cleanup', () => {
  const kt = code(
    'modules/device-ai/android/src/main/java/expo/modules/deviceai/VoiceSearchManager.kt',
  );
  assert.match(kt, /SpeechRecognizer\.createSpeechRecognizer\(/);
  assert.match(kt, /RecognizerIntent\.ACTION_RECOGNIZE_SPEECH/);
  assert.match(kt, /RecognizerIntent\.EXTRA_LANGUAGE_MODEL/);
  assert.match(kt, /DEFAULT_LANGUAGE = "vi-VN"/);
  assert.match(kt, /Manifest\.permission\.RECORD_AUDIO/);
  for (const callback of ['onResults', 'onError', 'onEndOfSpeech', 'onPartialResults']) {
    assert.ok(kt.includes(`override fun ${callback}(`), `${callback} missing`);
  }
  // Recognizer luôn được giải phóng và phiên cũ không thể ghi đè kết quả mới.
  assert.match(kt, /speech\.destroy\(\)/);
  assert.match(kt, /sessionId \+= 1/);
  assert.match(kt, /main\.post\s*\{/);
  assert.match(kt, /CODE_NO_MATCH/);
  assert.match(kt, /CODE_TIMEOUT/);
  assert.match(kt, /CODE_CANCELLED/);

  const mod = read(
    'modules/device-ai/android/src/main/java/expo/modules/deviceai/DeviceAIModule.kt',
  );
  for (const fn of ['startVoiceRecognition', 'stopVoiceRecognition', 'cancelVoiceRecognition']) {
    assert.ok(mod.includes(`AsyncFunction("${fn}")`), `${fn} missing`);
  }
  assert.match(mod, /voiceManager\.start\(context, languageTag, promise\)/);
  assert.match(mod, /voiceManager\.shutdown\(\)/);
});

test('voiceSearch service drives native recognizer with vi-VN and trims text', async () => {
  const calls = [];
  const native = {
    startVoiceRecognition: async (lang) => {
      calls.push(lang);
      return { text: '  WC sạch miễn phí  ' };
    },
    stopVoiceRecognition: async () => {},
    cancelVoiceRecognition: async () => {},
  };
  const mod = loadModule('src/services/voiceSearch.ts', {
    'react-native': { Platform: { OS: 'android' } },
    'expo-modules-core': { requireNativeModule: () => native },
    '../utils/permissions': { ensureMicrophonePermission: async () => true },
  });
  assert.equal(mod.isVoiceSearchAvailable(), true);
  assert.deepEqual(await mod.startVoiceSearch(), {
    ok: true,
    text: 'WC sạch miễn phí',
  });
  assert.deepEqual(calls, ['vi-VN']);
});

test('voiceSearch service maps permission, native and cancel failures', async () => {
  const noopNative = {
    startVoiceRecognition: async () => {
      throw new Error('should not start without permission');
    },
    stopVoiceRecognition: async () => {},
    cancelVoiceRecognition: async () => {},
  };
  const denied = loadModule('src/services/voiceSearch.ts', {
    'react-native': { Platform: { OS: 'android' } },
    'expo-modules-core': { requireNativeModule: () => noopNative },
    '../utils/permissions': { ensureMicrophonePermission: async () => false },
  });
  const deniedResult = await denied.startVoiceSearch();
  assert.equal(deniedResult.ok, false);
  assert.equal(deniedResult.reason, 'permission');

  const errorNative = {
    ...noopNative,
    startVoiceRecognition: async () => {
      throw Object.assign(new Error('Không nghe rõ, bạn thử nói lại nhé.'), {
        code: 'E_VOICE_NO_MATCH',
      });
    },
  };
  const failed = loadModule('src/services/voiceSearch.ts', {
    'react-native': { Platform: { OS: 'android' } },
    'expo-modules-core': { requireNativeModule: () => errorNative },
    '../utils/permissions': { ensureMicrophonePermission: async () => true },
  });
  const failedResult = await failed.startVoiceSearch();
  assert.equal(failedResult.ok, false);
  assert.equal(failedResult.reason, 'no_match');
  assert.match(failedResult.message, /Không nghe rõ/);

  let grantPermission;
  const permission = new Promise((resolve) => {
    grantPermission = resolve;
  });
  let startCount = 0;
  const cancelNative = {
    ...noopNative,
    startVoiceRecognition: async () => {
      startCount += 1;
      return { text: 'xin chào' };
    },
  };
  const cancelled = loadModule('src/services/voiceSearch.ts', {
    'react-native': { Platform: { OS: 'android' } },
    'expo-modules-core': { requireNativeModule: () => cancelNative },
    '../utils/permissions': { ensureMicrophonePermission: () => permission },
  });
  const pending = cancelled.startVoiceSearch();
  cancelled.cancelVoiceSearch();
  grantPermission(true);
  const cancelledResult = await pending;
  assert.equal(cancelledResult.ok, false);
  assert.equal(cancelledResult.reason, 'cancelled');
  assert.equal(startCount, 0);

  const unsupported = loadModule('src/services/voiceSearch.ts', {
    'react-native': { Platform: { OS: 'ios' } },
    'expo-modules-core': { requireNativeModule: () => noopNative },
    '../utils/permissions': { ensureMicrophonePermission: async () => true },
  });
  assert.equal(unsupported.isVoiceSearchAvailable(), false);
  assert.equal((await unsupported.startVoiceSearch()).reason, 'unsupported');
});

test('microphone permission, manifest and config plugin are enabled for voice', () => {
  const app = JSON.parse(read('app.json'));
  assert.ok(
    !app.expo.android.blockedPermissions.includes('android.permission.RECORD_AUDIO'),
  );
  assert.ok(app.expo.android.permissions.includes('RECORD_AUDIO'));
  assert.ok(
    app.expo.plugins.some(
      (plugin) =>
        (Array.isArray(plugin) ? plugin[0] : plugin) ===
        './plugins/withAndroidVoiceSearch',
    ),
  );

  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /<uses-permission android:name="android\.permission\.RECORD_AUDIO"\/>/);
  assert.doesNotMatch(manifest, /RECORD_AUDIO" tools:node="remove"/);
  assert.match(manifest, /<action android:name="android\.speech\.RecognitionService"\/>/);

  const plugin = read('plugins/withAndroidVoiceSearch.js');
  assert.ok(plugin.includes('android.permission.RECORD_AUDIO'));
  assert.ok(plugin.includes('android.speech.RecognitionService'));
  assert.match(plugin, /entry\?\.\$\?\.\["android:name"\] !== RECORD_AUDIO/);

  const perms = read('src/utils/permissions.ts');
  assert.match(perms, /PermissionsAndroid\.PERMISSIONS\.RECORD_AUDIO/);
  assert.match(perms, /askPermission\(MICROPHONE_PRIMER\)/);
  assert.match(perms, /kind: "microphone" as const/);
  assert.match(perms, /PermissionsAndroid\.RESULTS\.NEVER_ASK_AGAIN/);

  const store = read('src/stores/permissionDialog.ts');
  assert.match(store, /"microphone"/);
  const dialog = read('src/components/PermissionDialog.tsx');
  assert.match(dialog, /microphone: colors\.sunny/);
  assert.match(dialog, /<MicGlyph/);
});

test('AI sheet offers mic input only when READY and cancels sessions on close', () => {
  const sheet = code('src/components/AiSearchSheet.tsx');
  assert.match(sheet, /isVoiceSearchAvailable\(\)/);
  assert.match(sheet, /const toggleVoice = useCallback/);
  assert.match(sheet, /await startVoiceSearch\(\)/);
  assert.match(sheet, /stopVoiceSearch\(\)/);
  assert.match(sheet, /cancelVoiceSearch\(\)/);
  assert.match(sheet, /voiceAvailable \? \(/);
  assert.match(sheet, /listening \? "Dừng nghe giọng nói" : "Tìm kiếm bằng giọng nói"/);
  assert.match(sheet, /setQuestion\(text\);/);
  assert.match(sheet, /void ask\(text\);/);
  // Mic nằm trong nhánh READY (sau khối khoá) và phiên nghe bị hủy khi đóng/unmount.
  const locked = sheet.indexOf('AI Search không khả dụng');
  const mic = sheet.indexOf('styles.micBtn');
  assert.ok(locked >= 0 && mic > locked, 'mic button must be inside READY branch');
  assert.match(
    sheet,
    /useEffect\(\(\) => \{\s*return \(\) => \{[\s\S]*?cancelVoiceSearch\(\);/,
  );
  assert.match(sheet, /resetVoiceSession\(\);/);
  assert.match(sheet, /if \(!ready \|\| running \|\| !voiceAvailable\) return;/);
});

test('AI sheet trigger and header use the dedicated AI sparkle icon', () => {
  const icon = read('src/components/AiSparkIcon.tsx');
  assert.match(icon, /export function AiSparkIcon/);
  assert.match(icon, /LinearGradient/);
  assert.match(icon, /<Stop /);

  const screen = read('src/screens/NearbyMapScreen.tsx');
  assert.match(screen, /import \{ AiSparkIcon \} from "\.\.\/components\/AiSparkIcon";/);
  const start = screen.indexOf('style={styles.searchScan}');
  const button = screen.slice(start, start + 500);
  assert.match(button, /<AiSparkIcon size=\{40\} \/>/);
  assert.doesNotMatch(button, /<ArtIcon name="star"/);
  assert.match(screen, /searchScan:\s*\{[\s\S]*?backgroundColor: colors\.primaryDeep/);
  assert.match(screen, /accessibilityLabel="Tìm WC bằng AI"/);

  const sheet = read('src/components/AiSearchSheet.tsx');
  assert.match(sheet, /<AiSparkIcon size=\{32\} \/>/);
});
