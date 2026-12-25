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
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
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
  s.storage.set('session_fixture', 'synthetic');
  const { useFavorites } = s.load('src/stores/favorites.ts');
  await useFavorites.getState().switchAccount('alice');
  const { clearLocalData } = s.load('src/utils/localData.ts');
  await clearLocalData();
  assert.equal(useFavorites.getState().items.length, 0);
  assert.equal(useFavorites.getState().has('one'), false);
  assert.equal(useFavorites.getState().ids.size, 0);
  assert.equal(s.storage.has('wc_favorites_alice'), false);
  assert.equal(s.storage.get('session_fixture'), 'synthetic');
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
    'expo-location': { hasServicesEnabledAsync() { nativeCalls++; return Promise.resolve(false); } },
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

test('all 144 packaged artworks preserve original bytes and layout metadata', () => {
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
  assert.equal(entries.length, 144);
  entries.sort((a, b) => a.key.localeCompare(b.key));
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex'),
    '45b799deb6c174e9c83c5744eae794e0ef3853b5d5f4d43f42959997ce6943b1');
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
