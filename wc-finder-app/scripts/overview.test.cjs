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

const DAY = 24 * 60 * 60 * 1000;
const at = (now, dayOffset, hour = 12, minute = 0) => {
  const d = new Date(now);
  d.setDate(d.getDate() - dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d.getTime();
};

test('parseOverviewStats accepts only non-negative integer totals', () => {
  const { parseOverviewStats } = loadTs('src/utils/cityOverview.ts');
  assert.deepEqual(parseOverviewStats({ total_toilets: 1248 }), { total_toilets: 1248 });
  assert.deepEqual(parseOverviewStats({ total_toilets: 0, extra: 'ok' }), { total_toilets: 0 });
  for (const bad of [
    null,
    undefined,
    {},
    { total_toilets: -1 },
    { total_toilets: 1.5 },
    { total_toilets: NaN },
    { total_toilets: Infinity },
    { total_toilets: '12' },
  ]) {
    assert.equal(parseOverviewStats(bad), null);
  }
});

test('formatOverviewCount groups thousands with dots and degrades to a dash', () => {
  const { formatOverviewCount } = loadTs('src/utils/cityOverview.ts');
  assert.equal(formatOverviewCount(1248), '1.248');
  assert.equal(formatOverviewCount(0), '0');
  assert.equal(formatOverviewCount(999), '999');
  assert.equal(formatOverviewCount(1000000), '1.000.000');
  for (const bad of [null, undefined, NaN, -1, Infinity]) {
    assert.equal(formatOverviewCount(bad), '—');
  }
});

test('formatRadius shows metres under 1 km and tidy kilometres', () => {
  const { formatRadius } = loadTs('src/utils/cityOverview.ts');
  assert.equal(formatRadius(500), '500 m');
  assert.equal(formatRadius(999), '999 m');
  assert.equal(formatRadius(1000), '1 km');
  assert.equal(formatRadius(2000), '2 km');
  assert.equal(formatRadius(5000), '5 km');
  assert.equal(formatRadius(1500), '1,5 km');
  assert.equal(formatRadius(2500), '2,5 km');
  for (const bad of [0, -100, NaN, null, undefined]) {
    assert.equal(formatRadius(bad), '');
  }
});

test('formatClock renders local 24h HH:MM and handles invalid input', () => {
  const { formatClock } = loadTs('src/utils/cityOverview.ts');
  const stamp = new Date(2026, 11, 29, 9, 5, 30).getTime();
  assert.equal(formatClock(stamp), '09:05');
  assert.equal(formatClock(new Date(2026, 11, 29, 21, 41)), '21:41');
  assert.equal(formatClock(null), '');
  assert.equal(formatClock(NaN), '');
});

test('formatUpdatedLine combines clock and radius without fake data', () => {
  const { formatUpdatedLine } = loadTs('src/utils/cityOverview.ts');
  const stamp = new Date(2026, 11, 29, 9, 41).getTime();
  assert.equal(formatUpdatedLine(stamp, 1000), 'Cập nhật 09:41 · bán kính 1 km');
  assert.equal(formatUpdatedLine(null, 2000), 'Đang cập nhật · bán kính 2 km');
  assert.equal(formatUpdatedLine(stamp, 0), 'Cập nhật 09:41');
  assert.equal(formatUpdatedLine(undefined, 0), 'Đang cập nhật');
});

test('computeStreak counts consecutive review or check-in days', () => {
  const { computeStreak } = loadTs('src/utils/cityOverview.ts');
  const now = new Date(2026, 11, 29, 12, 0, 0);
  const entry = (type, dayOffset) => ({ type, title: 'x', createdAt: at(now, dayOffset) });
  assert.equal(computeStreak([], now), 0);
  assert.equal(
    computeStreak([entry('favorite', 0), entry('search', 1)], now),
    0,
  );
  assert.equal(
    computeStreak([
      entry('review', 0),
      entry('checkin', 1),
      entry('review', 2),
      entry('favorite', 3),
    ], now),
    3,
  );
  assert.equal(
    computeStreak([entry('review', 1), entry('checkin', 2), entry('review', 3)], now),
    3,
  );
  assert.equal(
    computeStreak([
      entry('review', 0),
      { type: 'checkin', title: 'same day', createdAt: at(now, 0, 8) },
      entry('review', 2),
    ], now),
    1,
  );
});

test('offlineMeter reports download, cached coverage and empty states', () => {
  const { offlineMeter } = loadTs('src/utils/cityOverview.ts');
  assert.deepEqual(
    offlineMeter({ savedCount: 0, downloading: true, downloadProgress: { loaded: 3, total: 10 } }),
    { ratio: 0.3, percent: 30 },
  );
  assert.deepEqual(
    offlineMeter({ savedCount: 8, downloading: false, lastDownloadCount: 10 }),
    { ratio: 0.8, percent: 80 },
  );
  assert.deepEqual(
    offlineMeter({ savedCount: 18, downloading: false, lastDownloadCount: null }),
    { ratio: 1, percent: 100 },
  );
  assert.deepEqual(
    offlineMeter({ savedCount: 0, downloading: false, lastDownloadCount: 10 }),
    { ratio: 0, percent: 0 },
  );
  assert.deepEqual(
    offlineMeter({ savedCount: 12, downloading: false, lastDownloadCount: 10 }),
    { ratio: 1, percent: 100 },
  );
  assert.deepEqual(
    offlineMeter({ savedCount: 2, downloading: true, downloadProgress: { loaded: 0, total: 0 } }),
    { ratio: 0, percent: 0 },
  );
});

test('favoritePostcards keeps up to three clean place names', () => {
  const { favoritePostcards } = loadTs('src/utils/cityOverview.ts');
  const items = [
    { name: 'Vườn Tao Đàn' },
    { name: 'Nhà vệ sinh công cộng (10.7679, 106.6890)' },
    { name: '  ' },
    { name: 'Bến Thành' },
    { name: 'Chợ Lớn' },
  ];
  assert.deepEqual(favoritePostcards(items), [
    'Vườn Tao Đàn',
    'Nhà vệ sinh công cộng',
    'Bến Thành',
  ]);
  assert.deepEqual(favoritePostcards([], 3), []);
  assert.deepEqual(favoritePostcards([{ name: 'Một chỗ' }], 1), ['Một chỗ']);
});

test('buildActivityTrail keeps 3 meaningful stops from the last 7 days', () => {
  const { buildActivityTrail } = loadTs('src/utils/cityOverview.ts');
  const now = new Date(2026, 11, 29, 12, 0, 0);
  const nowMs = now.getTime();
  const items = [
    { id: 'a', type: 'favorite', title: 'Vườn Tao Đàn', createdAt: nowMs - 2 * 60 * 60 * 1000 },
    { id: 'b', type: 'checkin', title: 'Check-in Bến Thành', createdAt: at(now, 1, 18) },
    { id: 'c', type: 'review', title: 'Đánh giá 5★ Bến Thành', createdAt: at(now, 3, 9) },
    { id: 'd', type: 'search', title: 'Tìm WC gần đây', createdAt: nowMs - 5 * 60 * 1000 },
    { id: 'e', type: 'favorite', title: 'Quá cũ', createdAt: at(now, 8, 9) },
    { id: 'f', type: 'unfavorite', title: 'Bỏ lưu', createdAt: nowMs - 10 * 60 * 1000 },
  ];
  const trail = buildActivityTrail(items, nowMs);
  assert.deepEqual(trail, [
    {
      id: 'a',
      label: 'Đã lưu Vườn Tao Đàn',
      timeLabel: '2 giờ trước',
      tone: 'pink',
      icon: 'heart',
    },
    {
      id: 'b',
      label: 'Check-in Bến Thành',
      timeLabel: 'Hôm qua',
      tone: 'mint',
      icon: 'check',
    },
    {
      id: 'c',
      label: 'Đánh giá 5 sao',
      timeLabel: '3 ngày trước',
      tone: 'sunny',
      icon: 'star',
    },
  ]);
  assert.equal(buildActivityTrail(items, nowMs, 2).length, 2);
  assert.equal(buildActivityTrail(items, nowMs, 0).length, 0);
  assert.deepEqual(buildActivityTrail([], nowMs), []);
});

test('trail time labels cover just-now, minutes and clipped labels', () => {
  const { buildActivityTrail } = loadTs('src/utils/cityOverview.ts');
  const now = new Date(2026, 11, 29, 12, 0, 0).getTime();
  const trail = buildActivityTrail([
    {
      id: 'newest',
      type: 'checkin',
      title: 'Check-in Chợ Bến Thành (10.7721, 106.6980)',
      createdAt: now - 20 * 1000,
    },
    {
      id: 'fav',
      type: 'favorite',
      title: 'Đã lưu Thảo Cầm Viên',
      createdAt: now - 12 * 60 * 1000,
    },
    {
      id: 'review4',
      type: 'review',
      title: 'Đánh giá 4★ Hồ Con Rùa',
      createdAt: now - 3 * DAY,
    },
  ], now);
  assert.equal(trail[0].timeLabel, 'vừa xong');
  assert.equal(trail[0].label, 'Check-in Chợ Bến Thành');
  assert.equal(trail[1].timeLabel, '12 phút trước');
  assert.equal(trail[1].label, 'Đã lưu Thảo Cầm Viên');
  assert.equal(trail[2].label, 'Đánh giá 4 sao');
});

test('buildJourney maps levels, XP, progress and streak labels', () => {
  const { buildJourney } = loadTs('src/utils/cityOverview.ts');
  const mid = buildJourney({
    points: 240,
    contributions: 12,
    level: { code: 'CONTRIBUTOR', name: 'Contributor', min_points: 100, icon: 'compass' },
    next_level: { code: 'GUARDIAN', name: 'Guardian', min_points: 300, icon: 'shield' },
    points_to_next: 60,
    progress: 0.7,
  }, 3);
  assert.equal(mid.levelNumber, 2);
  assert.equal(mid.levelName, 'Người đóng góp');
  assert.equal(mid.levelIcon, 'compass');
  assert.equal(mid.points, 240);
  assert.equal(mid.xpLabel, '240/300 XP');
  assert.equal(mid.xpRemainingLabel, 'còn 60 XP');
  assert.equal(mid.progress, 0.7);
  assert.equal(mid.streakLabel, 'Chuỗi 3 ngày');
  assert.equal(mid.contributions, 12);

  const starter = buildJourney({
    points: 40,
    contributions: 1,
    level: { code: 'EXPLORER', name: 'Explorer', min_points: 0, icon: 'sprout' },
    next_level: { code: 'CONTRIBUTOR', name: 'Contributor', min_points: 100, icon: 'compass' },
    points_to_next: 60,
    progress: 0.4,
  }, 0);
  assert.equal(starter.levelName, 'Nhà thám hiểm');
  assert.equal(starter.levelNumber, 1);
  assert.equal(starter.xpLabel, '40/100 XP');
  assert.equal(starter.xpRemainingLabel, 'còn 60 XP');
  assert.equal(starter.streakLabel, 'Chưa có chuỗi');

  const top = buildJourney({
    points: 360,
    contributions: 30,
    level: { code: 'GUARDIAN', name: 'Guardian', min_points: 300, icon: 'shield' },
    next_level: null,
    points_to_next: 0,
    progress: 1,
  }, 1);
  assert.equal(top.levelNumber, 3);
  assert.equal(top.levelName, 'Người gìn giữ');
  assert.equal(top.xpLabel, '360 XP');
  assert.equal(top.xpRemainingLabel, 'Đã đạt cấp tối đa');
  assert.equal(top.progress, 1);
  assert.equal(top.streakLabel, 'Chuỗi 1 ngày');
  assert.equal(top.streak, 1);
});

test('buildJourney clamps bad progress and handles missing stats safely', () => {
  const { buildJourney } = loadTs('src/utils/cityOverview.ts');
  const clamped = buildJourney({
    points: 120,
    level: { code: 'CONTRIBUTOR', name: 'Contributor', min_points: 100 },
    next_level: { code: 'GUARDIAN', name: 'Guardian', min_points: 300 },
    points_to_next: 180,
    progress: 2,
  }, 2);
  assert.equal(clamped.progress, 1);
  assert.equal(clamped.xpLabel, '120/300 XP');

  const fallback = buildJourney(undefined, 0);
  assert.equal(fallback.levelNumber, 1);
  assert.equal(fallback.levelName, 'Nhà thám hiểm');
  assert.equal(fallback.xpLabel, '0 XP');
  assert.equal(fallback.streakLabel, 'Chưa có chuỗi');
});

test('formatCitySticker derives a compact sticker from province or address', () => {
  const { formatCitySticker } = loadTs('src/utils/cityOverview.ts');
  assert.equal(formatCitySticker('Thành phố Hồ Chí Minh'), 'TP.HCM');
  assert.equal(formatCitySticker('TP. HCM'), 'TP.HCM');
  assert.equal(formatCitySticker('Hồ Chí Minh'), 'TP.HCM');
  assert.equal(formatCitySticker('Hà Nội'), 'HÀ NỘI');
  assert.equal(formatCitySticker('Tỉnh Bình Dương'), 'BÌNH DƯƠNG');
  assert.equal(formatCitySticker('123 Lê Lợi, Quận 1, TP. Hồ Chí Minh'), 'TP.HCM');
  assert.equal(formatCitySticker('123 Lê Lợi, Quận 1, TP. Hồ Chí Minh, Việt Nam'), 'TP.HCM');
  assert.equal(formatCitySticker('Hà Nội, Việt Nam'), 'HÀ NỘI');
  assert.equal(formatCitySticker('  ', 'TP.HCM'), 'TP.HCM');
  assert.equal(formatCitySticker(null), 'TP.HCM');
  assert.equal(formatCitySticker('Thành phố Thừa Thiên Huế'), 'THỪA THIÊN…');
});
