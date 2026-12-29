const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
function sandbox(overrides = {}) {
  const storage = new Map();
  const cache = new Map();
  const nativeStorage = {
    getItem: async (key) => storage.get(key) ?? null,
    setItem: async (key, value) => { storage.set(key, value); },
    removeItem: async (key) => { storage.delete(key); },
    getAllKeys: async () => [...storage.keys()],
    multiRemove: async (keys) => { keys.forEach((key) => storage.delete(key)); },
  };
  function load(relative) {
    const file = path.resolve(root, relative);
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
        ...(file.endsWith('.tsx') ? { jsx: ts.JsxEmit.ReactJSX } : {}),
      },
    }).outputText;
    const localRequire = (name) => {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      if (name === '@react-native-async-storage/async-storage') return nativeStorage;
      if (name.endsWith('.webp')) {
        const file = path.resolve(path.dirname(path.resolve(root, relative)), name);
        const asset = fs.existsSync(file) ? file : file.replace(/\.webp$/, '@3x.webp');
        assert.ok(fs.existsSync(asset), `missing packaged image: ${name}`);
        return asset;
      }
      if (name.startsWith('.')) {
        const target = path.resolve(path.dirname(file), name);
        return load(path.relative(root, fs.existsSync(target + '.ts') ? target + '.ts' : target + '.tsx'));
      }
      return require(name);
    };
    vm.runInThisContext('(function(require,module,exports,setTimeout,clearTimeout){' + source + '\n})', { filename: file })(
      localRequire, module, module.exports, setTimeout, clearTimeout,
    );
    return module.exports;
  }
  return { load, storage };
}
const toilet = (id, patch = {}) => ({
  id, name: 'WC', latitude: 10.77, longitude: 106.7, toilet_type: 'PUBLIC',
  walking_minutes: 2, distance_meters: 160, is_free: true, open_now: true,
  verification_status: 'UNVERIFIED', rating: null, ...patch,
});

test('favorite membership is indexed after loading an account', async () => {
  const s = sandbox();
  s.storage.set('wc_favorites_alice', JSON.stringify([toilet('one')]));
  const { useFavorites } = s.load('src/stores/favorites.ts');
  await useFavorites.getState().switchAccount('alice');
  assert.equal(useFavorites.getState().ids?.has('one'), true);
  assert.equal(useFavorites.getState().has('missing'), false);
});
test('favorite toggle and undo keep membership, items and persisted data consistent', async () => {
  const s = sandbox();
  const { useFavorites } = s.load('src/stores/favorites.ts');
  const { useToast } = s.load('src/stores/toast.ts');
  try {
    await useFavorites.getState().switchAccount('alice');
    useFavorites.getState().toggle(toilet('one'));
    assert.equal(useFavorites.getState().ids?.has('one'), true);
    useFavorites.getState().toggle(toilet('one'));
    assert.equal(useFavorites.getState().ids?.has('one'), false);
    useToast.getState().action.onPress();
    assert.equal(useFavorites.getState().has('one'), true);
    assert.deepEqual(JSON.parse(s.storage.get('wc_favorites_alice')).map((t) => t.id), ['one']);
  } finally { useToast.getState().hide(); }
});
test('account switch clears the previous membership including corrupted storage', async () => {
  const s = sandbox();
  s.storage.set('wc_favorites_alice', JSON.stringify([toilet('one')]));
  s.storage.set('wc_favorites_bob', '{broken');
  const { useFavorites } = s.load('src/stores/favorites.ts');
  await useFavorites.getState().switchAccount('alice');
  await useFavorites.getState().switchAccount('bob');
  assert.equal(useFavorites.getState().has('one'), false);
  assert.equal(useFavorites.getState().ids?.size, 0);
});
test('clearing local data resets favorite membership without touching session storage', async () => {
  const store = { setState() {} };
  const s = sandbox({
    'expo-image': { Image: { clearMemoryCache: async () => {}, clearDiskCache: async () => {} } },
    '../stores/history': { useHistory: store },
    '../stores/notifications': { useNotifications: store },
    '../stores/settings': { useSettings: store },
    '../stores/mapStore': { useMapStore: { getState: () => ({ resetFilters() {} }) } },
  });
  s.storage.set('wc_favorites_alice', JSON.stringify([toilet('one')]));
  s.storage.set('wc_favorites_pending_alice', JSON.stringify({ one: 'add' }));
  s.storage.set('wc_favorites_meta_alice', JSON.stringify({ initialized: true }));
  s.storage.set('wc_avatar_bob', JSON.stringify({ avatarId: 'cozy', frameId: 'starter', bestPoints: 0 }));
  s.storage.set('wc_offline_cache', JSON.stringify({ toilets: { one: toilet('one') } }));
  s.storage.set('session_fixture', 'synthetic');
  const { useFavorites } = s.load('src/stores/favorites.ts');
  await useFavorites.getState().switchAccount('alice');
  const { useAvatar } = s.load('src/stores/avatar.ts');
  await useAvatar.getState().switchAccount('alice');
  useAvatar.getState().setAvatar('foodie');
  const { clearLocalData } = s.load('src/utils/localData.ts');
  await clearLocalData();
  assert.equal(useFavorites.getState().items.length, 0);
  assert.equal(useFavorites.getState().has('one'), false);
  assert.equal(useFavorites.getState().ids.size, 0);
  assert.equal(s.storage.has('wc_favorites_alice'), false);
  assert.equal(s.storage.has('wc_favorites_pending_alice'), false);
  assert.equal(s.storage.has('wc_favorites_meta_alice'), false);
  assert.equal(s.storage.has('wc_avatar_alice'), false);
  assert.equal(s.storage.has('wc_avatar_bob'), false);
  assert.equal(useAvatar.getState().avatarId, 'explorer');
  assert.equal(useAvatar.getState().frameId, 'starter');
  assert.equal(useAvatar.getState().accountId, null);
  assert.equal(useAvatar.getState().loaded, true);
  assert.equal(s.storage.has('wc_offline_cache'), false);
  const { useOffline } = s.load('src/stores/offline.ts');
  assert.equal(Object.keys(useOffline.getState().toilets).length, 0);
  assert.equal(s.storage.get('session_fixture'), 'synthetic');
});

test('Flushy catalog provides ten avatars and three frames gated by points', () => {
  const s = sandbox();
  const {
    AVATARS, FRAMES, DEFAULT_AVATAR_ID, DEFAULT_FRAME_ID,
    isAvatarId, isFrameId, avatarById, frameById,
    isFrameUnlocked, unlockedFrameIds, nextFrameForPoints, normalizePoints,
  } = s.load('src/utils/avatar.ts');
  assert.equal(AVATARS.length, 10);
  assert.equal(new Set(AVATARS.map((item) => item.id)).size, 10);
  for (const item of AVATARS) {
    assert.ok(item.name && item.personality && item.tint && item.art.source);
    assert.equal(isAvatarId(item.id), true);
  }
  assert.equal(isAvatarId('unknown'), false);
  assert.equal(avatarById(DEFAULT_AVATAR_ID).id, DEFAULT_AVATAR_ID);
  assert.equal(FRAMES.length, 3);
  assert.deepEqual(FRAMES.map((item) => [item.id, item.minPoints]), [
    ['starter', 0], ['contributor', 100], ['guardian', 300],
  ]);
  for (const item of FRAMES) {
    assert.ok(item.name && item.description && item.levelLabel && item.art.source);
    assert.equal(isFrameId(item.id), true);
  }
  assert.equal(isFrameId('legendary'), false);
  assert.equal(frameById(DEFAULT_FRAME_ID).id, DEFAULT_FRAME_ID);
  assert.equal(isFrameUnlocked('starter', 0), true);
  assert.equal(isFrameUnlocked('contributor', 99), false);
  assert.equal(isFrameUnlocked('contributor', 100), true);
  assert.equal(isFrameUnlocked('guardian', 299), false);
  assert.equal(isFrameUnlocked('guardian', 300), true);
  assert.equal(isFrameUnlocked('guardian', 500), true);
  assert.equal(isFrameUnlocked('unknown', 999), false);
  assert.equal(isFrameUnlocked('starter', -5), true);
  assert.equal(isFrameUnlocked('contributor', Number.NaN), false);
  assert.deepEqual(unlockedFrameIds(0), ['starter']);
  assert.deepEqual(unlockedFrameIds(99), ['starter']);
  assert.deepEqual(unlockedFrameIds(100), ['starter', 'contributor']);
  assert.deepEqual(unlockedFrameIds(300), ['starter', 'contributor', 'guardian']);
  assert.equal(nextFrameForPoints(0).id, 'contributor');
  assert.equal(nextFrameForPoints(99).id, 'contributor');
  assert.equal(nextFrameForPoints(100).id, 'guardian');
  assert.equal(nextFrameForPoints(299).id, 'guardian');
  assert.equal(nextFrameForPoints(300), null);
  assert.equal(nextFrameForPoints(999), null);
  assert.equal(normalizePoints(12.9), 12);
  assert.equal(normalizePoints(-3), 0);
  assert.equal(normalizePoints(Infinity), 0);
  assert.equal(normalizePoints('120'), 0);
});

test('avatar store persists selection per account and unlocks frames by earned points', async () => {
  const s = sandbox();
  const { useAvatar } = s.load('src/stores/avatar.ts');
  await useAvatar.getState().switchAccount('alice');
  assert.equal(useAvatar.getState().loaded, true);
  assert.equal(useAvatar.getState().avatarId, 'explorer');
  assert.equal(useAvatar.getState().frameId, 'starter');
  useAvatar.getState().setAvatar('foodie');
  assert.deepEqual(JSON.parse(s.storage.get('wc_avatar_alice')), {
    avatarId: 'foodie', frameId: 'starter', bestPoints: 0,
  });
  assert.equal(useAvatar.getState().setFrame('guardian', 99), false);
  assert.equal(useAvatar.getState().frameId, 'starter');
  assert.equal(useAvatar.getState().setFrame('contributor', 100), true);
  assert.equal(useAvatar.getState().frameId, 'contributor');
  assert.equal(useAvatar.getState().bestPoints, 100);
  useAvatar.getState().syncPoints(40);
  assert.equal(useAvatar.getState().bestPoints, 100);
  useAvatar.getState().syncPoints(300);
  assert.equal(useAvatar.getState().bestPoints, 300);
  assert.equal(useAvatar.getState().setFrame('guardian', 0), true);
  assert.equal(useAvatar.getState().frameId, 'guardian');
  assert.equal(useAvatar.getState().bestPoints, 300);
  assert.deepEqual(JSON.parse(s.storage.get('wc_avatar_alice')), {
    avatarId: 'foodie', frameId: 'guardian', bestPoints: 300,
  });
  useAvatar.getState().setFrame('contributor', 0);
  assert.equal(useAvatar.getState().frameId, 'contributor');
  assert.equal(useAvatar.getState().bestPoints, 300);
  useAvatar.getState().setAvatar('ghost');
  useAvatar.getState().setFrame('legendary', 999);
  assert.equal(useAvatar.getState().avatarId, 'foodie');
  assert.equal(useAvatar.getState().frameId, 'contributor');
});

test('avatar store isolates accounts and sanitizes corrupted or locked saved selections', async () => {
  const s = sandbox();
  s.storage.set('wc_avatar_bob', JSON.stringify({
    avatarId: 'athlete', frameId: 'contributor', bestPoints: 120,
  }));
  s.storage.set('wc_avatar_carol', JSON.stringify({
    avatarId: 'ghost', frameId: 'guardian', bestPoints: 20,
  }));
  s.storage.set('wc_avatar_dave', '{broken');
  s.storage.set('wc_avatar_guest', JSON.stringify({
    avatarId: 'cozy', frameId: 'starter', bestPoints: 0,
  }));
  const { useAvatar } = s.load('src/stores/avatar.ts');
  await useAvatar.getState().load();
  assert.equal(useAvatar.getState().accountId, null);
  assert.equal(useAvatar.getState().avatarId, 'cozy');
  await useAvatar.getState().switchAccount('bob');
  assert.equal(useAvatar.getState().avatarId, 'athlete');
  assert.equal(useAvatar.getState().frameId, 'contributor');
  assert.equal(useAvatar.getState().bestPoints, 120);
  useAvatar.getState().setAvatar('bookworm');
  await useAvatar.getState().switchAccount('alice');
  assert.equal(useAvatar.getState().avatarId, 'explorer');
  await useAvatar.getState().switchAccount('bob');
  assert.equal(useAvatar.getState().avatarId, 'bookworm');
  await useAvatar.getState().switchAccount('carol');
  assert.equal(useAvatar.getState().avatarId, 'explorer');
  assert.equal(useAvatar.getState().frameId, 'starter');
  assert.equal(useAvatar.getState().bestPoints, 20);
  await useAvatar.getState().switchAccount('dave');
  assert.equal(useAvatar.getState().avatarId, 'explorer');
  assert.equal(useAvatar.getState().frameId, 'starter');
  assert.equal(useAvatar.getState().bestPoints, 0);
  useAvatar.getState().setAvatar('artist');
  await useAvatar.getState().switchAccount('dave');
  assert.equal(useAvatar.getState().avatarId, 'artist');
});

test('FlushyAvatar overlays the frame at 1.5x avatar diameter', () => {
  const s = sandbox({
    react: { memo: (component) => component },
    'react-native': {
      Image: 'Image',
      View: 'View',
      StyleSheet: { create: (styles) => styles },
    },
  });
  const { FlushyAvatar } = s.load('src/components/FlushyAvatar.tsx');
  const { avatarById, frameById } = s.load('src/utils/avatar.ts');
  const node = FlushyAvatar({ avatarId: 'foodie', frameId: 'guardian', size: 88 });
  assert.equal(node.props.style[1].width, 132);
  assert.equal(node.props.style[1].height, 132);
  const [rim, frame] = node.props.children;
  assert.equal(frame.props.source, frameById('guardian').art.source);
  assert.equal(frame.props.style[1].width, 132);
  const disc = rim.props.children;
  assert.equal(disc.props.style[1].width, 88);
  assert.equal(disc.props.style[1].backgroundColor, avatarById('foodie').tint);
  const avatarImage = disc.props.children;
  assert.equal(avatarImage.props.source, avatarById('foodie').art.source);
  assert.equal(avatarImage.props.style.width, 88);
  const noFrame = FlushyAvatar({ avatarId: 'cozy', size: 48 });
  assert.equal(noFrame.props.style[1].width, 72);
  assert.equal(noFrame.props.children[1], null);
});

test('profile opens the avatar picker from the avatar corner icon and syncs points for frame unlocks', () => {
  const profile = fs.readFileSync(path.join(root, 'src/screens/ProfileScreen.tsx'), 'utf8');
  const picker = fs.readFileSync(path.join(root, 'src/components/AvatarPickerModal.tsx'), 'utf8');
  assert.match(profile, /<FlushyAvatar avatarId=\{avatarId\} frameId=\{frameId\} size=\{88\} \/>/);
  assert.match(profile, /<AvatarPickerModal[\s\S]*?visible=\{pickerOpen\}[\s\S]*?points=\{availablePoints\}[\s\S]*?onClose=\{\(\) => setPickerOpen\(false\)\}/);
  assert.match(profile, /style=\{styles\.avatarEditBtn\}[\s\S]*?accessibilityLabel=\{`Đổi avatar\./);
  assert.match(profile, /<ArtIcon name="gallery" size=\{16\} \/>/);
  assert.match(profile, /avatarEditBtn: \{[\s\S]*?position: "absolute",[\s\S]*?right: 2,[\s\S]*?bottom: 2,/);
  assert.equal(/>Đổi avatar<\/Text>/.test(profile), false, 'avatar change control should be icon-only');
  assert.match(profile, /syncPoints\(gam\.points\)/);
  assert.match(profile, /avatarAccountId !== userId/);
  assert.match(picker, /AVATARS\.map\(/);
  assert.match(picker, /FRAMES\.map\(/);
  assert.match(picker, /setAvatar\(item\.id\)/);
  assert.match(picker, /setFrame\(item\.id, score\)/);
  assert.match(picker, /isFrameUnlocked\(item\.id, score\)/);
  assert.match(picker, /disabled=\{!unlocked\}/);
  assert.match(picker, /accessibilityState=\{\{\s*selected,\s*disabled: !unlocked,?\s*\}\}/);
});

test('profile shows a points guide with real earning actions and login-gated navigation', () => {
  const profile = fs.readFileSync(path.join(root, 'src/screens/ProfileScreen.tsx'), 'utf8');
  const sheet = fs.readFileSync(path.join(root, 'src/components/PointsGuideSheet.tsx'), 'utf8');
  assert.match(profile, /setPointsGuideOpen\(true\)/);
  assert.match(profile, />Gợi ý cách tăng điểm<\/Text>/);
  assert.match(profile, /accessibilityLabel="Gợi ý cách tăng điểm đóng góp"/);
  assert.match(profile, /<PointsGuideSheet[\s\S]*?visible=\{pointsGuideOpen\}[\s\S]*?summary=\{gam\}[\s\S]*?loading=\{stats\.isPending && !gam\}[\s\S]*?signedIn=\{signedIn\}[\s\S]*?onAddToilet=\{openAddToilet\}[\s\S]*?onVerify=\{openVerify\}/);
  assert.match(profile, /requireLogin\(goLogin, "đóng góp WC mới"\)[\s\S]*?navigation\.navigate\("Checkin"\)/);
  assert.match(profile, /requireLogin\(goLogin, "xác minh địa điểm"\)[\s\S]*?navigation\.navigate\("NearbyMap"\)/);
  assert.match(sheet, /action: "TOILET_ADDED", label: "Thêm WC mới", points: 20/);
  assert.match(sheet, /action: "TOILET_VERIFIED", label: "Xác minh địa điểm", points: 10/);
  assert.match(sheet, /summary\?\.points_rules\?\.filter/);
  assert.match(sheet, /Còn \$\{summary\.points_to_next\} điểm để lên \$\{next\.name\}/);
  assert.match(sheet, /"Thêm WC mới"[\s\S]*?primary: true[\s\S]*?onPress: onAddToilet/);
  assert.match(sheet, /"Mở bản đồ để xác minh"[\s\S]*?onPress: onVerify/);
  assert.match(sheet, /accessibilityLabel="Đóng gợi ý tăng điểm"/);
  assert.match(sheet, /accessibilityRole="progressbar"/);
});

test('offline cache stores nearby toilets, filters locally and synthesizes missing details', async () => {
  const s = sandbox();
  const { useOffline } = s.load('src/stores/offline.ts');
  await useOffline.getState().hydrate();
  const near = toilet('near', {
    name: 'WC Bến Thành', latitude: 10.7715, longitude: 106.7005,
    distance_meters: 10, walking_minutes: 1, is_free: true, open_now: true,
    toilet_type: 'PUBLIC', address: '12 Lê Lợi, Quận 1',
  });
  const far = toilet('far', {
    name: 'Trạm xăng Lê Lợi', latitude: 10.82, longitude: 106.74,
    distance_meters: 10, walking_minutes: 1, is_free: false, open_now: false,
    toilet_type: 'GAS_STATION', address: 'Quận 1',
  });
  useOffline.getState().cacheNearbyItems([near, far]);
  useOffline.getState().cacheDetail({
    id: 'near', name: 'WC Bến Thành', toilet_type: 'PUBLIC', address: '12 Lê Lợi',
    ward: 'Phường Bến Nghé', landmarks: 'Công viên Tao Đàn',
    content: 'Sạch sẽ', gender: 'UNISEX', location: { latitude: 10.7715, longitude: 106.7005 },
    rating: 4.5, review_count: 12, is_free: true, open_now: true, opening_hours: '06:00-22:00',
    features: { wheelchair: true, baby_changing: false, bidet: true, shower: null },
    verification: { status: 'COMMUNITY_VERIFIED', last_verified_at: null },
    photos: ['https://cdn.example/1.jpg'],
  });
  await useOffline.getState().persistNow();
  const center = { latitude: 10.77, longitude: 106.70 };
  const free = useOffline.getState().getNearbyFallback(center, { radius: 2000, sort: 'distance', free_only: true });
  assert.ok(free);
  assert.deepEqual(free.items.map((t) => t.id), ['near']);
  assert.ok(free.items[0].distance_meters > 100 && free.items[0].distance_meters < 200);
  const unaccented = useOffline.getState().getNearbyFallback(center, { radius: 2000, sort: 'distance' }, 'ben thanh');
  assert.deepEqual(unaccented.items.map((t) => t.id), ['near']);
  const typeFiltered = useOffline.getState().getNearbyFallback(center, { radius: 10000, sort: 'distance', toilet_type: 'GAS_STATION' });
  assert.deepEqual(typeFiltered.items.map((t) => t.id), ['far']);
  const openFiltered = useOffline.getState().getNearbyFallback(center, { radius: 10000, sort: 'distance', open_now: true });
  assert.deepEqual(openFiltered.items.map((t) => t.id), ['near']);
  const emptyFiltered = useOffline.getState().getNearbyFallback(center, { radius: 10000, sort: 'distance', toilet_type: 'MALL' });
  assert.ok(emptyFiltered, 'saved area still resolves to an empty offline result');
  assert.equal(emptyFiltered.items.length, 0);
  assert.equal(useOffline.getState().getNearbyFallback({ latitude: 21.03, longitude: 105.85 }, { radius: 2000, sort: 'distance' }), null);
  const detail = useOffline.getState().getDetail('near');
  assert.equal(detail.content, 'Sạch sẽ');
  assert.equal(detail.ward, 'Phường Bến Nghé');
  assert.equal(detail.landmarks, 'Công viên Tao Đàn');
  assert.deepEqual(detail.photos, ['https://cdn.example/1.jpg']);
  assert.equal(detail.features.wheelchair, true);
  assert.equal(useOffline.getState().toilets.near.ward, 'Phường Bến Nghé');
  assert.equal(useOffline.getState().toilets.near.landmarks, 'Công viên Tao Đàn');
  const synthesized = useOffline.getState().getDetail('far');
  assert.equal(synthesized.name, 'Trạm xăng Lê Lợi');
  assert.equal(synthesized.features.wheelchair, null);
  assert.equal(useOffline.getState().getDetail('missing'), null);
  const stored = JSON.parse(s.storage.get('wc_offline_cache'));
  assert.ok(stored.toilets.near && stored.details.near);
  useOffline.getState().saveDownloadedArea(center, 3000, [near, far]);
  assert.equal(useOffline.getState().lastDownload.count, 2);
  assert.ok(useOffline.getState().lastDownload.savedAt > 0);
  await useOffline.getState().clearOffline();
  assert.equal(s.storage.has('wc_offline_cache'), false);
  assert.equal(Object.keys(useOffline.getState().toilets).length, 0);
});

test('offline search matches ward and landmarks without accents and preserves context fields', async () => {
  const s = sandbox();
  const { useOffline } = s.load('src/stores/offline.ts');
  await useOffline.getState().hydrate();
  const landmarkWc = toilet('landmark', {
    name: 'WC Công viên', address: 'Quận 1',
    ward: 'Phường Bến Nghé',
    landmarks: 'Công viên Tao Đàn, Chợ Bến Thành',
  });
  useOffline.getState().cacheNearbyItems([landmarkWc]);
  const center = { latitude: 10.77, longitude: 106.70 };
  const byLandmark = useOffline.getState().getNearbyFallback(
    center, { radius: 2000, sort: 'distance' }, 'cong vien tao dan');
  assert.deepEqual(byLandmark.items.map((t) => t.id), ['landmark']);
  const byWard = useOffline.getState().getNearbyFallback(
    center, { radius: 2000, sort: 'distance' }, 'phuong ben nghe');
  assert.deepEqual(byWard.items.map((t) => t.id), ['landmark']);
  assert.equal(byLandmark.items[0].ward, 'Phường Bến Nghé');
  assert.equal(byLandmark.items[0].landmarks, 'Công viên Tao Đàn, Chợ Bến Thành');
  const synthesized = useOffline.getState().getDetail('landmark');
  assert.equal(synthesized.ward, 'Phường Bến Nghé');
  assert.equal(synthesized.landmarks, 'Công viên Tao Đàn, Chợ Bến Thành');
});

test('nearby place results keep server distances and SearchScreen shows the resolved place', () => {
  const hook = fs.readFileSync(path.join(root, 'src/hooks/useNearbyToilets.ts'), 'utf8');
  assert.match(hook, /const resolvedPlace = query\.data\?\.pages\[0\]\?\.place \?\? null/);
  assert.match(hook, /if \(hasResolvedPlace \|\| !distOrigin\) return raw/);
  const types = fs.readFileSync(path.join(root, 'src/types.ts'), 'utf8');
  assert.match(types, /export interface ResolvedPlace/);
  assert.match(types, /place\?: ResolvedPlace \| null/);
  assert.match(types, /places\?: ResolvedPlace\[\] \| null/);
  const screen = fs.readFileSync(path.join(root, 'src/screens/SearchScreen.tsx'), 'utf8');
  assert.match(screen, /placeholder="Tìm WC sạch, địa danh, phường xã/);
  assert.match(screen, /place\.name/);
  assert.match(screen, /WC quanh địa điểm/);
});

test('same-name place choices open a picker and send the selected coordinates', () => {
  const hook = fs.readFileSync(path.join(root, 'src/hooks/useNearbyToilets.ts'), 'utf8');
  assert.match(hook, /selectedPlace\?\.latitude \?\? null/);
  assert.match(hook, /places,/);
  const service = fs.readFileSync(path.join(root, 'src/services/toilets.ts'), 'utf8');
  assert.match(service, /place_lat: place\?\.latitude/);
  assert.match(service, /place_lng: place\?\.longitude/);
  const screen = fs.readFileSync(path.join(root, 'src/screens/SearchScreen.tsx'), 'utf8');
  assert.match(screen, /choices\.length > 1/);
  assert.match(screen, /<PlacePickerSheet/);
  const picker = fs.readFileSync(path.join(root, 'src/components/PlacePickerSheet.tsx'), 'utf8');
  assert.match(picker, /accessibilityRole="radio"/);
  assert.match(picker, /onSelect\(p\)/);
});

test('detail and place cards surface ward and landmarks context', () => {
  const card = fs.readFileSync(path.join(root, 'src/components/PlaceCard.tsx'), 'utf8');
  assert.match(card, /toilet\.ward/);
  assert.match(card, /toilet\.landmarks/);
  const detail = fs.readFileSync(path.join(root, 'src/screens/ToiletDetailScreen.tsx'), 'utf8');
  assert.match(detail, /styles\.infoKey}>Phường \/ xã/);
  assert.match(detail, /styles\.infoKey}>Địa danh/);
  assert.match(detail, /ward: t\.ward \?\? null/);
  assert.match(detail, /landmarks: t\.landmarks \?\? null/);
});

test('favorites sync queue pushes local changes, merges server data and retries failures', async () => {
  const server = new Map([['remote', toilet('remote', { name: 'WC Server' })]]);
  const localSnapshots = new Map();
  const calls = [];
  const userApi = {
    favorites: async () => ({ items: [...server.values()], total: server.size }),
    setFavorite: async (id) => {
      calls.push(['put', id]);
      const local = localSnapshots.get(id) || useFavorites.getState().items.find((t) => t.id === id);
      server.set(id, local || toilet(id));
      return { ok: true, favorited: true };
    },
    removeFavorite: async (id) => {
      calls.push(['delete', id]);
      if (userApi.failDelete) throw new Error('offline');
      server.delete(id);
      return { ok: true, favorited: false };
    },
    failDelete: false,
  };
  const session = { signedIn: true, userId: 'alice' };
  const s = sandbox({
    '../stores/session': { useSession: { getState: () => session } },
    './user': { userApi },
  });
  const { useFavorites } = s.load('src/stores/favorites.ts');
  const { useToast } = s.load('src/stores/toast.ts');
  const { syncFavorites } = s.load('src/services/favoriteSync.ts');
  try {
    await useFavorites.getState().switchAccount('alice');
    const local = toilet('local', { name: 'WC Máy' });
    localSnapshots.set('local', local);
    useFavorites.getState().toggle(local);
    assert.equal(JSON.parse(s.storage.get('wc_favorites_pending_alice')).local, 'add');
    const first = await syncFavorites('alice');
    assert.equal(first.ok, true);
    assert.deepEqual(calls[0], ['put', 'local']);
    assert.equal(server.has('local'), true);
    assert.deepEqual(new Set(useFavorites.getState().items.map((t) => t.id)), new Set(['local', 'remote']));
    assert.deepEqual(useFavorites.getState().pending, {});
    assert.equal(useFavorites.getState().initialized, true);
    assert.equal(useFavorites.getState().syncState, 'synced');
    assert.ok(useFavorites.getState().lastSyncedAt > 0);
    const meta = JSON.parse(s.storage.get('wc_favorites_meta_alice'));
    assert.equal(meta.initialized, true);
    assert.ok(meta.lastSyncedAt > 0);

    useFavorites.getState().toggle(toilet('remote', { name: 'WC Server' }));
    assert.equal(JSON.parse(s.storage.get('wc_favorites_pending_alice')).remote, 'remove');
    assert.equal(useFavorites.getState().has('remote'), false);
    userApi.failDelete = true;
    const failed = await syncFavorites('alice');
    assert.equal(failed.ok, false);
    assert.equal(useFavorites.getState().pending.remote, 'remove');
    assert.equal(useFavorites.getState().has('remote'), false);
    assert.equal(server.has('remote'), true);
    userApi.failDelete = false;
    const retried = await syncFavorites('alice');
    assert.equal(retried.ok, true);
    assert.equal(server.has('remote'), false);
    assert.deepEqual(useFavorites.getState().pending, {});
    assert.equal(useFavorites.getState().has('remote'), false);
    assert.equal(useFavorites.getState().syncState, 'synced');
  } finally {
    useToast.getState().hide();
  }
});

test('connectivity tracks offline transitions and reconnect sequence', () => {
  const s = sandbox();
  const { useConnectivity } = s.load('src/stores/connectivity.ts');
  const store = useConnectivity;
  assert.equal(store.getState().online, true);
  store.getState().setOffline();
  assert.equal(store.getState().online, false);
  assert.equal(store.getState().checked, true);
  assert.equal(store.getState().reconnectSeq, 0);
  store.getState().setOffline();
  assert.equal(store.getState().reconnectSeq, 0);
  store.getState().setOnline();
  assert.equal(store.getState().online, true);
  assert.equal(store.getState().reconnectSeq, 1);
  store.getState().setOnline();
  assert.equal(store.getState().reconnectSeq, 1);
});

test('reduced motion shares one native subscription and ignores stale initial reads', async () => {
  let nativeCallback;
  let resolveRead;
  let reads = 0;
  let attached = 0;
  let removed = 0;
  const consumers = [];
  const s = sandbox({
    react: {
      useEffect: (effect) => consumers.push({ unsubscribe: effect() }),
      useState: (value) => [value, () => {}],
      useSyncExternalStore: (subscribe, snapshot) => {
        const consumer = { snapshot, notifications: 0 };
        consumer.unsubscribe = subscribe(() => consumer.notifications++);
        consumers.push(consumer);
        return snapshot();
      },
    },
    'react-native': { AccessibilityInfo: {
      isReduceMotionEnabled: () => { reads++; return new Promise((resolve) => { resolveRead = resolve; }); },
      addEventListener: (_, callback) => { attached++; nativeCallback = callback; return { remove: () => removed++ }; },
    } },
  });
  const { useReducedMotion } = s.load('src/hooks/useReducedMotion.ts');
  useReducedMotion();
  useReducedMotion();
  assert.equal(reads, 1);
  assert.equal(attached, 1);
  nativeCallback(true);
  resolveRead(false);
  await Promise.resolve();
  assert.equal(consumers[0].snapshot(), true);
  assert.equal(consumers[1].notifications, 1);
  consumers[0].unsubscribe();
  assert.equal(removed, 0);
  consumers[1].unsubscribe();
  assert.equal(removed, 1);
});
test('native map data carries stable ids, longitude first and semantic label colors', () => {
  const file = 'src/components/home/homeMapData.ts';
  assert.equal(fs.existsSync(path.join(root, file)), true, 'native map data builder is missing');
  const { buildToiletFeatures } = sandbox().load(file);
  const result = buildToiletFeatures([toilet('one'), toilet('two', { toilet_type: 'MALL', walking_minutes: 8, open_now: false, verification_status: 'CLOSED' })]);
  assert.equal(result.features.length, 2);
  assert.equal(result.features[0].id, 'one');
  assert.deepEqual(result.features[0].geometry.coordinates, [106.7, 10.77]);
  assert.equal(result.features[0].properties.icon, 'toilet');
  assert.equal(result.features[0].properties.label, '2 min');
  assert.equal(result.features[1].properties.icon, 'mall');
  assert.equal(result.features[1].properties.label, '8 min');
  assert.notEqual(result.features[0].properties.statusColor, result.features[1].properties.statusColor);
});
test('native map data supports empty datasets and distant unknown categories without mutating input', () => {
  const file = 'src/components/home/homeMapData.ts';
  assert.equal(fs.existsSync(path.join(root, file)), true, 'native map data builder is missing');
  const { buildToiletFeatures } = sandbox().load(file);
  assert.equal(buildToiletFeatures([]).features.length, 0);
  const t = Object.freeze(toilet('far', { toilet_type: 'UNKNOWN', distance_meters: 40000, walking_minutes: 500 }));
  const result = buildToiletFeatures([t]);
  assert.equal(result.features[0].properties.icon, 'toilet');
  assert.equal(result.features[0].properties.label, '40 km');
  assert.equal(t.walking_minutes, 500);
});
test('native map labels use an explicit shared font stack and source taps select or expand', async () => {
  const selected = [];
  const expanded = [];
  const source = { getClusterExpansionZoom: async () => 16 };
  const spriteNames = ['toilet', 'store', 'cart', 'mall', 'dept', 'gas', 'private',
    'roof-0', 'roof-1', 'roof-2', 'roof-3', 'roof-4', 'badge-0', 'badge-1', 'badge-2'];
  const s = sandbox({
    ...Object.fromEntries(spriteNames.map((name) => ['../../assets/map/' + name + '.png', 1])),
    react: { memo: (component) => component, useMemo: (fn) => fn(), useCallback: (fn) => fn,
      useRef: () => ({ current: source }) },
    '@maplibre/maplibre-react-native': { Images: 'Images', ShapeSource: 'ShapeSource',
      SymbolLayer: 'SymbolLayer', CircleLayer: 'CircleLayer' },
  });
  const { HomeMapLayers } = s.load('src/components/home/HomeMapLayers.tsx');
  const one = toilet('one');
  const tree = HomeMapLayers({ toilets: [one], onSelect: (t) => selected.push(t),
    onCluster: (...args) => expanded.push(args) });
  const mapImages = tree.props.children[0].type().props.images;
  assert.equal(Object.keys(mapImages).length, 15);
  assert.ok(Object.keys(mapImages).every((key) => key.startsWith('flushy-')), 'sprite keys must not collide with Goong icons');
  const shape = tree.props.children[1];
  const layers = shape.props.children;
  const countFont = layers.find((layer) => layer.props.id === 'home-cluster-count').props.style.textFont;
  const distanceFont = layers.find((layer) => layer.props.id === 'home-pin-distances').props.style.textFont;
  assert.ok(Array.isArray(countFont) && countFont.length > 0, 'cluster labels need a supported font stack');
  assert.deepEqual(distanceFont, countFont);
  await shape.props.onPress({ features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [106.7, 10.77] }, properties: { toiletId: 'one' } }] });
  assert.equal(selected[0], one);
  await shape.props.onPress({ features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [106.7, 10.77] }, properties: { cluster: true } }] });
  assert.deepEqual(expanded, [[106.7, 10.77, 16]]);
  await shape.props.onPress({ features: [] });
  assert.equal(selected.length, 1);
});
test('mascot playback stops while its tab is hidden and resumes when visible', () => {
  const calls = [];
  const image = { startAnimating: () => calls.push('start'), stopAnimating: () => calls.push('stop') };
  const gesture = new Proxy({}, { get: () => () => gesture });
  const s = sandbox({
    react: {
      memo: (component) => component,
      useMemo: (factory) => factory(),
      useCallback: (fn) => fn,
      useEffect: (effect) => effect(),
      useState: (initial) => [initial, () => {}],
      useRef: () => ({ current: image }),
    },
    'react-native': {
      AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
      StyleSheet: { create: (styles) => styles }, Text: 'Text', View: 'View',
    },
    'expo-image': { Image: 'Image' },
    'react-native-gesture-handler': { Gesture: { Race: () => gesture, Pan: () => gesture, Tap: () => gesture }, GestureDetector: 'GestureDetector' },
    'react-native-reanimated': { default: { View: 'AnimatedView' }, __esModule: true,
      runOnJS: (fn) => fn, useSharedValue: (value) => ({ value }), useAnimatedStyle: (factory) => factory() },
    '../../assets/bubbleMascotSource': { BUBBLE_MASCOT_ANIM: { source: 1 } },
    '../../hooks/useReducedMotion': { useReducedMotion: () => false },
  });
  const { MascotBubble } = s.load('src/components/home/MascotBubble.tsx');
  const props = { width: 400, height: 800, insetLeft: 0, insetTop: 24, navClear: 80, total: 2, onOpen() {} };
  MascotBubble({ ...props, active: false });
  assert.deepEqual(calls, ['stop']);
  MascotBubble({ ...props, active: true });
  const tree = MascotBubble({ ...props, active: true });
  assert.equal(tree.props.children.props.children[0].props.source, 1);
  assert.deepEqual(calls, ['stop', 'start', 'start']);
});

test('hidden tabs detach and freeze while preserving mounted content', () => {
  const refs = [];
  let refIndex = 0;
  let activeTab = 'home';
  let focused = true;
  const s = sandbox({
    react: { memo: (component) => component, useCallback: (fn) => fn, useEffect() {},
      useRef: (value) => refs[refIndex++] ?? (refs[refIndex - 1] = { current: value }),
      useState: (value) => [value, () => {}] },
    'react-native': { Animated: { Value: class {}, View: 'AnimatedView' },
      BackHandler: {}, StyleSheet: { create: (styles) => styles, absoluteFillObject: {} }, View: 'View' },
    'react-native-screens': { Screen: 'Screen', ScreenContainer: 'ScreenContainer' },
    '@react-navigation/native': { useIsFocused: () => focused, useFocusEffect() {}, useNavigation: () => ({}) },
    '@tanstack/react-query': { useQuery() {} },
    '../components/BottomNav': { BottomNav: 'BottomNav' },
    '../components/ExitConfirmModal': { ExitConfirmModal: 'ExitConfirmModal' },
    '../stores/session': { useSession: (selector) => selector({ activeTab, signedIn: false, setTab() {} }) },
    '../stores/mapStore': {}, '../stores/notifications': {}, '../services/user': {},
    '../utils/requireAuth': {}, '../hooks/useReducedMotion': { useReducedMotion: () => false },
    '../hooks/useSheetBack': {},
    './FavoritesScreen': {}, './HomeScreen': {}, './NotificationsScreen': {}, './ProfileScreen': {},
  });
  const { MainTabs } = s.load('src/screens/MainTabs.tsx');
  const render = () => { refIndex = 0; return MainTabs({}).props.children[0]; };
  const first = render();
  assert.equal(first.type, 'ScreenContainer');
  const home = first.props.children.find((child) => child?.key === 'home');
  assert.equal(home.type, 'Screen');
  assert.equal(home.props.activityState, 2);
  activeTab = 'profile';
  const screens = render().props.children.filter(Boolean);
  const hidden = screens.find((child) => child.key === 'home');
  assert.equal(hidden.props.activityState, 0);
  assert.equal(hidden.props.freezeOnBlur, true);
  assert.equal(hidden.props.shouldFreeze, true);
  assert.equal(hidden.props.children.props.children.type, home.props.children.props.children.type);
  const profile = screens.find((child) => child.key === 'profile');
  assert.equal(profile.props.activityState, 2);
  assert.equal(profile.props.shouldFreeze, false);
  focused = false;
  assert.equal(render().props.children.find((child) => child?.key === 'profile').props.shouldFreeze, true);
});

test('inactive Home does not request location permissions or start GPS services', () => {
  const effects = [];
  let nativeCalls = 0;
  const s = sandbox({
    react: { useCallback: (fn) => fn, useEffect: (effect) => effects.push(effect),
      useRef: (value) => ({ current: value }), useState: (value) => [value, () => {}] },
    'react-native': { AppState: { currentState: 'active', addEventListener() { nativeCalls++; return { remove() {} }; } }, Linking: {} },
    'expo-location': { Accuracy: { Balanced: 1 }, hasServicesEnabledAsync() { nativeCalls++; return Promise.resolve(false); } },
    '../stores/mapStore': { useMapStore: (selector) => selector({ setCenter() {}, setGpsOrigin() {}, setUserLocation() {} }) },
    '../stores/permissionDialog': {}, '../utils/permissions': {},
  });
  const { useLocation } = s.load('src/hooks/useLocation.ts');
  useLocation(false);
  const cleanups = effects.map((effect) => effect());
  try { assert.equal(nativeCalls, 0); }
  finally { cleanups.forEach((cleanup) => cleanup?.()); }
});

test('a GPS subscription resolving after Home is hidden is removed immediately', async () => {
  const effects = [];
  let resolveWatch;
  let watchStarted;
  const ready = new Promise((resolve) => { watchStarted = resolve; });
  let removed = 0;
  const store = { userLocation: { latitude: 10, longitude: 106 },
    setCenter() {}, setGpsOrigin() {}, setUserLocation() {} };
  const useMapStore = (selector) => selector(store);
  useMapStore.getState = () => store;
  const s = sandbox({
    react: { useCallback: (fn) => fn, useEffect: (effect) => effects.push(effect),
      useRef: (value) => ({ current: value }), useState: (value) => [value, () => {}] },
    'react-native': { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) }, Linking: {} },
    'expo-location': { Accuracy: { Balanced: 1 }, hasServicesEnabledAsync: async () => true,
      getForegroundPermissionsAsync: async () => ({ status: 'granted' }),
      getLastKnownPositionAsync: async () => ({ coords: store.userLocation }),
      getCurrentPositionAsync: async () => ({ coords: store.userLocation }),
      watchPositionAsync: () => { watchStarted(); return new Promise((resolve) => { resolveWatch = resolve; }); } },
    '../stores/mapStore': { useMapStore }, '../stores/permissionDialog': {}, '../utils/permissions': {},
  });
  const { useLocation } = s.load('src/hooks/useLocation.ts');
  useLocation(true);
  const cleanups = effects.map((effect) => effect());
  await ready;
  cleanups.forEach((cleanup) => cleanup?.());
  resolveWatch({ remove: () => removed++ });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(removed, 1);
});

test('routing uses the cached backend directions endpoint and preserves real turn instructions', async () => {
  const calls = [];
  const payload = { distanceMeters: 220, durationSeconds: 180,
    coords: [{ latitude: 10, longitude: 106 }, { latitude: 10.001, longitude: 106 }, { latitude: 10.001, longitude: 106.001 }],
    steps: [
      { name: 'Đường A', distanceMeters: 111, durationSeconds: 90, maneuver: { type: 'depart', location: { latitude: 10, longitude: 106 } } },
      { name: 'Đường B', distanceMeters: 109, durationSeconds: 90, maneuver: { type: 'turn', modifier: 'right', location: { latitude: 10.001, longitude: 106 } } },
      { name: '', distanceMeters: 0, durationSeconds: 0, maneuver: { type: 'arrive', location: { latitude: 10.001, longitude: 106.001 } } },
    ] };
  let handler = async () => payload;
  const s = sandbox({
    './api': { api: { get: async (path, auth, timeoutMs) => { calls.push({ path, auth, timeoutMs }); return handler(path); } } },
    './session': { ensureToken: async () => 'token' },
  });
  const source = fs.readFileSync(path.join(root, 'src/services/directions.ts'), 'utf8');
  assert.doesNotMatch(source, /routing\.openstreetmap\.de/, 'client must route through the Redis-cached backend');
  const previousFetch = global.fetch;
  global.fetch = async () => { throw new Error('client must not call OSRM directly'); };
  try {
    const { fetchRoute } = s.load('src/services/directions.ts');
    const origin = { latitude: 10, longitude: 106 };
    const dest = { latitude: 10.001, longitude: 106.001 };
    const result = await fetchRoute(origin, dest);
    const firstUrl = new URL(calls[0].path, 'http://api.local');
    assert.equal(firstUrl.pathname, '/route/directions');
    assert.equal(firstUrl.searchParams.get('origin_lat'), '10.000000');
    assert.equal(firstUrl.searchParams.get('origin_lng'), '106.000000');
    assert.equal(firstUrl.searchParams.get('dest_lat'), '10.001000');
    assert.equal(firstUrl.searchParams.get('dest_lng'), '106.001000');
    assert.equal(firstUrl.searchParams.get('mode'), 'foot');
    assert.equal(calls[0].auth, true);
    assert.equal(calls[0].timeoutMs, 8000);
    assert.equal(result.fallback, false);
    assert.equal(result.steps.length, 3);
    assert.equal(result.steps[1].maneuver.type, 'turn');
    assert.equal(result.steps[1].maneuver.modifier, 'right');
    assert.deepEqual(result.steps[1].maneuver.location, { latitude: 10.001, longitude: 106 });
    const motorbike = await fetchRoute(origin, dest, 'motorbike');
    assert.equal(new URL(calls[1].path, 'http://api.local').searchParams.get('mode'), 'motorbike');
    assert.equal(motorbike.fallback, false);
    await fetchRoute(origin, dest, 'car');
    assert.equal(new URL(calls[2].path, 'http://api.local').searchParams.get('mode'), 'car');
    handler = async () => ({ ...payload, steps: [{ name: 'bad step', distanceMeters: 1, durationSeconds: 1, maneuver: { type: 'turn' } }] });
    assert.deepEqual((await fetchRoute(origin, dest)).steps, []);
    handler = async () => ({ ...payload, coords: [{ latitude: 10, longitude: 106 }] });
    const malformed = await fetchRoute(origin, dest);
    assert.equal(malformed.fallback, true);
    assert.deepEqual(malformed.coords, [origin, dest]);
    handler = async () => { throw new Error('offline fixture'); };
    const offline = await fetchRoute(origin, dest);
    assert.equal(offline.fallback, true);
    assert.deepEqual(offline.steps, []);
  } finally { global.fetch = previousFetch; }
});

test('parking suggestions fetch from the cached backend endpoint and tolerate malformed items', async () => {
  const calls = [];
  let handler = async () => ({
    items: [
      {
        id: 'node/1', name: '  Bãi đỗ Bến Thành  ', address: ' 12 Lê Lợi ',
        latitude: 10.7774, longitude: 106.701, distanceMeters: 60,
        kind: 'mixed', fee: true, covered: false, capacity: 80,
      },
      {
        id: 'node/2', name: 'Tọa độ lỗi', address: null,
        latitude: 999, longitude: 106.7, distanceMeters: 10,
        kind: 'car', fee: null, covered: null, capacity: null,
      },
      {
        id: 'node/3', name: '   ', address: null,
        latitude: 10.77, longitude: 106.7, distanceMeters: 10,
        kind: 'car', fee: null, covered: null, capacity: null,
      },
      {
        id: 'node/4', name: 'Loại lạ', address: null,
        latitude: 10.77, longitude: 106.7, distanceMeters: 10,
        kind: 'bus', fee: null, covered: null, capacity: null,
      },
      {
        id: 'node/5', name: 'Khoảng cách âm', address: null,
        latitude: 10.77, longitude: 106.7, distanceMeters: -1,
        kind: 'motorbike', fee: null, covered: null, capacity: null,
      },
      {
        id: 'node/6', name: 'Bãi xe máy', address: '',
        latitude: 10.776, longitude: 106.7, distanceMeters: 12.4,
        kind: 'motorbike', fee: null, covered: true, capacity: 0,
      },
    ],
  });
  const s = sandbox({
    './api': { api: { get: async (path, auth, timeoutMs) => { calls.push({ path, auth, timeoutMs }); return handler(); } } },
    './session': { ensureToken: async () => 'token' },
  });
  const { fetchNearbyParking } = s.load('src/services/parking.ts');
  const items = await fetchNearbyParking({ latitude: 10.7769, longitude: 106.7009 }, 'motorbike');
  const firstUrl = new URL(calls[0].path, 'http://api.local');
  assert.equal(firstUrl.pathname, '/route/parking');
  assert.equal(firstUrl.searchParams.get('lat'), '10.776900');
  assert.equal(firstUrl.searchParams.get('lng'), '106.700900');
  assert.equal(firstUrl.searchParams.get('mode'), 'motorbike');
  assert.equal(firstUrl.searchParams.get('radius_m'), '500');
  assert.equal(calls[0].auth, true);
  assert.equal(calls[0].timeoutMs, 8000);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    id: 'node/1', name: 'Bãi đỗ Bến Thành', address: '12 Lê Lợi',
    latitude: 10.7774, longitude: 106.701, distanceMeters: 60,
    kind: 'mixed', fee: true, covered: false, capacity: 80,
  });
  assert.equal(items[1].address, null);
  assert.equal(items[1].fee, null);
  assert.equal(items[1].covered, true);
  assert.equal(items[1].capacity, null);

  await fetchNearbyParking({ latitude: 10, longitude: 106 }, 'car', 700);
  const carUrl = new URL(calls[1].path, 'http://api.local');
  assert.equal(carUrl.searchParams.get('mode'), 'car');
  assert.equal(carUrl.searchParams.get('radius_m'), '700');

  handler = async () => ({ items: 'bad' });
  assert.deepEqual(await fetchNearbyParking({ latitude: 10, longitude: 106 }, 'car'), []);
  handler = async () => { throw new Error('offline fixture'); };
  await assert.rejects(fetchNearbyParking({ latitude: 10, longitude: 106 }, 'car'), /offline fixture/);
});

test('parking helpers describe vehicle type, fee, cover and capacity for cards', () => {
  const s = sandbox();
  const { parkingKindLabel, parkingDetailLabels } = s.load('src/utils/parking.ts');
  assert.equal(parkingKindLabel('motorbike'), 'Xe máy');
  assert.equal(parkingKindLabel('car'), 'Ô tô');
  assert.equal(parkingKindLabel('mixed'), 'Xe máy & ô tô');
  const base = { id: 'node/1', name: 'Bãi đỗ', address: null, latitude: 10.77, longitude: 106.7, distanceMeters: 40 };
  assert.deepEqual(parkingDetailLabels({ ...base, kind: 'motorbike', fee: true, covered: true, capacity: 120 }, 'motorbike'), ['Xe máy', 'Có phí', 'Có mái che']);
  assert.deepEqual(parkingDetailLabels({ ...base, kind: 'car', fee: false, covered: null, capacity: 40 }, 'car'), ['Ô tô', 'Miễn phí', '40 chỗ']);
  assert.deepEqual(parkingDetailLabels({ ...base, kind: 'mixed', fee: null, covered: null, capacity: null }, 'motorbike'), ['Xe máy & ô tô']);
});

test('directions suggests nearby parking only for motorbike and car without breaking compact navigation', () => {
  const source = fs.readFileSync(path.join(root, 'src/screens/DirectionsScreen.tsx'), 'utf8');
  const component = fs.readFileSync(path.join(root, 'src/components/ParkingSuggestions.tsx'), 'utf8');
  assert.match(source, /const parkingMode: ParkingMode \| null = mode === "motorbike" \|\| mode === "car" \? mode : null;/);
  assert.match(source, /queryKey: \["parking", lat, lng, parkingMode\]/);
  assert.match(source, /enabled: destination != null && parkingMode != null/);
  assert.match(source, /fetchNearbyParking\(destination, parkingMode\)/);
  assert.match(source, /\{!nav\.started && parkingMode && <ParkingSuggestions[^>]*selectedId=\{selectedParkingId\}/);
  assert.match(source, /\{parkingMode && mapReady && parking\.map\(\(spot, index\) =>/);
  assert.equal(source.includes('!nav.started && parkingMode && mapReady'), false, 'parking markers stay visible during navigation');
  assert.match(source, /id=\{`directions-parking-\$\{index\}`\}/);
  assert.match(source, /onSelected=\{\(\) => selectParking\(spot\)\}/);
  assert.match(source, /setSelectedParkingId\(null\)/);
  assert.match(source, /easeMapCamera\(cameraRef\.current/);
  assert.match(source, /fitMapCamera\(cameraRef\.current, \[destination/);
  assert.equal(source.includes('parking.map((spot, index) =>'), true);
  assert.ok(source.indexOf('styles.summaryRow') < source.indexOf('<ParkingSuggestions'));
  assert.ok(source.indexOf('<ParkingSuggestions') < source.indexOf('styles.previewActions'));
  assert.ok(source.includes('<BannerAd unitId={AD_BANNER_UNIT} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} />'));
  assert.ok(component.includes('activityIndicator') || component.includes('ActivityIndicator'));
  assert.ok(component.includes('Chỗ đỗ gần WC'));
  assert.ok(component.includes('Flushy'));
  assert.ok(component.includes('Cách WC'));
  assert.ok(component.includes('accessibilityState={{ selected }}'));
  assert.ok(component.includes('onPress={() => onSelect(spot)}'));
  assert.ok(component.includes('onRetry'));
});

test('parking suggestion strip handles loading, offline, error, empty and selectable cards', () => {
  const component = fs.readFileSync(path.join(root, 'src/components/ParkingSuggestions.tsx'), 'utf8');
  assert.ok(component.includes('Đang tìm chỗ đỗ xe…'));
  assert.ok(component.includes('Cần mạng để gợi ý chỗ đỗ xe'));
  assert.ok(component.includes('Chưa tải được gợi ý chỗ đỗ'));
  assert.ok(component.includes('Chưa tìm thấy chỗ đỗ xe gần WC'));
  assert.ok(component.includes('Thử lại'));
  assert.ok(component.includes('accessibilityRole="button"'));
  assert.match(component, /<ScrollView[\s\S]*?horizontal/);
  assert.ok(component.includes('parkingDetailLabels'));
  assert.match(component, /minHeight: 44/);
});

const navigationTrip = () => ({
  coords: [{ latitude: 10, longitude: 106 }, { latitude: 10.001, longitude: 106 }, { latitude: 10.001, longitude: 106.001 }],
  distanceMeters: 220, durationSeconds: 180, fallback: false,
  steps: [
    { name: 'Đường A', distanceMeters: 111, durationSeconds: 90, maneuver: { type: 'depart', location: { latitude: 10, longitude: 106 } } },
    { name: 'Đường B', distanceMeters: 109, durationSeconds: 90, maneuver: { type: 'turn', modifier: 'right', location: { latitude: 10.001, longitude: 106 } } },
    { name: '', distanceMeters: 0, durationSeconds: 0, maneuver: { type: 'arrive', location: { latitude: 10.001, longitude: 106.001 } } },
  ],
});
function navigationUtils() {
  assert.ok(fs.existsSync(path.join(root, 'src/utils/navigationProgress.ts')), 'live route progress is not implemented');
  return sandbox().load('src/utils/navigationProgress.ts');
}
test('live route progress reduces remaining distance and advances to the real next maneuver', () => {
  const { getNavigationProgress, describeManeuver } = navigationUtils();
  const progress = getNavigationProgress(navigationTrip(), { latitude: 10.0005, longitude: 106 });
  assert.ok(Math.abs(progress.remainingDistanceMeters - 165) < 3);
  assert.ok(Math.abs(progress.remainingSeconds - 135) < 3);
  assert.ok(Math.abs(progress.distanceToManeuver - 55) < 3);
  assert.equal(progress.nextStep.name, 'Đường B');
  assert.equal(describeManeuver(progress.nextStep), 'Rẽ phải');
  assert.equal(progress.arrived, false);
  const afterTurn = getNavigationProgress(navigationTrip(), { latitude: 10.001, longitude: 106.0005 });
  assert.equal(afterTurn.nextStep.maneuver.type, 'arrive');
  assert.ok(Math.abs(afterTurn.remainingDistanceMeters - 55) < 3);
  assert.equal(afterTurn.arrived, false);
  assert.equal(getNavigationProgress(navigationTrip(), { latitude: 10.001, longitude: 106.001 }).arrived, true);
});
test('live navigation previews the maneuver after the current turn', () => {
  const { getNavigationProgress, describeFollowingManeuver } = navigationUtils();
  const trip = navigationTrip();
  trip.steps = [
    { name: 'Đường A', distanceMeters: 111, durationSeconds: 90, maneuver: { type: 'depart', location: { latitude: 10, longitude: 106 } } },
    { name: 'Đường C', distanceMeters: 110, durationSeconds: 90, maneuver: { type: 'turn', modifier: 'left', location: { latitude: 10.001, longitude: 106 } } },
    { name: 'Đường D', distanceMeters: 0, durationSeconds: 0, maneuver: { type: 'turn', modifier: 'right', location: { latitude: 10.001, longitude: 106.001 } } },
    { name: '', distanceMeters: 0, durationSeconds: 0, maneuver: { type: 'arrive', location: { latitude: 10.001, longitude: 106.001 } } },
  ];
  const progress = getNavigationProgress(trip, { latitude: 10.0005, longitude: 106 });
  assert.equal(progress.nextStep.name, 'Đường C');
  assert.equal(progress.followingStep.name, 'Đường D');
  assert.equal(describeFollowingManeuver(progress.followingStep), 'Sau đó rẽ phải · Đường D');
  assert.equal(describeFollowingManeuver(null), null);
  const afterTurn = getNavigationProgress(trip, { latitude: 10.001, longitude: 106.0005 });
  assert.equal(afterTurn.nextStep.name, 'Đường D');
  assert.equal(afterTurn.followingStep.maneuver.type, 'arrive');
  assert.equal(describeFollowingManeuver(afterTurn.followingStep), 'Sau đó đến điểm đến');
  const source = fs.readFileSync(path.join(root, 'src/screens/DirectionsScreen.tsx'), 'utf8');
  assert.match(source, /describeFollowingManeuver/);
  assert.match(source, /followingGuidance/);
  assert.match(source, /nav\.progress\?\.followingStep/);
  assert.match(source, /styles\.guidanceNextRow/);
});
test('progress does not mistake proximity to an early crossing for arrival and never fabricates a turn', () => {
  const { getNavigationProgress, describeManeuver } = navigationUtils();
  const loop = navigationTrip();
  loop.coords.push({ latitude: 10.0001, longitude: 106 });
  loop.distanceMeters = 440;
  assert.equal(getNavigationProgress(loop, { latitude: 10, longitude: 106 }).arrived, false);
  const noSteps = { ...navigationTrip(), steps: [] };
  assert.equal(getNavigationProgress(noSteps, { latitude: 10, longitude: 106 }).nextStep, null);
  assert.equal(describeManeuver(null), 'Tiếp tục theo tuyến đường');
  assert.equal(describeManeuver({ maneuver: { type: 'roundabout', exit: 3 } }), 'Vào vòng xuyến, ra lối thứ 3');
});
test('off-route recalculation needs confirmed good GPS and respects a cooldown', () => {
  const { shouldRecalculateRoute, isUsableNavigationFix, bearingBetween } = navigationUtils();
  assert.equal(shouldRecalculateRoute(80, 10, 1, 0, 20000), false);
  assert.equal(shouldRecalculateRoute(80, 10, 2, 0, 20000), true);
  assert.equal(shouldRecalculateRoute(80, 45, 2, 0, 20000), false);
  assert.equal(shouldRecalculateRoute(80, 10, 2, 15000, 20000), false);
  assert.equal(shouldRecalculateRoute(20, 10, 4, 0, 20000), false);
  assert.equal(isUsableNavigationFix({ timestamp: 20000, coords: { accuracy: 10 } }, 21000), true);
  assert.equal(isUsableNavigationFix({ timestamp: 0, coords: { accuracy: 10 } }, 40000), false);
  assert.equal(isUsableNavigationFix({ timestamp: 20000, coords: { accuracy: 200 } }, 21000), false);
  assert.equal(isUsableNavigationFix(null, 21000), false);
  assert.ok(Math.abs(bearingBetween({ latitude: 10, longitude: 106 }, { latitude: 10, longitude: 106.001 }) - 90) < 0.01);
});
test('navigation GPS uses high accuracy continuous updates and exposes the actual fix', async () => {
  const effects = [], values = [];
  let options;
  const fix = { timestamp: Date.now(), coords: { latitude: 10, longitude: 106, accuracy: 8, heading: 90, speed: 2, altitude: null, altitudeAccuracy: null } };
  const store = { userLocation: null, center: null, setCenter(value) { store.center = value; }, setGpsOrigin() {}, setUserLocation(value) { store.userLocation = value; } };
  const useMapStore = selector => selector(store);
  useMapStore.getState = () => store;
  let ready;
  const watched = new Promise(resolve => { ready = resolve; });
  const s = sandbox({
    react: { useCallback: fn => fn, useEffect: fn => effects.push(fn), useRef: value => ({ current: value }),
      useState: value => [value, value => values.push(value)] },
    'react-native': { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) }, Linking: {} },
    'expo-location': { Accuracy: { Balanced: 1, High: 4 }, hasServicesEnabledAsync: async () => true,
      getForegroundPermissionsAsync: async () => ({ status: 'granted' }), getLastKnownPositionAsync: async () => null,
      getCurrentPositionAsync: async () => fix,
      watchPositionAsync: async (input, callback) => { options = input; callback(fix); ready(); return { remove() {} }; } },
    '../stores/mapStore': { useMapStore }, '../stores/permissionDialog': {}, '../utils/permissions': {},
  });
  s.load('src/hooks/useLocation.ts').useLocation(true, { accuracy: 4, distanceInterval: 0, timeInterval: 1000 });
  const cleanups = effects.map(effect => effect());
  try {
    await watched;
    assert.equal(options.accuracy, 4);
    assert.equal(options.distanceInterval, 0);
    assert.equal(options.timeInterval, 1000);
    assert.ok(values.includes(fix));
  } finally { cleanups.forEach(cleanup => cleanup?.()); }
});

function renderHook(factory, overrides) {
  const states = [], refs = [], memos = [], effects = [];
  let cursor = 0, dirty = true, value;
  const equal = (a, b) => a && b && a.length === b.length && a.every((item, index) => Object.is(item, b[index]));
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial;
      return [states[index], next => {
        const result = typeof next === 'function' ? next(states[index]) : next;
        if (!Object.is(result, states[index])) { states[index] = result; dirty = true; }
      }];
    },
    useRef(initial) { const index = cursor++; return refs[index] ?? (refs[index] = { current: initial }); },
    useMemo(fn, deps) { const index = cursor++; if (!equal(memos[index]?.deps, deps)) memos[index] = { deps, value: fn() }; return memos[index].value; },
    useCallback(fn, deps) { return react.useMemo(() => fn, deps); },
    useEffect(fn, deps) { const index = cursor++; if (!equal(effects[index]?.deps, deps)) effects[index] = { deps, fn, pending: true, cleanup: effects[index]?.cleanup }; },
  };
  const s = sandbox({ ...overrides, react });
  const run = factory(s);
  const render = () => {
    dirty = true;
    let turns = 0;
    while (dirty) {
      assert.ok(++turns < 25, 'hook renders must settle');
      dirty = false; cursor = 0; value = run();
      for (const effect of effects) if (effect?.pending) {
        effect.pending = false; effect.cleanup?.(); effect.cleanup = effect.fn();
      }
    }
    return value;
  };
  return { render, cleanup: () => effects.forEach(effect => effect?.cleanup?.()) };
}

test('live navigation starts with fresh GPS, allows map exploration and ends without losing the preview', () => {
  assert.ok(fs.existsSync(path.join(root, 'src/hooks/useNavigationRoute.ts')), 'live navigation session is not implemented');
  const fix = { timestamp: Date.now(), coords: { latitude: 10, longitude: 106, accuracy: 8, heading: 0, speed: 1, altitude: null, altitudeAccuracy: null } };
  let location = { state: 'GRANTED', position: fix, requestAccess() {} };
  const trip = { data: navigationTrip(), isFetching: false, isError: false, refetch() {} };
  const renderer = renderHook(s => { const { useNavigationRoute } = s.load('src/hooks/useNavigationRoute.ts'); return () => useNavigationRoute({ latitude: 10.001, longitude: 106.001 }, 'foot', true); }, {
    'react-native': { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
    'expo-location': { Accuracy: { High: 4 } },
    './useLocation': { useLocation: () => location }, './useRoute': { useRoute: () => trip },
    '../stores/mapStore': { useMapStore: selector => selector({ routeStart: null }) },
  });
  try {
    let nav = renderer.render();
    assert.equal(nav.started, false);
    assert.equal(nav.start(), true);
    nav = renderer.render();
    assert.equal(nav.started, true);
    assert.equal(nav.following, true);
    nav.setFollowing(false);
    assert.equal(renderer.render().following, false);
    location = { ...location, state: 'DISABLED' };
    assert.equal(renderer.render().gpsReady, false);
    nav.stop();
    nav = renderer.render();
    assert.equal(nav.started, false);
    assert.equal(nav.route.fallback, false);
    assert.equal(nav.start(), false);
  } finally { renderer.cleanup(); }
});
test('navigation reroutes after two distinct off-route fixes, not every GPS tick', () => {
  assert.ok(fs.existsSync(path.join(root, 'src/hooks/useNavigationRoute.ts')), 'live navigation session is not implemented');
  let fix = { timestamp: Date.now(), coords: { latitude: 10, longitude: 106, accuracy: 8, heading: 0, speed: 1, altitude: null, altitudeAccuracy: null } };
  const origins = [];
  const trip = { data: navigationTrip(), isFetching: false, isError: false, refetch() {} };
  const renderer = renderHook(s => { const { useNavigationRoute } = s.load('src/hooks/useNavigationRoute.ts'); return () => useNavigationRoute({ latitude: 10.001, longitude: 106.001 }, 'foot', true); }, {
    'react-native': { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
    'expo-location': { Accuracy: { High: 4 } },
    './useLocation': { useLocation: () => ({ state: 'GRANTED', position: fix, requestAccess() {} }) },
    './useRoute': { useRoute: origin => { if (origin && !origins.some(item => item.latitude === origin.latitude && item.longitude === origin.longitude)) origins.push(origin); return trip; } },
    '../stores/mapStore': { useMapStore: selector => selector({ routeStart: null }) },
  });
  try {
    renderer.render().start(); renderer.render();
    fix = { ...fix, timestamp: fix.timestamp + 1, coords: { ...fix.coords, latitude: 10.0005, longitude: 106.002 } };
    renderer.render();
    assert.equal(origins.length, 1);
    fix = { ...fix, timestamp: fix.timestamp + 1 };
    renderer.render();
    assert.equal(origins.length, 2);
    assert.equal(origins[1].longitude, 106.002);
    fix = { ...fix, timestamp: fix.timestamp + 1, coords: { ...fix.coords, longitude: 106.003 } };
    renderer.render();
    assert.equal(origins.length, 2);
  } finally { renderer.cleanup(); }
});

test('navigation bottom info maps real photos and secondary details without inventing data', () => {
  const file = 'src/utils/navigationPlaceInfo.ts';
  assert.equal(fs.existsSync(path.join(root, file)), true, 'navigation place info is missing');
  const { getNavigationPlaceInfo } = sandbox().load(file);
  const detail = {
    id: 'wc1', name: 'WC Bến Thành', toilet_type: 'CONVENIENCE_STORE', address: '  12 Lê Lợi, Quận 1  ',
    content: null, gender: 'unisex', location: { latitude: 10.77, longitude: 106.7 },
    rating: 4.5, review_count: 1234, is_free: false, has_parking: true, open_now: true, opening_hours: '06:00-22:00',
    features: { wheelchair: true, baby_changing: false, bidet: true, shower: null },
    verification: { status: 'COMMUNITY_VERIFIED', last_verified_at: null },
    photos: ['https://cdn.example/1.jpg', 'https://cdn.example/1.jpg', '  ', 'javascript:alert(1)', 'http://cdn.example/2.jpg'],
  };
  const info = getNavigationPlaceInfo(detail);
  assert.deepEqual(info.photos, ['https://cdn.example/1.jpg', 'http://cdn.example/2.jpg']);
  assert.equal(info.address, '12 Lê Lợi, Quận 1');
  assert.equal(info.ratingText, '4.5 · 1.234 lượt đánh giá');
  assert.equal(info.hoursText, 'Đang mở · 06:00-22:00');
  assert.equal(info.feeLabel, 'Có phí');
  assert.equal(info.hasParking, true);
  assert.equal(info.parkingLabel, 'Có thể gửi xe');
  assert.equal(info.genderLabel, 'Unisex');
  assert.equal(info.categoryLabel, 'Cửa hàng tiện lợi');
  assert.equal(info.amenitiesText, 'Xe lăn · Vòi xịt');
  assert.equal(info.verificationText, 'Cộng đồng xác minh');
  assert.equal(info.openNow, true);
  const directionsSource = fs.readFileSync(path.join(root, 'src/screens/DirectionsScreen.tsx'), 'utf8');
  assert.ok(directionsSource.includes('{info.parkingLabel}'), 'navigation info card should show parking availability');
});
test('navigation bottom info handles missing rating, photos and optional details honestly', () => {
  const file = 'src/utils/navigationPlaceInfo.ts';
  assert.equal(fs.existsSync(path.join(root, file)), true, 'navigation place info is missing');
  const { getNavigationPlaceInfo } = sandbox().load(file);
  const info = getNavigationPlaceInfo({
    id: 'wc2', name: 'WC công cộng', toilet_type: 'PUBLIC', address: '   ',
    content: null, gender: null, location: { latitude: 10.77, longitude: 106.7 },
    rating: null, review_count: 0, is_free: null, has_parking: false, open_now: null, opening_hours: null,
    features: { wheelchair: false, baby_changing: null, bidet: false, shower: null },
    verification: { status: 'UNVERIFIED', last_verified_at: null }, photos: [],
  });
  assert.deepEqual(info.photos, []);
  assert.equal(info.address, null);
  assert.equal(info.ratingText, 'Mới · chưa có đánh giá');
  assert.equal(info.hoursText, 'Chưa rõ giờ mở');
  assert.equal(info.feeLabel, 'Chưa rõ phí');
  assert.equal(info.hasParking, false);
  assert.equal(info.parkingLabel, 'Không thể gửi xe');
  assert.equal(info.genderLabel, null);
  assert.equal(info.categoryLabel, 'WC công cộng');
  assert.equal(info.amenitiesText, null);
  assert.equal(info.verificationText, 'Chưa xác minh');
  assert.equal(info.openNow, null);
  const unknown = getNavigationPlaceInfo({
    id: 'wc3', name: 'WC chưa rõ', toilet_type: 'PUBLIC', address: null,
    content: null, gender: null, location: { latitude: 10.77, longitude: 106.7 },
    rating: null, review_count: 0, is_free: null, has_parking: null, open_now: null,
    opening_hours: null, features: { wheelchair: null, baby_changing: null, bidet: null, shower: null },
    verification: { status: 'UNVERIFIED', last_verified_at: null }, photos: [],
  });
  assert.equal(unknown.hasParking, null);
  assert.equal(unknown.parkingLabel, 'Chưa rõ gửi xe');
});

test('directions keeps the AdMob banner at the bottom in preview and live navigation', () => {
  const source = fs.readFileSync(path.join(root, 'src/screens/DirectionsScreen.tsx'), 'utf8');
  assert.ok(source.includes('<BannerAd unitId={AD_BANNER_UNIT} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} />'), 'AdMob banner is missing');
  assert.equal(source.includes('!nav.started && AD_BANNER_UNIT && adsReady'), false, 'AdMob banner is hidden while navigating');
  assert.ok(source.includes('mobileAds().initialize()'), 'AdMob initialization is missing');
});

test('directions keeps the info panel collapsed and compact during navigation', () => {
  const source = fs.readFileSync(path.join(root, 'src/screens/DirectionsScreen.tsx'), 'utf8');
  assert.match(source, /placeInfo && activeInfoOpen && <PlaceInfoCard info=\{placeInfo\} onOpenPhoto=\{openPhoto\} \/>/);
  assert.equal(source.includes('(!nav.started || activeInfoOpen)'), false, 'place info should stay collapsed until requested');
  assert.equal(source.includes('styles.summaryDestination'), false, 'active navigation should not spend a row on destination');
  const summaryRowStart = source.indexOf('<View style={styles.summaryRow}>');
  const previewActionsStart = source.indexOf('{!nav.started && <View style={styles.previewActions}>');
  assert.ok(summaryRowStart > 0 && previewActionsStart > summaryRowStart);
  assert.match(source.slice(summaryRowStart, previewActionsStart), /styles\.activeInfoButton/, 'active navigation should use a compact info icon button');
  assert.match(source.slice(previewActionsStart, source.indexOf('activeInfoOpen && <PlaceInfoCard')), /styles\.activeInfoToggle/, 'preview should expose the info toggle in the compact action row');
  assert.match(source, /activeInfoButton: \{ width: 44, height: 44/);
  assert.match(source, /photoFrame: \{ width: 96, height: 64 \}/);
  assert.match(source, /factPill: \{[^\n]*minHeight: 26/);
});

test('directions offers walking, motorbike and car with a dashed walking route', () => {
  const { dashArrayForWidth, DASHED_ROUTE_PATTERN_PX, routeWidth } = sandbox().load('src/utils/navigationStyle.ts');
  const source = fs.readFileSync(path.join(root, 'src/screens/DirectionsScreen.tsx'), 'utf8');
  assert.match(source, /key:\s*"foot",\s*label:\s*"Đi bộ"/);
  assert.match(source, /key:\s*"motorbike",\s*label:\s*"Xe máy"/);
  assert.match(source, /key:\s*"car",\s*label:\s*"Ô tô"/);
  assert.equal(/"bike"|Xe đạp|bicycling/.test(source), false, 'bicycle mode is still present');
  assert.match(source, /mode === "foot" \? "w" : "d"/, 'Apple Maps must drive for motorbike and car');
  assert.match(source, /routeDash = nav\.route\?\.fallback \|\| mode === "foot" \? DASHED_ROUTE_PATTERN_PX : null/);
  assert.equal(source.includes('[1, 2]'), false, 'dasharray must use pixel lengths scaled per line width');
  const outlineStart = source.indexOf('id="directions-route-outline"');
  const lineStart = source.indexOf('id="directions-route-line"');
  const lineEnd = source.indexOf('</ShapeSource>', lineStart);
  assert.ok(outlineStart > 0 && lineStart > outlineStart && lineEnd > lineStart);
  const outline = source.slice(outlineStart, lineStart);
  const line = source.slice(lineStart, lineEnd);
  assert.match(source, /outlineDash = dashArrayForWidth\(11,\s*routeDash\)/);
  assert.match(source, /routeLineDash = dashArrayForWidth\(7,\s*routeDash\)/);
  assert.match(source, /traveledDash = dashArrayForWidth\(6,\s*travelDash\)/);
  assert.match(outline, /lineDasharray:\s*outlineDash/, 'walking route outline must be dashed');
  assert.match(line, /lineDasharray:\s*routeLineDash/, 'walking route line must be dashed');
  assert.match(source.slice(source.indexOf('id="directions-traveled-line"'), outlineStart), /lineDasharray:\s*traveledDash/);
  for (const width of [11, 7, 6]) {
    const scaled = dashArrayForWidth(width, DASHED_ROUTE_PATTERN_PX);
    assert.ok(Math.abs(scaled[0] * width - DASHED_ROUTE_PATTERN_PX[0]) < 1e-9);
    assert.ok(Math.abs(scaled[1] * width - DASHED_ROUTE_PATTERN_PX[1]) < 1e-9);
  }
  assert.equal(dashArrayForWidth(7, null), undefined);
  assert.ok(DASHED_ROUTE_PATTERN_PX[0] < 1, 'dash length must stay near zero so round caps render dots');
  const casingGapPx = DASHED_ROUTE_PATTERN_PX[1] - 11;
  assert.ok(casingGapPx > 4, 'gap must leave a visible break between 11px casing dots');
  assert.ok(DASHED_ROUTE_PATTERN_PX[0] + DASHED_ROUTE_PATTERN_PX[1] < 24, 'dash cycle must stay compact for round dots');
  assert.match(source, /lineWidth: routeWidth\(11\)/, 'route casing must scale with zoom');
  assert.match(source, /lineWidth: routeWidth\(7\)/, 'route core must scale with zoom');
  assert.match(source, /lineWidth: routeWidth\(6\)/, 'traveled track must scale with zoom');
  const casing = routeWidth(11);
  const core = routeWidth(7);
  assert.deepEqual([casing[0], casing[1], casing[2]], ['interpolate', ['linear'], ['zoom']], 'zoom must stay at the top level for MapLibre Native');
  const stops = (expression) => expression.filter((_, index) => index === 3 || index === 5 || index === 7);
  assert.deepEqual(stops(casing), stops(core), 'casing and core must share the same zoom stops so dashes stay aligned');
  assert.ok(casing[4] < casing[6] && casing[6] < casing[8], 'route width must scale up with zoom');
});
test('all 162 packaged artworks preserve approved bytes and layout metadata', () => {
  const crypto = require('node:crypto');
  const s = sandbox();
  const entries = [];
  const files = fs.readdirSync(path.join(root, 'src/assets')).filter((file) => file.endsWith('.ts'));
  function visit(value, key) {
    if (!value || typeof value !== 'object') return;
    if (value.source) {
      assert.equal(value.uri, undefined);
      const bytes = fs.readFileSync(value.source);
      assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
      entries.push({ key, width: value.width, height: value.height,
        hash: crypto.createHash('sha256').update(bytes).digest('hex') });
    } else for (const [name, child] of Object.entries(value)) visit(child, key + '.' + name);
  }
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, 'src/assets', file), 'utf8');
    assert.ok(!text.includes('data:image/'), `${file} still embeds image data in JavaScript`);
    for (const [name, value] of Object.entries(s.load('src/assets/' + file))) visit(value, file + '.' + name);
  }
  assert.equal(entries.length, 162);
  entries.sort((a, b) => a.key.localeCompare(b.key));
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex'),
    '0820c8af78d933d57cf7729277976c2448c2c9517c9225919f521f33fa5d7be7');
  const { AFFILIATE_ART, AFFILIATE_COLLECTION_KEYS, affiliateArtFor, collectionArtFor, isAffiliateArtKey } = s.load('src/assets/affiliateArtSource.ts');
  assert.equal(Object.keys(AFFILIATE_ART).length, 5);
  assert.deepEqual(AFFILIATE_COLLECTION_KEYS, ['AFFILIATE_COLLECTION_WC', 'AFFILIATE_COLLECTION_TRAVEL', 'AFFILIATE_COLLECTION_MOTO']);
  assert.equal(AFFILIATE_ART.AFFILIATE_HERO.width, 1280);
  assert.equal(AFFILIATE_ART.AFFILIATE_HERO.height, 720);
  assert.equal(AFFILIATE_ART.AFFILIATE_EMPTY.width, 768);
  assert.equal(isAffiliateArtKey('PRODUCT_WET_WIPES'), false);
  assert.equal(isAffiliateArtKey('AFFILIATE_COLLECTION_MOTO'), true);
  assert.equal(collectionArtFor({ slug: 'du-lich-2-ngay', imageKey: null }), AFFILIATE_ART.AFFILIATE_COLLECTION_TRAVEL);
  assert.equal(collectionArtFor({ slug: 'phu-kien-xe-may', imageKey: 'AFFILIATE_COLLECTION_WC' }), AFFILIATE_ART.AFFILIATE_COLLECTION_WC);
  assert.equal(collectionArtFor({ slug: 'khac', imageKey: 'UNKNOWN' }), AFFILIATE_ART.AFFILIATE_COLLECTION_WC);
  assert.equal(affiliateArtFor(null, 'AFFILIATE_COLLECTION_MOTO'), AFFILIATE_ART.AFFILIATE_COLLECTION_MOTO);
  const { BUBBLE_MASCOT_ANIM } = s.load('src/assets/bubbleMascotSource.ts');
  const animation = fs.readFileSync(BUBBLE_MASCOT_ANIM.source);
  let frames = 0;
  for (let offset = 12; offset + 8 <= animation.length;) {
    if (animation.toString('ascii', offset, offset + 4) === 'ANMF') frames++;
    const length = animation.readUInt32LE(offset + 4);
    offset += 8 + length + (length % 2);
  }
  assert.equal(frames, 62);
});

test('leaderboard top three rows use dedicated rank backgrounds', () => {
  const s = sandbox();
  const { LEADERBOARD_BG_ART, leaderboardBgArt } = s.load('src/assets/leaderboardBgSource.ts');
  assert.equal(leaderboardBgArt(0), null);
  assert.equal(leaderboardBgArt(4), null);
  for (const rank of [1, 2, 3]) {
    const art = leaderboardBgArt(rank);
    assert.equal(art, LEADERBOARD_BG_ART[`RANK_${rank}`]);
    assert.match(art.source, new RegExp(`RANK_${rank}\\.webp$`));
    assert.equal(art.width, 1280);
    assert.equal(art.height, 300);
  }
  const screen = fs.readFileSync(path.join(root, 'src/screens/LeaderboardScreen.tsx'), 'utf8');
  assert.match(screen, /const bg = leaderboardBgArt\(item\.rank\)/);
  assert.match(screen, /source=\{bg\.source\}/);
  assert.match(screen, /styles\.pointsWrapTop/);
});

test('artwork components pass packaged sources without overriding explicit layout sizes', () => {
  const s = sandbox({
    react: { memo: (component) => component, useMemo: (factory) => factory() },
    'react-native': { Image: 'Image', View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity',
      StyleSheet: { create: (styles) => styles, absoluteFillObject: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 } } },
  });
  const { ICON_ART } = s.load('src/assets/iconArtSource.ts');
  const { BUTTON_ART } = s.load('src/assets/buttonArtSource.ts');
  const { ArtIcon } = s.load('src/components/ArtIcon.tsx');
  const onLoad = () => {};
  const icon = ArtIcon({ name: 'toilet', size: 28, onLoad });
  assert.equal(typeof icon.props.source, 'string');
  assert.equal(icon.props.source, ICON_ART.toilet.source);
  assert.equal(icon.props.style[0].width, 28);
  assert.equal(icon.props.onLoad, onLoad);
  const { ArtButton } = s.load('src/components/ArtButton.tsx');
  const button = ArtButton({ art: 'splashStart', accessibilityLabel: 'Bắt đầu', onPress() {}, fluid: true });
  assert.equal(button.props.children.props.source, BUTTON_ART.splashStart.source);
  assert.equal(button.props.style[1].aspectRatio, 352 / 69);
  const { ArtTile } = s.load('src/components/ArtTile.tsx');
  const tile = ArtTile({ source: ICON_ART.toilet.source, size: 96 });
  assert.equal(tile.props.children.props.children.props.source, ICON_ART.toilet.source);
  assert.equal(tile.props.style[1].width, 104);
  const tileImage = tile.props.children.props.children;
  assert.equal(tileImage.props.style.width, '100%');
  assert.equal(tileImage.props.style.height, '100%');
  const { HeroBanner } = s.load('src/components/HeroBanner.tsx');
  const bannerImage = HeroBanner({ source: ICON_ART.toilet.source }).props.children.props.children;
  assert.equal(bannerImage.props.source, ICON_ART.toilet.source);
  assert.equal(bannerImage.props.style.width, '100%');
  assert.equal(bannerImage.props.style.height, '100%');
  const { EmptyArtCard } = s.load('src/components/EmptyArtCard.tsx');
  const emptyImage = EmptyArtCard({ source: ICON_ART.toilet.source, title: 'Trống', desc: '', onPressCta() {} })
    .props.children.props.children[0];
  assert.equal(emptyImage.props.source, ICON_ART.toilet.source);
  assert.equal(emptyImage.props.style.width, '100%');
  assert.equal(emptyImage.props.style.height, '100%');
  const { CardBg } = s.load('src/components/CardBg.tsx');
  const cardImage = CardBg({ source: ICON_ART.toilet.source }).props.children;
  assert.equal(cardImage.props.source, ICON_ART.toilet.source);
  assert.ok(Object.hasOwn(cardImage.props.style[0], 'width'));
  assert.equal(cardImage.props.style[0].width, undefined);
  assert.equal(cardImage.props.style[0].height, '100%');
});

test('auth device metadata includes stable device id, name, platform and app version', async () => {
  const s = sandbox({
    'expo-application': { nativeApplicationVersion: '1.2.3', applicationName: 'Flushy' },
    'expo-constants': { expoConfig: { version: '1.0.0' } },
    'expo-crypto': { randomUUID: () => 'generated-uuid' },
    'expo-secure-store': {
      getItemAsync: async () => 'device-id-12345678',
      setItemAsync: async () => {},
      deleteItemAsync: async () => {},
    },
    'react-native': { Platform: { OS: 'android', constants: { Brand: 'Google', Model: 'Pixel 9' } } },
    './api': {
      api: { post: async () => ({}) },
      getToken: async () => null,
      refreshAccessToken: async () => null,
      setRefreshToken: async () => {},
      setToken: async () => {},
    },
  });
  const { getDeviceMetadata } = s.load('src/services/session.ts');
  assert.deepEqual(await getDeviceMetadata(), {
    device_id: 'device-id-12345678',
    device_name: 'Google Pixel 9',
    platform: 'android',
    app_version: '1.2.3',
  });
});

test('manual logout asks server to revoke session, while forced expiry shows the relogin modal', () => {
  let expiredListener = null;
  const calls = [];
  const kicked = [];
  const avatarAccounts = [];
  const s = sandbox({
    '../services/api': {
      ApiError: class ApiError extends Error {
        constructor(status, body) { super(`API ${status}`); this.status = status; this.body = body; }
      },
      clearTokens: async () => calls.push('clearTokens'),
      clearTokensAndRevokeSession: async () => calls.push('revokeLogout'),
      getToken: async () => null,
      refreshAccessToken: async () => null,
      setAnonymousReauth: () => {},
      setSessionExpiredListener: (fn) => { expiredListener = fn; },
    },
    '../services/session': { mintAnonymousToken: async () => 'guest-token' },
    '../navigation/ref': { kickToLoginExpired: (email) => kicked.push(email) },
    '../services/user': { userApi: { me: async () => ({}) } },
    './favorites': { useFavorites: { getState: () => ({ switchAccount: () => {} }) } },
    './history': { useHistory: { getState: () => ({ switchAccount: () => {} }) } },
    './avatar': { useAvatar: { getState: () => ({ switchAccount: (id) => avatarAccounts.push(id) }) } },
    './settings': { useSettings: { getState: () => ({ load: () => {} }) } },
  });
  const { useSession } = s.load('src/stores/session.ts');
  const { useNotiDialog } = s.load('src/stores/dialog.ts');

  useSession.getState().signIn('An', 'an@example.com', 'uid-1', true);
  assert.equal(avatarAccounts.at(-1), 'uid-1');
  useSession.getState().signOut();
  assert.equal(useSession.getState().signedIn, false);
  assert.equal(avatarAccounts.at(-1), null);
  assert.equal(calls.includes('revokeLogout'), true);
  assert.equal(useNotiDialog.getState().visible, false);

  calls.length = 0;
  kicked.length = 0;
  useSession.getState().signIn('An', 'an@example.com', 'uid-1', true);
  assert.equal(avatarAccounts.at(-1), 'uid-1');
  assert.equal(typeof expiredListener, 'function');
  expiredListener();
  assert.equal(useSession.getState().signedIn, false);
  assert.equal(useSession.getState().email, '');
  assert.equal(avatarAccounts.at(-1), null);
  assert.deepEqual(kicked, ['an@example.com']);
  assert.equal(useNotiDialog.getState().visible, true);
  assert.equal(useNotiDialog.getState().title, 'Hết phiên đăng nhập');
  assert.match(useNotiDialog.getState().body, /Vui lòng đăng nhập lại/);
  assert.equal(calls.includes('revokeLogout'), false);
  assert.equal(calls.includes('clearTokens'), true);
  useNotiDialog.getState().press(0);
  assert.equal(useNotiDialog.getState().visible, false);
  assert.equal(kicked.length, 2);
});

test('pending session expiry kick is flushed once navigation is ready', () => {
  let ready = false;
  const resets = [];
  const s = sandbox({
    '@react-navigation/native': {
      createNavigationContainerRef: () => ({
        isReady: () => ready,
        reset: (state) => resets.push(state),
      }),
    },
  });
  const { kickToLoginExpired, flushPendingLoginKick } = s.load('src/navigation/ref.ts');
  kickToLoginExpired('an@example.com');
  assert.equal(resets.length, 0);
  ready = true;
  flushPendingLoginKick();
  assert.deepEqual(resets, [{
    index: 0,
    routes: [{ name: 'Login', params: { reason: 'expired', email: 'an@example.com' } }],
  }]);
  flushPendingLoginKick();
  assert.equal(resets.length, 1);
  kickToLoginExpired('b@example.com');
  assert.equal(resets.length, 2);
});

test('ensureUserSession creates a sid login session for legacy tokens and saves returned tokens', async () => {
  const calls = [];
  const saved = {};
  const s = sandbox({
    'expo-application': { nativeApplicationVersion: '2.0.0', applicationName: 'Flushy' },
    'expo-constants': { expoConfig: { version: '1.0.0' } },
    'expo-crypto': { randomUUID: () => 'generated-uuid' },
    'expo-secure-store': {
      getItemAsync: async () => 'device-id-legacy',
      setItemAsync: async () => {},
      deleteItemAsync: async () => {},
    },
    'react-native': { Platform: { OS: 'ios', constants: { Model: 'iPhone 15' } } },
    './api': {
      api: {
        post: async (requestPath, body, auth) => {
          calls.push({ path: requestPath, body, auth });
          return { created: true, access_token: 'access-sid', refresh_token: 'refresh-sid' };
        },
      },
      getToken: async () => 'legacy-access',
      refreshAccessToken: async () => null,
      setRefreshToken: async (value) => { saved.refresh = value; },
      setToken: async (value) => { saved.access = value; },
    },
  });
  const { ensureUserSession } = s.load('src/services/session.ts');
  await Promise.all([ensureUserSession(), ensureUserSession()]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/auth/session/ensure');
  assert.equal(calls[0].auth, true);
  assert.equal(calls[0].body.device_id, 'device-id-legacy');
  assert.equal(calls[0].body.device_name, 'iPhone 15');
  assert.equal(calls[0].body.platform, 'ios');
  assert.equal(calls[0].body.app_version, '2.0.0');
  assert.deepEqual(saved, { access: 'access-sid', refresh: 'refresh-sid' });
});

test('offline runtime ensures a login session and reports in-app/out-of-app presence', async () => {
  let appStateListener = null;
  const appState = {
    currentState: 'active',
    addEventListener: (_event, listener) => {
      appStateListener = listener;
      return { remove() {} };
    },
  };
  const apiCalls = [];
  let ensureCalls = 0;
  const sessionState = { loaded: true, signedIn: true, userId: 'user-1' };
  const useSession = Object.assign((selector) => selector(sessionState), {
    getState: () => sessionState,
  });
  const connectivityState = { online: true, reconnectSeq: 1 };
  const useConnectivity = Object.assign((selector) => selector(connectivityState), {
    getState: () => connectivityState,
  });
  const renderer = renderHook(
    (s) => {
      const { OfflineRuntime } = s.load('src/components/OfflineRuntime.tsx');
      return () => {
        OfflineRuntime();
        return null;
      };
    },
    {
      'react-native': { AppState: appState },
      '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries: async () => {} }) },
      '../services/api': {
        api: {
          post: async (requestPath, body, auth) => {
            apiCalls.push({ path: requestPath, body, auth });
            return { ok: true };
          },
        },
      },
      '../services/connectivityMonitor': { startConnectivityMonitor: () => () => {} },
      '../services/favoriteSync': { syncFavorites: async () => {} },
      '../services/session': {
        ensureUserSession: async () => { ensureCalls += 1; },
      },
      '../stores/connectivity': { useConnectivity },
      '../stores/favorites': {
        useFavorites: (selector) => selector({ loaded: false, accountId: null, pending: {} }),
      },
      '../stores/mapStore': { useMapStore: { getState: () => ({ userLocation: null, center: null }) } },
      '../stores/offline': { useOffline: { getState: () => ({ ensureHydrated: async () => {} }) } },
      '../stores/session': { useSession },
    },
  );
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  try {
    renderer.render();
    await flush();
    assert.equal(ensureCalls, 1);
    assert.ok(apiCalls.some((call) => call.path === '/auth/session/heartbeat' && call.body.in_app === true));

    appState.currentState = 'background';
    appStateListener('background');
    renderer.render();
    await flush();
    assert.ok(
      apiCalls.some((call) => call.path === '/auth/session/heartbeat' && call.body.in_app === false),
      'backgrounding the app should report out-of-app presence',
    );

    const beforeForeground = apiCalls.filter((call) => call.body.in_app === true).length;
    appState.currentState = 'active';
    appStateListener('active');
    renderer.render();
    await flush();
    assert.ok(apiCalls.filter((call) => call.body.in_app === true).length > beforeForeground);
    assert.equal(ensureCalls, 1, 'ensure should not repeat for the same signed-in user');
  } finally {
    renderer.cleanup();
  }
});

test('manual logout clears local tokens and revokes the captured session on the server', async () => {
  const previousFetch = globalThis.fetch;
  const previousDev = globalThis.__DEV__;
  const previousApiUrl = process.env.EXPO_PUBLIC_API_URL;
  globalThis.__DEV__ = false;
  process.env.EXPO_PUBLIC_API_URL = 'http://localhost:8000/api/v1';
  const store = new Map([['wc_token', 'access-1'], ['wc_refresh_token', 'refresh-1']]);
  const requests = [];
  let tokensPresentDuringLogout = null;
  globalThis.fetch = async (url, init = {}) => {
    requests.push({ url: String(url), method: init.method, headers: init.headers });
    if (String(url).endsWith('/auth/logout')) {
      tokensPresentDuringLogout = store.has('wc_token') || store.has('wc_refresh_token');
      return { ok: true, status: 200, text: async () => '{"ok":true}' };
    }
    throw new Error(`unexpected request: ${url}`);
  };
  try {
    const s = sandbox({
      'expo-secure-store': {
        getItemAsync: async (key) => store.get(key) ?? null,
        setItemAsync: async (key, value) => { store.set(key, value); },
        deleteItemAsync: async (key) => { store.delete(key); },
      },
      'react-native': { Platform: { OS: 'ios' } },
      '../stores/connectivity': {
        reportNetworkFailure: () => {},
        reportNetworkSuccess: () => {},
      },
    });
    const { clearTokensAndRevokeSession } = s.load('src/services/api.ts');
    await clearTokensAndRevokeSession();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(store.has('wc_token'), false);
    assert.equal(store.has('wc_refresh_token'), false);
    assert.equal(tokensPresentDuringLogout, false);
    const logout = requests.find((r) => r.url.endsWith('/auth/logout'));
    assert.ok(logout);
    assert.equal(logout.method, 'POST');
    assert.equal(logout.headers.Authorization, 'Bearer access-1');
  } finally {
    globalThis.fetch = previousFetch;
    if (previousDev === undefined) delete globalThis.__DEV__;
    else globalThis.__DEV__ = previousDev;
    if (previousApiUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = previousApiUrl;
  }
});

test('Goong map style strips default POI marker layers without touching base map layers', () => {
  const { stripGoongPoiLayers } = sandbox().load('src/utils/goongMap.ts');
  const style = {
    version: 8,
    name: 'goong_map_web',
    layers: [
      { id: 'building_flat', type: 'fill' },
      { id: 'building', type: 'fill-extrusion' },
      { id: 'landuser-grass', type: 'fill' },
      { id: 'poi-park-scalerank-2', type: 'symbol' },
      { id: 'poi-scalerank-1', type: 'symbol' },
      { id: 'poi-railway', type: 'symbol' },
      { id: 'poi-tree', type: 'symbol' },
      { id: 'place-city1', type: 'symbol' },
      { id: 'road-oneway-spaced-small', type: 'symbol' },
    ],
  };
  const filtered = stripGoongPoiLayers(style);
  assert.deepEqual(filtered.layers.map((layer) => layer.id), [
    'building_flat',
    'building',
    'landuser-grass',
    'place-city1',
    'road-oneway-spaced-small',
  ]);
  assert.equal(filtered.name, 'goong_map_web');
  assert.equal(style.layers.length, 9);
});

test('Goong map style loader filters, caches in flight and retries after failure', async () => {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.EXPO_PUBLIC_GOONG_MAPTILES_KEY;
  process.env.EXPO_PUBLIC_GOONG_MAPTILES_KEY = 'test-maptiles-key';
  try {
    let calls = 0;
    globalThis.fetch = async (url) => {
      calls += 1;
      assert.match(String(url), /goong_map_web\.json/);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          version: 8,
          layers: [
            { id: 'road-major', type: 'line' },
            { id: 'poi-airport', type: 'symbol' },
            { id: 'place-city1', type: 'symbol' },
          ],
        }),
      };
    };
    const firstModule = sandbox().load('src/utils/goongMap.ts');
    const [first, second] = await Promise.all([
      firstModule.loadGoongMapStyle(),
      firstModule.loadGoongMapStyle(),
    ]);
    assert.equal(calls, 1);
    assert.equal(first, second);
    assert.deepEqual(first.layers.map((layer) => layer.id), ['road-major', 'place-city1']);
    assert.equal(firstModule.getCachedGoongMapStyle(), first);
    assert.equal(await firstModule.loadGoongMapStyle(), first);
    assert.equal(calls, 1);

    calls = 0;
    let shouldFail = true;
    globalThis.fetch = async () => {
      calls += 1;
      if (shouldFail) {
        shouldFail = false;
        throw new Error('offline');
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ version: 8, layers: [{ id: 'poi-mountain', type: 'symbol' }] }),
      };
    };
    const retryModule = sandbox().load('src/utils/goongMap.ts');
    await assert.rejects(retryModule.loadGoongMapStyle());
    assert.equal(retryModule.getCachedGoongMapStyle(), null);
    const recovered = await retryModule.loadGoongMapStyle();
    assert.deepEqual(recovered.layers, []);
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.EXPO_PUBLIC_GOONG_MAPTILES_KEY;
    else process.env.EXPO_PUBLIC_GOONG_MAPTILES_KEY = previousKey;
  }
});

test('affiliate helpers format VND, discount and guard outbound URLs', () => {
  const s = sandbox();
  const {
    formatAffiliatePrice,
    affiliateDiscountPercent,
    isSafeAffiliateHttpsUrl,
  } = s.load('src/utils/affiliate.ts');
  assert.equal(formatAffiliatePrice(25000), '25.000 ₫');
  assert.equal(formatAffiliatePrice(0), '0 ₫');
  assert.equal(formatAffiliatePrice(null), '—');
  assert.equal(formatAffiliatePrice(Number.NaN), '—');
  assert.equal(affiliateDiscountPercent(25000, 19000), 24);
  assert.equal(affiliateDiscountPercent(25000, 25000), null);
  assert.equal(affiliateDiscountPercent(null, 19000), null);
  assert.equal(affiliateDiscountPercent(0, 0), null);
  assert.equal(isSafeAffiliateHttpsUrl('https://shopee.vn/product/1?a=2'), true);
  assert.equal(isSafeAffiliateHttpsUrl('https://shopee.vn:443/product/1'), true);
  assert.equal(isSafeAffiliateHttpsUrl('http://shopee.vn/product/1'), false);
  assert.equal(isSafeAffiliateHttpsUrl('https://user:pass@shopee.vn/x'), false);
  assert.equal(isSafeAffiliateHttpsUrl('https://shopee.vn:8443/x'), false);
  assert.equal(isSafeAffiliateHttpsUrl('https://shopee.vn/x y'), false);
  assert.equal(isSafeAffiliateHttpsUrl('https://shopee.vn\\evil'), false);
  assert.equal(isSafeAffiliateHttpsUrl('javascript:alert(1)'), false);
  assert.equal(isSafeAffiliateHttpsUrl(null), false);
  assert.equal(isSafeAffiliateHttpsUrl(''), false);
});

test('affiliate product art prefers product app art then custom HTTPS image then collection art', () => {
  const s = sandbox();
  const { affiliateProductArtSource } = s.load('src/utils/affiliate.ts');
  const { AFFILIATE_ART } = s.load('src/assets/affiliateArtSource.ts');
  const collection = { slug: 'du-lich-2-ngay', imageKey: null };
  assert.equal(
    affiliateProductArtSource(
      { imageKey: 'AFFILIATE_COLLECTION_MOTO', imageUrl: 'https://cdn.example.com/a.jpg' },
      collection,
    ),
    AFFILIATE_ART.AFFILIATE_COLLECTION_MOTO.source,
  );
  assert.deepEqual(
    affiliateProductArtSource(
      { imageKey: null, imageUrl: 'https://cdn.example.com/a.jpg' },
      collection,
    ),
    { uri: 'https://cdn.example.com/a.jpg' },
  );
  assert.equal(
    affiliateProductArtSource(
      { imageKey: null, imageUrl: 'http://insecure.example.com/a.jpg' },
      collection,
    ),
    AFFILIATE_ART.AFFILIATE_COLLECTION_TRAVEL.source,
  );
  assert.equal(
    affiliateProductArtSource(
      { imageKey: 'UNKNOWN', imageUrl: null },
      { slug: 'phu-kien-xe-may', imageKey: null },
    ),
    AFFILIATE_ART.AFFILIATE_COLLECTION_MOTO.source,
  );
  assert.equal(
    affiliateProductArtSource({ imageKey: null, imageUrl: null }, null),
    AFFILIATE_ART.AFFILIATE_COLLECTION_WC.source,
  );
});

test('affiliate service keeps tracking payloads and rejects unsafe click URLs', async () => {
  const posts = [];
  const gets = [];
  let clickUrl = 'https://shopee.vn/san-pham';
  const s = sandbox({
    './api': {
      api: {
        get: async (path) => {
          gets.push(path);
          return { collections: [] };
        },
        post: async (path, payload, auth) => {
          posts.push({ path, payload, auth });
          if (path.endsWith('/click')) return { url: clickUrl };
          return { ok: true };
        },
      },
    },
  });
  const { affiliateApi } = s.load('src/services/affiliate.ts');
  assert.deepEqual(await affiliateApi.discover(), { collections: [] });
  assert.equal(gets[0], '/affiliate/discover');
  await affiliateApi.detail('abc def');
  assert.equal(gets[1], '/affiliate/products/abc%20def');
  await affiliateApi.recordView('p1');
  assert.deepEqual(posts[0], {
    path: '/affiliate/products/p1/view',
    payload: { source: 'app' },
    auth: true,
  });
  assert.equal(await affiliateApi.click('p1'), 'https://shopee.vn/san-pham');
  assert.deepEqual(posts[1], {
    path: '/affiliate/products/p1/click',
    payload: { source: 'app' },
    auth: true,
  });
  clickUrl = 'http://shopee.vn/unsafe';
  await assert.rejects(affiliateApi.click('p1'), /Liên kết sản phẩm chưa hợp lệ/);
});
