import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Image,
  Linking,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import {
  Camera,
  LineLayer,
  MapView,
  PointAnnotation,
  ShapeSource,
  type CameraRef,
  type MapViewRef,
} from "@maplibre/maplibre-react-native";
import * as Location from "expo-location";
import BottomSheet, { BottomSheetFlatList } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { AddressSearchSheet, type AddressPick } from "../components/AddressSearchSheet";
import { StartPointSheet } from "../components/StartPointSheet";
import { BOTTOM_NAV_HEIGHT } from "../components/BottomNav";
import { PillButton } from "../components/ui";
import { FilterSheet } from "../components/FilterSheet";
import { useSheetBack } from "../hooks/useSheetBack";
import { PlaceRow } from "../components/PlaceRow";
import { GoongMapFallback } from "../components/GoongMapFallback";
import { ClusterPin, ToiletPin, UserDot } from "../components/home/HomePins";
import {
  CompassGlyph,
  FunnelGlyph,
  GearGlyph,
  GpsGlyph,
  MinusGlyph,
  PlusGlyph,
  SearchGlyph,
  ToiletGlyph,
  TrafficGlyph,
  XMark,
} from "../components/icons";
import { ToiletArt } from "../components/markerArt";
import { APP_LOGO } from "../assets/logoSource";
import { BUBBLE_MASCOT_ANIM } from "../assets/bubbleMascotSource";
import { Image as ExpoImage } from "expo-image";
import { distanceMeters } from "../utils/distance";
import {
  DEFAULT_LATITUDE_DELTA,
  easeMapCamera,
  fitMapCamera,
  GOONG_MAP_STYLE_URL,
  HOME_ZOOM,
  lineFeature,
  MAP_AREA_ZOOM,
  MAP_FOCUS_ZOOM,
  MAP_RECENTER_ZOOM,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
  regionFromFeature,
  trafficFeatureCollection,
} from "../utils/goongMap";
import { useLocation } from "../hooks/useLocation";
import { useNearbyToilets } from "../hooks/useNearbyToilets";
import { useRoute } from "../hooks/useRoute";
import { useTrafficEta } from "../hooks/useTrafficEta";
import { useRouteTraffic } from "../hooks/useRouteTraffic";
import { useReducedMotion } from "../hooks/useReducedMotion";
import type { RootStackParamList } from "../navigation/types";
import { useHistory } from "../stores/history";
import { useSettings } from "../stores/settings";
import { useMapStore } from "../stores/mapStore";
import { useToast } from "../stores/toast";
import {
  colors,
  fonts,
  motion,
  outline,
  radius,
  scrim,
  spacing,
  type,
} from "../theme";
import {
  displayPlaceName,
  distanceBubble,
  formatDistance,
  formatWalking,
  openLabel,
  statusColor,
} from "../utils/format";
import type { NearbyToilet } from "../types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

// Mở thẳng trang bật định vị của hệ thống (openSettings chỉ mở App Info).
function openLocationSettings() {
  if (Platform.OS === "android") {
    Linking.sendIntent("android.settings.LOCATION_SOURCE_SETTINGS").catch(() =>
      Linking.openSettings(),
    );
  } else {
    Linking.openSettings();
  }
}

// Data nearby hiện tại có thuộc vùng quanh GPS không: điểm gần GPS nhất
// trong list <= 1km, hoặc tâm truy vấn cách GPS <= 800m. Có GPS mà list
// vẫn thuộc vùng user đã kéo tới thì không được chọn WC từ list đó.
function freshAroundGps(
  toilets: NearbyToilet[],
  userLocation: { latitude: number; longitude: number } | null,
  dataCenter: { latitude: number; longitude: number } | null,
): boolean {
  if (!userLocation) return true;
  let nearestToGps = Infinity;
  for (const t of toilets) {
    const d = distanceMeters(userLocation, {
      latitude: t.latitude,
      longitude: t.longitude,
    });
    if (d < nearestToGps) nearestToGps = d;
  }
  return (
    nearestToGps <= 1000 ||
    (dataCenter != null && distanceMeters(userLocation, dataCenter) <= 800)
  );
}

// Chọn WC tự động: ưu tiên WC công cộng gần nhất (mục đích chính của
// app); list không có WC công cộng nào (đã lọc/không có dữ liệu) thì
// mới lấy điểm gần nhất bất kỳ (cửa hàng tiện lợi, cây xăng...).
function pickAutoWc(
  toilets: NearbyToilet[],
  origin: { latitude: number; longitude: number },
): NearbyToilet | null {
  let nearestPublic: NearbyToilet | null = null;
  let bestPublic = Infinity;
  let nearest: NearbyToilet | null = null;
  let best = Infinity;
  for (const t of toilets) {
    const d = distanceMeters(origin, {
      latitude: t.latitude,
      longitude: t.longitude,
    });
    if (d < best) {
      best = d;
      nearest = t;
    }
    if (t.toilet_type === "PUBLIC" && d < bestPublic) {
      bestPublic = d;
      nearestPublic = t;
    }
  }
  return nearestPublic ?? nearest;
}

// ~zoom 15.5 MapLibre (tương đương ~zoom 15 Google Maps trên khung nhìn dọc).
const DELTA = DEFAULT_LATITUDE_DELTA;
const MIN_ZOOM = MIN_MAP_ZOOM;
const MAX_ZOOM = MAX_MAP_ZOOM;
// Kéo map dưới ngưỡng này thì giữ nguyên query center -> không fetch.
// Tránh fetch liên tục khi dịch chuyển nhẹ; chỉ fetch khi kéo xa hẳn.
const MIN_FETCH_DISTANCE_M = 500;
// Tooltip tiêu đề pin gần tâm: nửa chiều cao marker (wrap ~115dp / 2)
// + khe hở phía trên pin.
const TIP_LIFT = 64;
// Tooltip chỉ chạy khi zoom đủ gần (latitudeDelta nhỏ, ~zoom >= 14).
// Zoom ra xa quá (nhìn cả vùng/thành phố) thì tắt để khỏi rối bản đồ.
const TIP_MAX_LATITUDE_DELTA = 0.03;
// Gôm cụm pin kiểu Google Maps: chỉ khi zoom xa hơn ngưỡng tooltip (2 chế
// độ tách bạch: gần = pin lẻ + tooltip, xa = bubble đếm). Khung nhìn chia
// thành lưới CLUSTER_CELLS ô dọc; pin chung ô (>=2) gộp thành 1 cụm.
const CLUSTER_CELLS = 8;

type ClusterPoint = {
  key: string;
  latitude: number;
  longitude: number;
  count: number;
};

// Pin focus (kết quả AI không có trong list nearby). PointAnnotation trên
// Android raster child view thành bitmap lúc mount; HomeScreen đổi key + id
// `focus-${focusSeq}-${focusTapEpoch}` để remount khi đổi điểm focus hoặc
// sau khi chạm (Android không bắn onSelected lần 2 nếu marker vẫn active).
function FocusPinMarker({
  annotationId,
  latitude,
  longitude,
  name,
  onPress,
}: {
  annotationId: string;
  latitude: number;
  longitude: number;
  name?: string | null;
  onPress: () => void;
}) {
  return (
    <PointAnnotation
      id={annotationId}
      coordinate={[longitude, latitude]}
      anchor={{ x: 0.5, y: 1 }}
      onSelected={onPress}
    >
      <View style={styles.focusWrap} collapsable={false}>
        <View style={styles.focusPin}>
          <ToiletArt size={32} color={colors.surface} />
        </View>
        <View style={styles.ground} />
        {!!name && (
          <View style={styles.focusLabel}>
            <Text style={styles.focusLabelText} numberOfLines={1}>
              {displayPlaceName(name)}
            </Text>
          </View>
        )}
      </View>
    </PointAnnotation>
  );
}

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  // Khoảng bị BottomNav (overlay) che ở đáy màn: bar + safe-area.
  const navClear = BOTTOM_NAV_HEIGHT + Math.max(insets.bottom, 8);
  const navigation = useNavigation<Nav>();
  const locationState = useLocation();
  const {
    items: toilets,
    total,
    isLoading,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    dataCenter,
  } = useNearbyToilets();
  const center = useMapStore((s) => s.center);
  const userLocation = useMapStore((s) => s.userLocation);
  const gpsOrigin = useMapStore((s) => s.gpsOrigin);
  const routeStart = useMapStore((s) => s.routeStart);
  const selected = useMapStore((s) => s.selected);
  const select = useMapStore((s) => s.select);
  const setCenter = useMapStore((s) => s.setCenter);
  const filters = useMapStore((s) => s.filters);
  const setFilters = useMapStore((s) => s.setFilters);
  const resetFilters = useMapStore((s) => s.resetFilters);
  const defaultRadius = useSettings((s) => s.defaultRadius);
  const autoFind = useSettings((s) => s.autoFind);

  const listRef = useRef<BottomSheet>(null);
  const filterRef = useRef<BottomSheet>(null);
  const addrRef = useRef<BottomSheet>(null);
  const startRef = useRef<BottomSheet>(null);
  // Sheet tìm WC theo địa chỉ đang mở: ẩn topbar Home để không hiện
  // 2 thanh tìm kiếm cùng lúc.
  const [addrOpen, setAddrOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  // Đăng ký các sheet với stack Back của MainTabs: hardware Back đóng sheet
  // trên cùng thay vì bật dialog thoát app.
  useSheetBack(listOpen, () => listRef.current?.close());
  useSheetBack(addrOpen, () => addrRef.current?.close());
  useSheetBack(startOpen, () => startRef.current?.close());
  const mapRef = useRef<MapViewRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  // La bàn: xoay bản đồ theo hướng điện thoại (kiểu Google Maps).
  // headingAnim chạy bằng native driver (góc kim đã unwrap, không giật
  // khi heading vượt 0/360); camHeading là heading camera đang áp.
  const [compassOn, setCompassOn] = useState(false);
  const headingAnim = useRef(new Animated.Value(0)).current;
  const needleDeg = useRef(0);
  const camHeading = useRef(0);
  const headingTick = useRef(0);
  // Tô màu tuyến theo giao thông + ETA (Goong không có lớp traffic nền),
  // mặc định bật.
  const [trafficOn, setTrafficOn] = useState(true);
  // Chiều cao topbar đo bằng onLayout: locationBanner căn theo để không
  // lệch khi topbar cao/thấp khác nhau (chip huỷ đường đi, font scale...).
  const [topbarH, setTopbarH] = useState(0);
  // Chỉ mount marker sau khi style bản đồ load xong (onDidFinishLoadingMap)
  // để annotation bitmap không mount trong lúc native map còn khởi tạo.
  const [markersReady, setMarkersReady] = useState(false);
  // Android PointAnnotation: chạm lại đúng marker đang active chỉ bắn
  // onDeselected (không bắn onSelected). Đổi epoch trong key/id để remount
  // marker vừa chạm, lần chạm sau luôn vào onSelected.
  const [pinTap, setPinTap] = useState<{ id: string | null; epoch: number }>({
    id: null,
    epoch: 0,
  });
  const [clusterEpoch, setClusterEpoch] = useState(0);
  const [focusTapEpoch, setFocusTapEpoch] = useState(0);
  // Tooltip tiêu đề WC gần tâm map nhất sau khi kéo map dừng (x/y là toạ độ
  // dp của marker trong MapView, lấy từ getPointInView; dist là khoảng
  // cách vị trí user -> marker, đơn vị mét, GPS tắt thì fallback tâm map).
  const [tip, setTip] = useState<{
    id: string;
    name: string;
    dist: number;
    x: number;
    y: number;
  } | null>(null);
  const [tipSize, setTipSize] = useState({ w: 0, h: 0 });
  // Chống race: getPointInView là async, kéo tiếp thì bỏ kết quả cũ.
  const tipSeq = useRef(0);
  // Region gesture gần nhất: nguồn delta cho zoom bằng nút (+/-), vì
  // setCamera không đảm bảo phát onRegionDidChange kịp cho animation ngắn.
  const lastRegionRef = useRef<{ latitudeDelta: number } | null>(null);
  // latitudeDelta hiện tại dạng state: cụm pin cần render lại khi đổi zoom
  // (ref lastRegionRef không trigger render được).
  const [regionDelta, setRegionDelta] = useState(DELTA);
  // Trị delta đã setState lần cuối: pan không đổi zoom thì bỏ qua setState
  // để khỏi re-render cả cây marker sau mỗi lần kéo map.
  const lastStateDelta = useRef(DELTA);
  const { width: windowW, height: windowH } = useWindowDimensions();
  // Chiều cao thật của khung Home — đo qua onLayout. Từ khi BottomNav là
  // overlay, khung này phủ toàn màn hình (map chạy sau lưng nav).
  const [rootH, setRootH] = useState(windowH);
  // Bong bóng logo kéo thả tự do trong khung map (chạm = mở danh sách).
  const BUBBLE_SIZE = 68;
  const bubblePan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const bubblePos = useRef({ x: 0, y: 0 });
  const bubbleMoved = useRef(false);
  const bubbleResponder = useMemo(() => {
    const left0 = spacing.lg + insets.left;
    // 130 = bottom mặc định trong styles.listBubble (đã cộng navClear) —
    // sửa một chỗ phải sửa cả hai.
    const baseTop = rootH - (130 + navClear) - BUBBLE_SIZE;
    const minDx = 8 - left0;
    const maxDx = windowW - BUBBLE_SIZE - 8 - left0;
    // Kéo lên được sát mép trên map (cách 12dp dưới thanh trạng thái).
    const minDy = insets.top + 12 - baseTop;
    // Kéo được xuống sát mép trên của nav (cách 12dp).
    const maxDy = rootH - navClear - BUBBLE_SIZE - 12 - baseTop;
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        bubbleMoved.current = false;
      },
      onPanResponderMove: (_e, g) => {
        if (!bubbleMoved.current && Math.abs(g.dx) + Math.abs(g.dy) > 6) {
          bubbleMoved.current = true;
        }
        if (!bubbleMoved.current) return;
        bubblePan.setValue({
          x: clamp(bubblePos.current.x + g.dx, minDx, maxDx),
          y: clamp(bubblePos.current.y + g.dy, minDy, maxDy),
        });
      },
      onPanResponderRelease: (_e, g) => {
        if (!bubbleMoved.current) {
          listRef.current?.snapToIndex(2);
          return;
        }
        bubblePos.current = {
          x: clamp(bubblePos.current.x + g.dx, minDx, maxDx),
          y: clamp(bubblePos.current.y + g.dy, minDy, maxDy),
        };
      },
      // Gesture bị hệ thống cắt giữa chừng (map giành touch, đa nhiệm...):
      // vẫn lưu vị trí hiện tại đã clamp để lần kéo sau không bị nhảy.
      onPanResponderTerminate: (_e, g) => {
        bubblePos.current = {
          x: clamp(bubblePos.current.x + g.dx, minDx, maxDx),
          y: clamp(bubblePos.current.y + g.dy, minDy, maxDy),
        };
        bubblePan.setValue(bubblePos.current);
      },
    });
  }, [bubblePan, insets.left, insets.top, windowW, rootH, navClear]);
  // Banner GPS có thể đóng: user kéo map khám phá thì không bị che.
  const [bannerGone, setBannerGone] = useState(false);
  // Mới vào map mà định vị đang tắt: hỏi bật đúng 1 lần mỗi lượt vào.
  const askedEnableRef = useRef(false);
  useEffect(() => {
    if (locationState !== "DISABLED" || askedEnableRef.current) return;
    askedEnableRef.current = true;
    Alert.alert(
      "Bật định vị",
      "Flushy cần vị trí của bạn để tìm WC gần nhất và chỉ đường. Bật định vị ngay?",
      [
        { text: "Để sau", style: "cancel" },
        { text: "Mở cài đặt", onPress: openLocationSettings },
      ],
    );
  }, [locationState]);
  // Tắt định vị giữa chừng: banner phải hiện lại dù user từng đóng tay.
  // Bật lại định vị sau khi user đã kéo map đi xa: bay camera về vị trí GPS
  // thật, bỏ chọn + bỏ route cũ (đang trỏ về chỗ xa), và CHỜ nearby quanh
  // GPS tải xong mới auto chọn lại WC gần nhất để vẽ đường.
  const prevLocState = useRef(locationState);
  // Mốc thời gian GPS vừa được bật lại: auto-focus chỉ chạy lại khi nearby
  // có data mới hơn mốc này VÀ data thuộc vùng quanh GPS (hoặc list cũ đã
  // có WC cách GPS <= 1km). Không có chốt 5s mở khoá non: API chậm/lỗi mà
  // thả gate sớm sẽ chọn nhầm từ list cũ quanh chỗ user kéo tới.
  const gpsRecoveredAt = useRef<number | null>(null);
  // Lượt auto-focus ngay sau phục hồi GPS: chỉ chọn + vẽ đường, KHÔNG bay
  // camera (giữ camera ở vị trí GPS vừa recenter).
  const recoveryAutoFocus = useRef(false);
  useEffect(() => {
    const prev = prevLocState.current;
    prevLocState.current = locationState;
    if (locationState === "DISABLED" && prev === "GRANTED") {
      setBannerGone(false);
    }
    if (
      locationState === "GRANTED" &&
      (prev === "DISABLED" || prev === "ERROR" || prev === "DENIED")
    ) {
      const u = useMapStore.getState().userLocation;
      const autoId = autoFocusedId.current;
      const curFocus = useMapStore.getState().focus;
      gpsRecoveredAt.current = Date.now();
      // Xoá đường đi cũ đang trỏ về chỗ user kéo tới lúc chưa có GPS.
      select(null);
      tipSeq.current += 1;
      setTip(null);
      // Focus do auto-focus đặt thì bỏ; user tự focus từ tìm kiếm thì giữ.
      if (!curFocus || curFocus.id == null || curFocus.id === autoId) {
        clearFocus();
      }
      didAutoFocus.current = false;
      autoUsedGps.current = false;
      autoFocusedId.current = null;
      if (__DEV__) {
        console.log(
          `[home] gps recovery: ${prev}->${locationState} ` +
            `u=${u ? `${u.latitude.toFixed(5)},${u.longitude.toFixed(5)}` : "null"}`,
        );
      }
      if (u) {
        easeMapCamera(cameraRef.current, {
          centerCoordinate: [u.longitude, u.latitude],
          zoomLevel: MAP_RECENTER_ZOOM,
          animationDuration: 800,
        });
      }
    }
  }, [locationState]);
  // Sheet 3 nấc: thu gọn 12% (lộ handle + tiêu đề) / nửa 25% / đầy 80% màn hình.
  const listSnaps = useMemo(() => ["12%", "25%", "80%"], []);
  const area = useMapStore((s) => s.area);
  const areaKey = area ? `${area.latitude},${area.longitude}` : null;
  const focus = useMapStore((s) => s.focus);
  const focusSeq = useMapStore((s) => s.focusSeq);
  const clearFocus = useMapStore((s) => s.clearFocus);
  const focusOn = useMapStore((s) => s.focusOn);

  // Số bộ lọc đang bật: hiện badge trên nút Lọc để user luôn thấy state.
  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (filters.free_only) n += 1;
    if (filters.open_now) n += 1;
    if (filters.wheelchair) n += 1;
    if (filters.gender) n += 1;
    if (filters.toilet_type) n += 1;
    if (filters.sort !== "smart") n += 1;
    if (filters.radius !== defaultRadius) n += 1;
    if (area) n += 1;
    return n;
  }, [filters, area, defaultRadius]);

  // Empty-state CTA: nới rộng bán kính tối đa thay vì bắt user mò Filter.
  const widenSearch = useCallback(() => {
    setFilters({ radius: 5000 });
  }, [setFilters]);

  const selectedId = selected?.id;
  // Pop nhẹ cho panel tóm tắt khi user chọn marker mới: phản hồi trực quan
  // cho thao tác chọn (marker trên map không animate scale được — Android
  // snapshot bitmap, xem chú thích ToiletMarker).
  const reducedMotion = useReducedMotion();
  const routePop = useRef(new Animated.Value(1)).current;
  const prevSelectedId = useRef<string | null>(selectedId ?? null);
  useEffect(() => {
    const id = selectedId ?? null;
    if (id === prevSelectedId.current) return;
    prevSelectedId.current = id;
    if (!id) return;
    if (reducedMotion) {
      routePop.setValue(1);
      return;
    }
    routePop.setValue(0);
    Animated.timing(routePop, {
      toValue: 1,
      duration: motion.pop,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [selectedId, reducedMotion, routePop]);
  // Điểm đi lộ trình chốt 1 lần đúng lúc chọn WC (không bám userLocation
  // live): trước đây watch 75m đổi origin liên tục làm OSRM bị query churn,
  // tuyến không kịp hiện ("tính đường không được" khi vừa đi vừa bật GPS).
  // Đổi điểm đi nhập tay (routeStart) vẫn snapshot lại để tuyến cập nhật.
  const routeOrigin = useMemo(() => {
    if (!selectedId) return null;
    const s = useMapStore.getState();
    return s.userLocation ?? s.routeStart ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, routeStart]);
  // ETA giao thông (12 WC gần nhất + WC đang chọn): xếp hạng lại
  // danh sách theo thời gian di chuyển thực tế, không chỉ khoảng cách.
  // Server thiếu endpoint / key chưa bật Distance Matrix -> etaMap rỗng,
  // danh sách giữ nguyên thứ tự khoảng cách.
  // Ưu tiên origin đã chốt của WC đang chọn; chưa chọn thì dùng fix phiên
  // GPS (không phải userLocation live) để không gọi lại ETA liên tục.
  const etaOrigin = routeOrigin ?? gpsOrigin ?? routeStart ?? center;
  const etaMap = useTrafficEta(trafficOn ? etaOrigin : null, toilets, selectedId);
  const sortedToilets = useMemo(() => {
    if (!toilets.length) return toilets;
    const eta = (t: NearbyToilet) => etaMap[t.id]?.etaSeconds;
    return [...toilets].sort((a, b) => {
      const ea = eta(a);
      const eb = eta(b);
      if (ea != null && eb != null) return ea - eb;
      if (ea != null) return -1;
      if (eb != null) return 1;
      return a.distance_meters - b.distance_meters;
    });
  }, [toilets, etaMap]);
  const selectedEta = selected ? etaMap[selected.id] : undefined;
  // Specbuild §1: renderItem ổn định + row memo — bấm marker,
  // kéo route, đổi filter UI không render lại hàng trăm row.
  const renderPlaceRow = useCallback(
    ({ item }: { item: NearbyToilet }) => {
      const eta = etaMap[item.id];
      return (
        <PlaceRow toilet={item} etaMinutes={eta ? eta.etaSeconds / 60 : undefined} />
      );
    },
    [etaMap],
  );
  const dest = selected
    ? { latitude: selected.latitude, longitude: selected.longitude }
    : null;
  const route = useRoute(routeOrigin, dest);
  // Tô màu khúc kẹt trên tuyến đang vẽ (chỉ khi bật lớp giao thông và tuyến
  // là đường thật, không phải fallback đường thẳng). null = giữ 1 màu.
  const routeTraffic = useRouteTraffic(
    trafficOn && route.data && !route.data.fallback ? route.data.coords : null,
  );
  const routeLine = useMemo(
    () =>
      route.data && route.data.coords.length >= 2
        ? lineFeature(route.data.coords)
        : null,
    [route.data],
  );
  const routeTrafficLines = useMemo(
    () => (routeTraffic ? trafficFeatureCollection(routeTraffic.chunks) : null),
    [routeTraffic],
  );

  // Map vẽ thẳng từng pin (không gom cụm): 500 gần nhất, memo theo
  // (toilet, selected, focused) nên chỉ pin đổi trạng thái mới vẽ lại.
  const visiblePins = useMemo(() => toilets.slice(0, 500), [toilets]);

  // Gôm cụm khi zoom xa hơn ngưỡng tooltip: chia khung nhìn thành lưới
  // CLUSTER_CELLS ô; pin chung ô gộp thành 1 bubble đếm (toạ độ trung
  // bình). Pin đang chọn cũng gộp luôn (kiểu Google Maps): để riêng thì
  // bubble núp sau pin to trông chồng chéo; zoom vào là pin hiện lại.
  const { clusterPoints, singlePins } = useMemo(() => {
    const clusters: ClusterPoint[] = [];
    if (!markersReady || regionDelta <= TIP_MAX_LATITUDE_DELTA) {
      return { clusterPoints: clusters, singlePins: visiblePins };
    }
    const cell = Math.max(regionDelta / CLUSTER_CELLS, 1e-6);
    const groups = new Map<
      string,
      { latSum: number; lngSum: number; count: number; first: NearbyToilet }
    >();
    const singles: NearbyToilet[] = [];
    for (const t of visiblePins) {
      const key = `${Math.floor(t.latitude / cell)}:${Math.floor(t.longitude / cell)}`;
      const g = groups.get(key);
      if (g) {
        g.latSum += t.latitude;
        g.lngSum += t.longitude;
        g.count += 1;
      } else {
        groups.set(key, {
          latSum: t.latitude,
          lngSum: t.longitude,
          count: 1,
          first: t,
        });
      }
    }
    groups.forEach((g, key) => {
      if (g.count === 1) {
        singles.push(g.first);
      } else {
        clusters.push({
          key,
          latitude: g.latSum / g.count,
          longitude: g.lngSum / g.count,
          count: g.count,
        });
      }
    });
    return { clusterPoints: clusters, singlePins: singles };
  }, [markersReady, visiblePins, regionDelta]);

  // Pin nhỏ lại khi zoom gần (mỗi nấc zoom = delta giảm nửa) để đỡ chồng
  // chéo giữa các WC sát nhau. Chỉ 2 mốc 0.9/0.8 theo nấc zoom nguyên —
  // đổi liên tục sẽ re-render + re-snapshot bitmap hàng trăm marker mỗi lần.
  const markerScale = useMemo(() => {
    if (regionDelta >= DELTA) return 1;
    const stepsIn = Math.round(Math.log2(DELTA / regionDelta));
    return stepsIn >= 3 ? 0.8 : stepsIn >= 2 ? 0.9 : 1;
  }, [regionDelta]);

  // Kéo map dừng: tìm WC gần tâm nhất, đủ gần thì hiện tooltip tiêu đề.
  // Ngưỡng theo khung nhìn (~20% chiều cao màn, sàn 30m); chỉ khi zoom
  // đủ gần (delta <= TIP_MAX_LATITUDE_DELTA) mới chạy.
  const showNearestTip = useCallback(
    async (r: { latitude: number; longitude: number; latitudeDelta: number }) => {
      const seq = ++tipSeq.current;
      const tooFar = r.latitudeDelta > TIP_MAX_LATITUDE_DELTA;
      if (!markersReady || visiblePins.length === 0 || tooFar) {
        setTip(null);
        return;
      }
      let best: NearbyToilet | null = null;
      let bestD = Infinity;
      for (const t of visiblePins) {
        const d = distanceMeters(r, { latitude: t.latitude, longitude: t.longitude });
        if (d < bestD) {
          bestD = d;
          best = t;
        }
      }
      const thresholdM = Math.max(30, r.latitudeDelta * 111320 * 0.2);
      if (!best || bestD > thresholdM) {
        setTip(null);
        return;
      }
      try {
        const pt = await mapRef.current?.getPointInView([
          best.longitude,
          best.latitude,
        ]);
        if (seq !== tipSeq.current) return;
        if (!pt) {
          setTip(null);
          return;
        }
        // Khoảng cách hiển thị: từ vị trí user tới marker; GPS tắt thì
        // fallback khoảng cách tâm map -> marker (bestD).
        const u = useMapStore.getState().userLocation;
        const dist = u
          ? distanceMeters(u, { latitude: best.latitude, longitude: best.longitude })
          : bestD;
        // Tên fallback từ BE có thể kèm toạ độ "(10.77, 106.70)": bỏ khi
        // hiện tooltip cho gọn.
        const name = displayPlaceName(best.name);
        setTip({
          id: best.id,
          name,
          dist,
          x: pt[0],
          y: pt[1],
        });
      } catch {
        if (seq === tipSeq.current) setTip(null);
      }
    },
    [markersReady, visiblePins],
  );
  // Route về là ôm cả đường đi vào khung hình (trừ hao topbar + sheet).
  // Guard selected: tránh fit theo data cũ của marker đã bỏ chọn.
  // Chỉ fit 1 lần mỗi lượt chọn: GPS trôi sẽ refetch route (key theo
  // origin) nhưng không giật camera liên tục.
  const fittedId = useRef<string | null>(null);
  // Lượt chọn do phục hồi GPS: chỉ vẽ route, KHÔNG fit camera — người dùng
  // vừa bật định vị cần thấy vị trí mình; fit route sẽ kéo camera tới WC
  // (xa nếu dữ liệu thưa), tưởng như app tự chỉ đường đi đâu rất xa.
  const skipRouteFitFor = useRef<string | null>(null);
  useEffect(() => {
    if (!selected) {
      fittedId.current = null;
      return;
    }
    if (fittedId.current === selected.id) return;
    const coords = route.data?.coords;
    if (!coords || coords.length < 2) return;
    const last = coords[coords.length - 1];
    const same =
      Math.abs(last.latitude - selected.latitude) < 0.0002 &&
      Math.abs(last.longitude - selected.longitude) < 0.0002;
    if (!same) return;
    if (skipRouteFitFor.current === selected.id) {
      skipRouteFitFor.current = null;
      fittedId.current = selected.id;
      return;
    }
    fittedId.current = selected.id;
    fitMapCamera(cameraRef.current, coords, [150, 50, 340, 50], 500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.data, selected]);

  // Vào Home: tự chọn WC gần nhất để vẽ đường đi (polyline) + focus
  // camera vào đó. Chỉ làm 1 lần: user đã chọn / đang focus điểm khác
  // (tìm theo địa chỉ...) thì tôn trọng, không giật lại.
  // KHÔNG tự bật modal (che map, ép đóng mới khám phá được): pin đã
  // highlight + routeBar trong sheet lộ thông tin, user chủ động mở.
  // Lưu ý: chờ GPS xong mới chọn (đang LOADING mà list về trước thì
  // "gần nhất" tính từ tâm bản đồ fallback -> sai). Nếu lần chọn đầu
  // lỡ dùng tâm bản đồ (GPS về muộn / user bật GPS sau) thì tính lại
  // khi có GPS, miễn user chưa tự chọn điểm khác.
  const didAutoFocus = useRef(false);
  const autoFocusedId = useRef<string | null>(null);
  const autoUsedGps = useRef(false);
  // User đã chủ động huỷ đường đi (chip trên map / nút X trong routeBar):
  // không auto-chọn WC gần nhất vẽ lại nữa trong phiên này.
  const autoRouteCancelled = useRef(false);
  // Nút "tìm nhanh WC": bấm khi list quanh GPS chưa tải xong -> chờ data
  // về rồi chọn (tránh vẽ đường tới điểm cũ ở chỗ user vừa kéo map tới).
  const quickFindPending = useRef(false);
  useEffect(() => {
    // User tắt "Tự động tìm WC" trong Cài đặt: không tự chọn/chỉ đường.
    if (!autoFind) return;
    if (autoRouteCancelled.current) return;
    // Data hiện tại có thuộc vùng quanh GPS không: tâm truy vấn cách GPS
    // <= 800m (query đã recenter đúng) hoặc trong list có WC cách GPS
    // <= 1km (cache cũ quanh GPS vẫn dùng tốt — khoảng cách đã tính lại
    // phía client). Có GPS mà list vẫn thuộc vùng user đã kéo tới thì
    // KHÔNG được auto chọn từ list đó — sẽ vẽ đường tới điểm xa GPS.
    const gpsDataFresh = freshAroundGps(toilets, userLocation, dataCenter);
    if (__DEV__) {
      console.log(
        `[home] gate: state=${locationState} toilets=${toilets.length} ` +
          `u=${userLocation ? `${userLocation.latitude.toFixed(5)},${userLocation.longitude.toFixed(5)}` : "null"} ` +
          `sel=${selected?.id ?? "null"} fresh=${gpsDataFresh} ` +
          `rec=${gpsRecoveredAt.current != null} didAuto=${didAutoFocus.current} ` +
          `usedGps=${autoUsedGps.current}`,
      );
    }
    // GPS vừa bật lại: chờ nearby quanh vị trí GPS tải xong rồi mới chọn
    // lại WC gần nhất. Điều kiện phải kèm điểm truy vấn nằm quanh GPS:
    // nếu user kéo map đi nơi khác đúng lúc API trả về, list mới tuy mới
    // nhưng thuộc vùng đã kéo tới — chọn từ đó sẽ vẽ đường tới cửa hàng xa.
    if (gpsRecoveredAt.current != null) {
      // Đọc state SỐNG trong store: effect phục hồi cùng commit này vừa
      // select(null)/clearFocus(), còn `selected`/`focus` của closure vẫn
      // giữ giá trị CŨ — dùng closure sẽ tự tắt gate ngay khi vừa bật.
      const liveSel = useMapStore.getState().selected;
      const liveFocus = useMapStore.getState().focus;
      // User tự chọn điểm / focus địa chỉ khác trong lúc chờ: tôn trọng.
      if (liveSel || liveFocus) {
        gpsRecoveredAt.current = null;
      } else {
        // Chưa có data quanh GPS: chờ tiếp, KHÔNG auto chọn theo list cũ
        // (kể cả khi API chậm/lỗi — thà không vẽ đường còn hơn vẽ sai).
        if (!userLocation || !gpsDataFresh) return;
        gpsRecoveredAt.current = null;
        recoveryAutoFocus.current = true;
      }
    }
    // Lưới an toàn khi lỡ nhịp GPS tắt/bật (toggle Quick Settings nhanh
    // hơn nhịp poll 4s): WC auto-chọn nằm quá xa GPS trong khi camera
    // cũng ở xa GPS -> coi như vừa phục hồi, bỏ chọn + bay về GPS.
    // Focus do auto-focus đặt (id trùng autoFocusedId) không tính là focus
    // user tự chọn — trước đây đòi focus null nên lưới này gần như không
    // bao giờ chạy (auto-focus luôn set focus).
    if (
      gpsRecoveredAt.current == null &&
      locationState === "GRANTED" &&
      userLocation != null &&
      center != null &&
      (focus == null || focus.id === autoFocusedId.current) &&
      selected != null &&
      selected.id === autoFocusedId.current &&
      distanceMeters(userLocation, selected) > 4000 &&
      distanceMeters(userLocation, center) > 4000
    ) {
      gpsRecoveredAt.current = Date.now();
      select(null);
      clearFocus();
      didAutoFocus.current = false;
      autoUsedGps.current = false;
      autoFocusedId.current = null;
      setCenter({
        latitude: userLocation.latitude,
        longitude: userLocation.longitude,
      });
      easeMapCamera(cameraRef.current, {
        centerCoordinate: [userLocation.longitude, userLocation.latitude],
        zoomLevel: MAP_RECENTER_ZOOM,
        animationDuration: 800,
      });
      return;
    }
    const canRefocus =
      didAutoFocus.current &&
      !autoUsedGps.current &&
      userLocation != null &&
      gpsDataFresh &&
      (!selected || selected.id === autoFocusedId.current) &&
      (!focus || focus.id === autoFocusedId.current);
    if (didAutoFocus.current && !canRefocus) return;
    if (!didAutoFocus.current && (selected || focus)) {
      didAutoFocus.current = true;
      return;
    }
    // GPS đang lấy lần đầu: đợi, đừng chốt "gần nhất" theo tâm fallback.
    if (!userLocation && locationState === "LOADING") return;
    // Có GPS nhưng nearby chưa tải quanh GPS: chờ, không chọn theo list cũ.
    if (!gpsDataFresh) return;
    const origin = userLocation ?? center;
    if (__DEV__) {
      console.log(
        `[home] auto-focus check: toilets=${toilets.length} ` +
          `origin=${origin ? `${origin.latitude},${origin.longitude}` : "null"}`,
      );
    }
    if (!origin || toilets.length === 0) return;
    const nearest = pickAutoWc(toilets, origin);
    if (!nearest) return;
    didAutoFocus.current = true;
    autoFocusedId.current = nearest.id;
    autoUsedGps.current = userLocation != null;
    select(nearest);
    if (recoveryAutoFocus.current) {
      // Ngay sau phục hồi GPS: chỉ vẽ đường tới WC gần nhất, giữ camera
      // ở vị trí GPS (không giật sang WC như lần auto-focus đầu).
      recoveryAutoFocus.current = false;
      skipRouteFitFor.current = nearest.id;
    } else {
      focusOn({
        latitude: nearest.latitude,
        longitude: nearest.longitude,
        id: nearest.id,
        name: nearest.name ?? null,
        keepCenter: true,
      });
    }
    if (__DEV__) {
      console.log(
        `[home] auto-focus: nearest=${nearest.id} type=${nearest.toilet_type ?? "null"} skipFit=${skipRouteFitFor.current === nearest.id}`,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    toilets,
    userLocation,
    center,
    selectedId,
    focusSeq,
    locationState,
    dataCenter,
    autoFind,
  ]);

  // Nút tìm nhanh WC chạy y như auto-focus: chọn WC công cộng gần nhất,
  // vẽ đường + bay camera tới điểm đó. Bấm lại sau khi user đã huỷ đường
  // đi cũng hoạt động (thao tác chủ động).
  const runQuickFind = (origin: { latitude: number; longitude: number }) => {
    const target = pickAutoWc(toilets, origin);
    if (!target) return;
    autoRouteCancelled.current = false;
    didAutoFocus.current = true;
    autoFocusedId.current = target.id;
    autoUsedGps.current = useMapStore.getState().userLocation != null;
    select(target);
    focusOn({
      latitude: target.latitude,
      longitude: target.longitude,
      id: target.id,
      name: target.name ?? null,
    });
    if (__DEV__) {
      console.log(
        `[home] quick-find: id=${target.id} type=${target.toilet_type ?? "null"}`,
      );
    }
  };
  const quickFind = () => {
    const settings = useSettings.getState();
    if (settings.autoFind) {
      // Đang bật -> bấm để tắt tự động tìm (lưu vào máy, áp cả lần mở
      // app sau). Chỉ dọn route do auto-focus vẽ; lựa chọn tay giữ nguyên.
      settings.setAutoFind(false);
      quickFindPending.current = false;
      const st = useMapStore.getState();
      if (st.selected && st.selected.id === autoFocusedId.current) {
        autoRouteCancelled.current = true;
        autoFocusedId.current = null;
        recoveryAutoFocus.current = false;
        st.select(null);
        st.clearFocus();
      }
      useToast.getState().show("Đã tắt tự động tìm WC");
      return;
    }
    // Đang tắt -> bật lại và tìm WC công cộng gần nhất luôn.
    settings.setAutoFind(true);
    const st = useMapStore.getState();
    const origin = st.userLocation ?? st.center;
    if (!origin) {
      useToast.getState().show("Chưa xác định được vị trí của bạn");
      return;
    }
    if (
      toilets.length > 0 &&
      freshAroundGps(toilets, st.userLocation, dataCenter)
    ) {
      runQuickFind(origin);
      return;
    }
    // Chưa có data quanh GPS: kéo query về vị trí thật rồi chọn khi tải
    // xong — không chọn theo list cũ quanh chỗ user vừa kéo map tới.
    quickFindPending.current = true;
    if (st.userLocation) {
      st.setCenter({
        latitude: st.userLocation.latitude,
        longitude: st.userLocation.longitude,
      });
      easeMapCamera(cameraRef.current, {
        centerCoordinate: [st.userLocation.longitude, st.userLocation.latitude],
        zoomLevel: MAP_RECENTER_ZOOM,
        animationDuration: 500,
      });
    }
    useToast.getState().show("Đang tìm WC quanh vị trí của bạn…");
  };
  // Chờ data nearby quanh GPS tải xong sau khi bấm nút tìm nhanh.
  useEffect(() => {
    if (!quickFindPending.current) return;
    if (!autoFind) {
      quickFindPending.current = false;
      return;
    }
    const st = useMapStore.getState();
    const origin = st.userLocation ?? st.center;
    if (!origin || toilets.length === 0) return;
    if (!freshAroundGps(toilets, st.userLocation, dataCenter)) return;
    quickFindPending.current = false;
    const target = pickAutoWc(toilets, origin);
    if (!target) return;
    // Gate auto-focus vừa chọn/focus đúng điểm này trong cùng lượt data:
    // khỏi select + bay camera lần 2.
    if (st.selected?.id === target.id && st.focus?.id === target.id) return;
    runQuickFind(origin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toilets, dataCenter, locationState, autoFind]);

  // Fly to picked area: animate camera + move query center (nearby reloads).
  useEffect(() => {
    if (!area) return;
    easeMapCamera(cameraRef.current, {
      centerCoordinate: [area.longitude, area.latitude],
      zoomLevel: MAP_AREA_ZOOM,
      animationDuration: 800,
    });
    setCenter({ latitude: area.latitude, longitude: area.longitude });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaKey]);

  // WC đang focus có trùng với pin nearby không (theo id hoặc ~30m).
  // Trùng -> highlight pin đó; không trùng -> vẽ pin focus riêng.
  const isNearFocus = (
    t: { latitude: number; longitude: number },
    f: { latitude: number; longitude: number },
  ) =>
    Math.abs(t.latitude - f.latitude) < 0.0003 &&
    Math.abs(t.longitude - f.longitude) < 0.0003;
  const focusMatch = focus
    ? toilets.find(
        (t) => (focus.id != null && t.id === focus.id) || isNearFocus(t, focus),
      )
    : undefined;
  // Focus a single WC (e.g. tapped in AI scan results): center camera on it.
  useEffect(() => {
    if (!focus || focusSeq === 0) return;
    easeMapCamera(cameraRef.current, {
      centerCoordinate: [focus.longitude, focus.latitude],
      zoomLevel: MAP_FOCUS_ZOOM,
      animationDuration: 800,
    });
    if (!focus.keepCenter) {
      setCenter({ latitude: focus.latitude, longitude: focus.longitude });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSeq]);

  // Huỷ đường đi đang vẽ (kể cả đường tự động tới WC gần nhất): bỏ chọn +
  // chặn auto-chọn lại cho tới khi user tự chọn điểm khác.
  const cancelRoute = () => {
    autoRouteCancelled.current = true;
    autoFocusedId.current = null;
    recoveryAutoFocus.current = false;
    select(null);
    clearFocus();
  };

  // Nút Bắt đầu (giống màn Chỉ đường): mở Google Maps dẫn tới WC đang chọn.
  // GPS tắt + có điểm đi nhập tay: bắt đầu từ điểm đó.
  const openExternal = () => {
    if (!selected) return;
    const fromParam =
      !userLocation && routeStart
        ? `&origin=${routeStart.latitude},${routeStart.longitude}`
        : "";
    Linking.openURL(
      `https://www.google.com/maps/dir/?api=1&destination=${selected.latitude},${selected.longitude}${fromParam}`,
    );
  };

  const recenter = () => {
    const target = userLocation ?? center;
    if (!target) return;
    // Đồng bộ query center để list nearby reload theo vị trí GPS.
    setCenter({ latitude: target.latitude, longitude: target.longitude });
    easeMapCamera(cameraRef.current, {
      centerCoordinate: [target.longitude, target.latitude],
      zoomLevel: MAP_RECENTER_ZOOM,
      animationDuration: 500,
    });
  };

  // Theo dõi la bàn khi bật: kim + camera xoay theo hướng điện thoại.
  // Camera chỉ cập nhật khi lệch ≥2° và cách nhau ≥150ms để đỡ rung;
  // kim quay native-driver nên không re-render HomeScreen theo cảm biến.
  useEffect(() => {
    if (!compassOn) return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    const turnNeedle = (deg: number) => {
      // Kim chỉ hướng bắc: bản đồ xoay theo heading thì kim xoay ngược lại.
      const target = -deg;
      const diff = ((target - needleDeg.current + 540) % 360) - 180;
      needleDeg.current += diff;
      Animated.timing(headingAnim, {
        toValue: needleDeg.current,
        duration: 120,
        easing: Easing.linear,
        useNativeDriver: true,
      }).start();
    };
    Location.watchHeadingAsync((h) => {
      const deg = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
      if (!Number.isFinite(deg) || deg < 0) return;
      turnNeedle(deg);
      const now = Date.now();
      if (now - headingTick.current < 150) return;
      const delta = Math.abs(((deg - camHeading.current + 540) % 360) - 180);
      if (delta < 2) return;
      headingTick.current = now;
      camHeading.current = deg;
      easeMapCamera(cameraRef.current, {
        heading: deg,
        animationDuration: 150,
      });
    })
      .then((s) => {
        if (cancelled) s.remove();
        else sub = s;
      })
      .catch(() => {
        setCompassOn(false);
        useToast.getState().show("Thiết bị không hỗ trợ la bàn");
      });
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [compassOn, headingAnim]);

  const toggleCompass = () => {
    if (compassOn) {
      setCompassOn(false);
      camHeading.current = 0;
      easeMapCamera(cameraRef.current, {
        heading: 0,
        animationDuration: 300,
      });
      const diff = ((0 - needleDeg.current + 540) % 360) - 180;
      needleDeg.current += diff;
      Animated.timing(headingAnim, {
        toValue: needleDeg.current,
        duration: 300,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
      return;
    }
    setCompassOn(true);
  };

  // defaultSettings của Camera chỉ ăn 1 lần lúc mount, trong khi GPS tươi
  // thường về sau -> tự bay camera tới GPS lần đầu có, không bắt user
  // bấm recenter tay.
  const firstFix = useRef(false);
  useEffect(() => {
    if (!userLocation || firstFix.current) return;
    firstFix.current = true;
    easeMapCamera(cameraRef.current, {
      centerCoordinate: [userLocation.longitude, userLocation.latitude],
      zoomLevel: MAP_RECENTER_ZOOM,
      animationDuration: 800,
    });
  }, [userLocation]);

  // WC tìm bằng AI theo địa chỉ -> focus đúng điểm đó trên bản đồ.
  // setCenter lái nearby query, focusOn lái camera (effect focusSeq).
  // Truyền id (nếu có) để highlight đúng pin nearby khi trùng (~30m).
  const pickAddress = (pick: AddressPick) => {
    const coords = { latitude: pick.latitude, longitude: pick.longitude };
    setCenter(coords);
    focusOn({
      ...coords,
      id: pick.id ?? undefined,
      name: pick.name ?? null,
      keepCenter: true,
    });
    addrRef.current?.close();
    useHistory
      .getState()
      .log("search", `Tìm theo địa chỉ "${pick.name ?? "vị trí đã chọn"}"`);
  };

  // Bấm marker: vào thẳng màn chi tiết toilet. Đổi epoch của pin để key/id
  // đổi -> PointAnnotation remount sau khi quay lại (reset active marker).
  const handleMarkerPress = useCallback(
    (t: NearbyToilet) => {
      setPinTap((prev) => ({ id: t.id, epoch: prev.epoch + 1 }));
      navigation.navigate("Detail", { id: t.id });
    },
    [navigation],
  );

  const zoomBy = async (delta: number) => {
    // Tự ẩn tooltip rồi tính lại theo camera mới sau khi animation xong.
    tipSeq.current += 1;
    setTip(null);
    try {
      const [zoom, center] = await Promise.all([
        mapRef.current?.getZoom(),
        mapRef.current?.getCenter(),
      ]);
      const cur = zoom ?? HOME_ZOOM;
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, cur + delta));
      const step = next - cur;
      easeMapCamera(cameraRef.current, {
        zoomLevel: next,
        animationDuration: 300,
      });
      if (step !== 0 && center) {
        // Mỗi nấc zoom ±1 = delta chia/nhân đôi; cộng dồn vào
        // lastRegionRef để nhiều nấc liên tiếp vẫn đúng.
        const base = lastRegionRef.current?.latitudeDelta ?? DELTA;
        const latitudeDelta = base * Math.pow(2, -step);
        lastRegionRef.current = { latitudeDelta };
        lastStateDelta.current = latitudeDelta;
        setRegionDelta(latitudeDelta);
        setTimeout(() => {
          showNearestTip({
            latitude: center[1],
            longitude: center[0],
            latitudeDelta,
          });
        }, 360);
      }
    } catch {
      // fail-soft: camera unavailable
    }
  };

  // Bấm bubble cụm: bay tới tâm cụm + zoom thêm 2 nấc (delta /4) để cụm
  // tách thành pin lẻ; về vùng gần thì tooltip cũng được tính lại.
  const zoomToCluster = async (c: ClusterPoint) => {
    setClusterEpoch((n) => n + 1);
    tipSeq.current += 1;
    setTip(null);
    try {
      const cur = (await mapRef.current?.getZoom()) ?? HOME_ZOOM;
      const next = Math.min(MAX_ZOOM, cur + 2);
      easeMapCamera(cameraRef.current, {
        centerCoordinate: [c.longitude, c.latitude],
        zoomLevel: next,
        animationDuration: 350,
      });
      const step = next - cur;
      if (step > 0) {
        const base = lastRegionRef.current?.latitudeDelta ?? regionDelta;
        const latitudeDelta = base * Math.pow(2, -step);
        lastRegionRef.current = { latitudeDelta };
        lastStateDelta.current = latitudeDelta;
        setRegionDelta(latitudeDelta);
        setTimeout(() => {
          showNearestTip({
            latitude: c.latitude,
            longitude: c.longitude,
            latitudeDelta,
          });
        }, 400);
      }
    } catch {
      // fail-soft: camera unavailable
    }
  };

  if (!center) {
    return (
      <View
        style={[
          styles.loading,
          {
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <View style={styles.loadingTile}>
          <Image source={APP_LOGO} style={styles.loadingLogo} />
        </View>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Đang tìm vị trí của bạn...</Text>
        <Text style={styles.loadingSub}>Chuẩn bị bản đồ toy</Text>
      </View>
    );
  }

  return (
    <View style={styles.root} onLayout={(e) => setRootH(e.nativeEvent.layout.height)}>
      {GOONG_MAP_STYLE_URL ? (
        <MapView
          ref={mapRef}
          style={styles.map}
          mapStyle={GOONG_MAP_STYLE_URL}
          regionDidChangeDebounceTime={0}
          onDidFinishLoadingMap={() => setMarkersReady(true)}
          zoomEnabled
          scrollEnabled
          pitchEnabled
          rotateEnabled
          attributionEnabled
          logoEnabled={false}
          compassEnabled={false}
          onRegionDidChange={(f) => {
            const r = regionFromFeature(f);
            lastRegionRef.current = { latitudeDelta: r.latitudeDelta };
            // Chỉ cập nhật state khi zoom thật sự đổi (>0.4%): pan thường
            // giữ nguyên delta, tránh re-render toàn màn mỗi lần thả tay.
            if (
              Math.abs(r.latitudeDelta - lastStateDelta.current) >
              lastStateDelta.current * 0.004
            ) {
              lastStateDelta.current = r.latitudeDelta;
              setRegionDelta(r.latitudeDelta);
            }
            showNearestTip(r);
            const next = { latitude: r.latitude, longitude: r.longitude };
            // Lấy center mới nhất từ store (tránh closure cũ): dịch nhẹ thì
            // bỏ qua để không fetch, kéo xa hơn ngưỡng mới fetch.
            const prev = useMapStore.getState().center;
            if (prev && distanceMeters(prev, next) < MIN_FETCH_DISTANCE_M) return;
            setCenter(next);
          }}
          onRegionWillChange={(f) => {
            // Chỉ ẩn tooltip khi user kéo bản đồ; animation camera tự động
            // không làm mất tooltip.
            if (!f.properties?.isUserInteraction || !tip) return;
            tipSeq.current += 1;
            setTip(null);
          }}
          onPress={() => {
            clearFocus();
            select(null);
          }}
        >
          <Camera
            ref={cameraRef}
            defaultSettings={{
              centerCoordinate: [center.longitude, center.latitude],
              zoomLevel: HOME_ZOOM,
            }}
            minZoomLevel={MIN_ZOOM}
            maxZoomLevel={MAX_ZOOM}
          />
          {markersReady && userLocation && (
            <UserDot
              latitude={userLocation.latitude}
              longitude={userLocation.longitude}
            />
          )}
          {markersReady &&
            clusterPoints.map((c) => {
              const annotationId = `cluster-${c.key}-${c.count}-${clusterEpoch}`;
              return (
                <ClusterPin
                  key={annotationId}
                  annotationId={annotationId}
                  latitude={c.latitude}
                  longitude={c.longitude}
                  count={c.count}
                  onPress={() => zoomToCluster(c)}
                />
              );
            })}
          {markersReady &&
            singlePins.map((t) => {
              const tapEpoch = pinTap.id === t.id ? pinTap.epoch : 0;
              const annotationId = `toilet-${t.id}-${tapEpoch}`;
              return (
                <ToiletPin
                  // Key chứa mọi thứ ảnh hưởng bitmap annotation: scale theo
                  // nấc zoom, chọn/focus/tooltip, label khoảng cách, màu
                  // trạng thái, loại điểm + epoch chạm để Android remount
                  // thay vì giữ marker active cũ.
                  key={`${annotationId}:${markerScale}:${
                    selected?.id === t.id ? 1 : 0
                  }${focusMatch?.id === t.id ? 1 : 0}${tip?.id === t.id ? 1 : 0}:${
                    distanceBubble(t.walking_minutes, t.distance_meters).label
                  }:${statusColor(t)}:${t.toilet_type ?? ""}`}
                  annotationId={annotationId}
                  toilet={t}
                  selected={selected?.id === t.id}
                  focused={focusMatch?.id === t.id}
                  scale={markerScale}
                  tipped={tip?.id === t.id}
                  onSelect={handleMarkerPress}
                />
              );
            })}
          {/* Pin focus riêng khi WC được focus không có trong list nearby:
              icon to + xanh biển, nổi trên cùng. */}
          {focus && !focusMatch && (
            <FocusPinMarker
              // focusSeq + focusTapEpoch vào key: đổi điểm focus hoặc chạm
              // lại -> remount annotation để bitmap và trạng thái active mới.
              key={`focus-${focusSeq}-${focusTapEpoch}`}
              annotationId={`focus-${focusSeq}-${focusTapEpoch}`}
              latitude={focus.latitude}
              longitude={focus.longitude}
              name={focus.name}
              // Có id (kết quả AI trùng DB) -> vào thẳng chi tiết;
              // không thì chạm để tắt focus (fallback MapView onPress).
              onPress={() => {
                setFocusTapEpoch((n) => n + 1);
                if (focus.id) navigation.navigate("Detail", { id: focus.id });
                else clearFocus();
              }}
            />
          )}
          {/* Đường đi GPS -> marker đang chọn: viền trắng + lõi màu theo giao
              thông từng khúc (xanh thoáng / cam đông / đỏ ùn tắc); chưa có
              dữ liệu thì lõi primary như cũ.
              Guard selected vì route.data cũ vẫn còn cache sau khi bỏ chọn. */}
          {selected && routeLine && (
            <>
              <ShapeSource id="home-route" shape={routeLine}>
                <LineLayer
                  id="home-route-outline"
                  style={{
                    lineColor: outline.white95,
                    lineWidth: 9,
                    lineCap: "round",
                    lineJoin: "round",
                  }}
                />
              </ShapeSource>
              {routeTrafficLines ? (
                <ShapeSource id="home-route-traffic" shape={routeTrafficLines}>
                  <LineLayer
                    id="home-route-traffic-line"
                    style={{
                      lineColor: ["get", "color"] as const,
                      lineWidth: 5,
                      lineCap: "round",
                      lineJoin: "round",
                    }}
                  />
                </ShapeSource>
              ) : (
                <ShapeSource id="home-route-base" shape={routeLine}>
                  <LineLayer
                    id="home-route-base-line"
                    style={{
                      lineColor: colors.primary,
                      lineWidth: 5,
                      lineCap: "round",
                      lineJoin: "round",
                    }}
                  />
                </ShapeSource>
              )}
            </>
          )}
        </MapView>
      ) : (
        <GoongMapFallback style={styles.map} />
      )}

      {/* Tooltip tên WC gần tâm map (hiện khi kéo map dừng gần một pin):
          bubble kawaii nổi phía trên pin, pointerEvents none để không chặn
          thao tác bản đồ. Kích thước đo qua onLayout để căn giữa theo trục
          dọc của pin. */}
      {tip && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              if (width !== tipSize.w || height !== tipSize.h)
                setTipSize({ w: width, h: height });
            }}
            style={[
              styles.tipBubble,
              {
                left: Math.min(
                  Math.max(tip.x - tipSize.w / 2, 8),
                  windowW - tipSize.w - 8,
                ),
                top: Math.max(insets.top + 8, tip.y - TIP_LIFT - tipSize.h),
                opacity: tipSize.w > 0 ? 1 : 0,
              },
            ]}
          >
            <Text numberOfLines={1} style={styles.tipText}>
              {tip.name}
            </Text>
            <Text numberOfLines={1} style={styles.tipDist}>
              {formatDistance(tip.dist)}{" "}
              {userLocation ? "từ vị trí của bạn" : "từ tâm bản đồ"}
            </Text>
          </View>
        </View>
      )}

      {!addrOpen && (
      <View
        onLayout={(e) => setTopbarH(e.nativeEvent.layout.height)}
        style={[
          styles.topbar,
          {
            // Sát safe-area như thanh search native iOS: insets.top đã chứa
            // vùng tai thỏ, chỉ cần ~4dp thở thay vì 12dp (cụm bị đẩy thấp).
            paddingTop: insets.top + spacing.xs,
            left: spacing.lg + insets.left,
            right: spacing.lg + insets.right,
          },
        ]}
      >
        <View style={styles.search}>
          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.searchMain}
            onPress={() => navigation.navigate("Search")}
            accessibilityLabel="Tìm kiếm nhà vệ sinh"
          >
            <SearchGlyph size={18} color={colors.primary} />
            <Text style={styles.searchText} numberOfLines={1} ellipsizeMode="tail">
              Tìm WC sạch gần bạn
            </Text>
          </TouchableOpacity>
          <View style={styles.searchDiv} />
          <TouchableOpacity
            style={styles.searchScan}
            onPress={() => addrRef.current?.snapToIndex(0)}
            activeOpacity={0.8}
            accessibilityLabel="Tìm WC theo địa chỉ"
          >
            <GpsGlyph size={18} color={colors.primary} />
          </TouchableOpacity>
        </View>
        {/* Hàng lọc: chips cuộn ngang + nút Lọc ghim cố định bên phải. */}
        <View style={styles.chipRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            keyboardShouldPersistTaps="handled"
            style={styles.chipScroll}
          >
            {area && (
              <Chip
                label={area.wardName ?? area.provinceName ?? "Khu vực đang xem"}
                on
                onPress={() => filterRef.current?.snapToIndex(0)}
              />
            )}
            {/* Quick-filter: chỉ 2 cái dùng nhiều nhất + History cho user
                cũ; sort chuyển vào FilterSheet để hàng chips đỡ phẳng. */}
            <Chip
              label="Miễn phí"
              on={!!filters.free_only}
              onPress={() =>
                setFilters({ free_only: filters.free_only ? undefined : true })
              }
            />
            <Chip
              label="Đang mở"
              on={!!filters.open_now}
              onPress={() =>
                setFilters({ open_now: filters.open_now ? undefined : true })
              }
            />
            <Chip
              label="Đã xem"
              on={false}
              onPress={() => navigation.navigate("History")}
            />
          </ScrollView>
          {/* Xóa lọc ghim cố định ngoài vùng cuộn để không bao giờ bị
              cuộn khuất hay đè bởi nút Lọc. */}
          {activeFilterCount > 0 && (
            <TouchableOpacity
              style={styles.clearChip}
              onPress={() => resetFilters(defaultRadius)}
              activeOpacity={0.8}
              accessibilityLabel="Xóa bộ lọc"
            >
              <XMark size={14} color={colors.danger} />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.filterBtn}
            onPress={() => filterRef.current?.snapToIndex(0)}
            accessibilityLabel={`Lọc${activeFilterCount > 0 ? `, ${activeFilterCount} đang bật` : ""}`}
          >
            <FunnelGlyph size={15} color={colors.surface} />
            {activeFilterCount > 0 && (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
        {/* Huỷ đường đi đang vẽ (gồm đường tự vẽ tới WC gần nhất):
            nằm dưới hàng bộ lọc, nền đỏ để dễ nhận ra. Chỉ hiện khi
            thật sự có đường được vẽ — trước đây chip mồ côi hiện cả khi
            chưa có lộ trình (GPS tắt). */}
        {selected && routeLine && (
          <TouchableOpacity
            onPress={cancelRoute}
            activeOpacity={0.85}
            hitSlop={8}
            style={styles.routeCancel}
            accessibilityRole="button"
            accessibilityLabel="Huỷ đường đi"
          >
            <XMark size={13} color={colors.surface} />
            <Text style={styles.routeCancelText}>Huỷ đường đi</Text>
          </TouchableOpacity>
        )}
      </View>
      )}

      {locationState !== "GRANTED" && locationState !== "LOADING" && !bannerGone && (
        <View
          style={[
            styles.locationBanner,
            {
              // Đo từ topbar (onLayout) để không lệch khi topbar đổi chiều cao.
              top:
                (topbarH > 0 ? topbarH : insets.top + 120 + (selected ? 52 : 0)) +
                spacing.lg,
              left: spacing.lg + insets.left,
              right: spacing.lg + insets.right,
            },
          ]}
        >
          <View style={styles.bannerEmoji}>
            <GpsGlyph size={22} color={colors.primaryDark} />
          </View>
          <Text style={styles.bannerText} numberOfLines={2}>
            {locationState === "DISABLED"
              ? "GPS đang tắt — bật GPS để xem vị trí của bạn."
              : locationState === "DENIED"
                ? "Chưa cấp quyền vị trí — bật để tìm WC gần bạn."
                : "Chưa có GPS — kéo bản đồ để khám phá."}
          </Text>
          <TouchableOpacity
            style={styles.bannerBtn}
            onPress={() =>
              locationState === "DENIED" ? Linking.openSettings() : openLocationSettings()
            }
            activeOpacity={0.8}
            accessibilityLabel="Bật GPS"
          >
            <Text style={styles.bannerBtnText}>Bật GPS</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setBannerGone(true)}
            hitSlop={12}
            style={styles.bannerX}
            accessibilityLabel="Ẩn thông báo GPS"
          >
            <XMark size={14} color={colors.body} />
          </TouchableOpacity>
        </View>
      )}

      {/* Chú thích màu giao thông tuyến đường (khớp màu khúc trên map).
          Chỉ hiện khi đang có tuyến được tô màu — đỡ rối màn Home. */}
      {trafficOn && routeLine && selected && (
        <View
          pointerEvents="none"
          style={[styles.legendWrap, { bottom: spacing.md + navClear }]}
        >
          <View style={styles.trafficLegend}>
            <View style={[styles.legendDot, { backgroundColor: colors.ok }]} />
            <Text style={styles.legendText}>Thoáng</Text>
            <View style={[styles.legendDot, { backgroundColor: colors.star }]} />
            <Text style={styles.legendText}>Đông xe</Text>
            <View style={[styles.legendDot, { backgroundColor: colors.closed }]} />
            <Text style={styles.legendText}>Ùn tắc</Text>
          </View>
        </View>
      )}

      {/* Rail điều khiển bản đồ: gom zoom + GPS thành 1 cụm duy nhất. */}
      <View
        style={[
          styles.rail,
          { right: spacing.lg + insets.right, bottom: 230 + navClear },
        ]}
      >
        {/* Nút tìm nhanh = công tắc "tự động tìm WC": teal khi bật;
            bấm khi đang bật -> tắt (dừng auto-focus, bỏ route auto);
            bấm khi đang tắt -> bật lại + tìm WC công cộng gần nhất. */}
        <TouchableOpacity
          style={[styles.railBtn, styles.railTop, autoFind && styles.railFindOn]}
          onPress={quickFind}
          activeOpacity={0.8}
          accessibilityRole="switch"
          accessibilityState={{ checked: autoFind }}
          accessibilityLabel={
            autoFind ? "Tắt tự động tìm WC" : "Bật tự động tìm WC"
          }
        >
          <ToiletGlyph
            size={18}
            color={autoFind ? colors.surface : colors.primaryDark}
            fill={autoFind ? colors.primary : colors.surface}
          />
        </TouchableOpacity>
        <View style={styles.railDiv} />
        <TouchableOpacity
          style={[styles.railBtn, trafficOn && styles.railTrafficOn]}
          onPress={() => setTrafficOn((v) => !v)}
          activeOpacity={0.8}
          accessibilityLabel={
            trafficOn ? "Tắt dữ liệu giao thông" : "Bật dữ liệu giao thông"
          }
        >
          <TrafficGlyph size={20} color={trafficOn ? colors.surface : colors.ink} />
        </TouchableOpacity>
        <View style={styles.railDiv} />
        <TouchableOpacity
          style={styles.railBtn}
          onPress={() => zoomBy(1)}
          activeOpacity={0.8}
          accessibilityLabel="Phóng to bản đồ"
        >
          <PlusGlyph size={16} color={colors.ink} />
        </TouchableOpacity>
        <View style={styles.railDiv} />
        <TouchableOpacity
          style={styles.railBtn}
          onPress={() => zoomBy(-1)}
          activeOpacity={0.8}
          accessibilityLabel="Thu nhỏ bản đồ"
        >
          <MinusGlyph size={16} color={colors.ink} />
        </TouchableOpacity>
        <View style={styles.railDiv} />
        <TouchableOpacity
          style={styles.railBtn}
          onPress={recenter}
          activeOpacity={0.8}
          accessibilityLabel="Về vị trí hiện tại"
        >
          <GpsGlyph size={18} color={colors.primaryDark} />
        </TouchableOpacity>
        <View style={styles.railDiv} />
        <TouchableOpacity
          style={[styles.railBtn, styles.railLast, compassOn && styles.railCompassOn]}
          onPress={toggleCompass}
          activeOpacity={0.8}
          accessibilityLabel={
            compassOn ? "Tắt la bàn" : "Xoay bản đồ theo hướng điện thoại"
          }
        >
          <CompassGlyph
            size={20}
            color={compassOn ? colors.surface : colors.ink}
            rotation={headingAnim}
          />
        </TouchableOpacity>
      </View>

      {/* Bong bóng logo: kéo thả tự do, chạm để mở danh sách WC gần bạn. */}
      <Animated.View
        {...bubbleResponder.panHandlers}
        style={[
          styles.listBubble,
          { left: spacing.lg + insets.left, bottom: 130 + navClear },
          { transform: bubblePan.getTranslateTransform() },
        ]}
        accessibilityRole="button"
        accessibilityLabel="Mở danh sách WC gần bạn"
        onAccessibilityTap={() => listRef.current?.snapToIndex(2)}
      >
        {/* Nhân vật động (Flova render từ logo): vẫy tay, nhún nhảy, lặp vô hạn. */}
        <ExpoImage
          source={BUBBLE_MASCOT_ANIM}
          style={styles.listBubbleLogo}
          contentFit="cover"
          autoplay
          transition={0}
        />
        <View style={styles.listBubbleCount}>
          <Text style={styles.listBubbleCountText}>{total}</Text>
        </View>
      </Animated.View>

      <BottomSheet
        ref={listRef}
        index={-1}
        snapPoints={listSnaps}
        enablePanDownToClose
        onChange={(idx) => setListOpen(idx >= 0)}
        handleHeight={17}
        handleStyle={styles.sheetHandleWrap}
        backgroundStyle={styles.sheetBg}
        handleIndicatorStyle={styles.sheetHandle}
      >
        {/* Tóm tắt đường đi tới marker đang chọn + nút Bắt đầu + nút xóa. */}
        {selected && (
          <Animated.View
            style={[
              styles.routeBar,
              {
                opacity: routePop,
                transform: [
                  {
                    translateY: routePop.interpolate({
                      inputRange: [0, 1],
                      outputRange: [10, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <View style={styles.routeRow}>
              {route.isLoading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : route.data && !route.data.fallback ? (
                <Text style={styles.routeText} numberOfLines={1}>
                  Đi bộ {formatWalking(route.data.durationSeconds / 60)} ·{" "}
                  {formatDistance(route.data.distanceMeters)} tới{" "}
                  {displayPlaceName(selected.name)}
                </Text>
              ) : route.data ? (
                <Text style={styles.routeText} numberOfLines={1}>
                  Đường đi tới {displayPlaceName(selected.name)} (ngoại tuyến)
                </Text>
              ) : (
                <Text style={styles.routeText} numberOfLines={1}>
                  {routeOrigin
                    ? `Không tính được đường đi tới ${displayPlaceName(selected.name)}`
                    : `Nhập điểm đi để xem đường đi tới ${displayPlaceName(selected.name)}`}
                </Text>
              )}
              <TouchableOpacity
                onPress={cancelRoute}
                style={styles.routeDismiss}
                accessibilityLabel="Xóa đường đi"
              >
                <XMark size={14} color={colors.primaryDark} />
              </TouchableOpacity>
            </View>
            {selectedEta != null && (
              <Text style={styles.routeTraffic} numberOfLines={1}>
                Lái xe {formatWalking(selectedEta.etaSeconds / 60)} theo giao thông hiện tại
              </Text>
            )}
            {/* GPS tắt: điểm đi nhập tay thay cho tâm bản đồ (đã bỏ). */}
            {!userLocation ? (
              <TouchableOpacity
                style={styles.startRow}
                onPress={() => startRef.current?.snapToIndex(0)}
                activeOpacity={0.8}
                accessibilityLabel={
                  routeStart
                    ? `Đổi điểm đi, đang đi từ ${routeStart.label}`
                    : "Nhập điểm đi"
                }
              >
                <GpsGlyph size={16} color={colors.primary} />
                <Text style={styles.startText} numberOfLines={1}>
                  {routeStart ? routeStart.label : "GPS đang tắt — nhập điểm đi"}
                </Text>
                <Text style={styles.startEdit}>{routeStart ? "Đổi" : "Nhập"}</Text>
              </TouchableOpacity>
            ) : null}
            <PillButton
              title="Bắt đầu đi thôi"
              onPress={openExternal}
              accessibilityLabel="Bắt đầu chỉ đường bằng Google Maps"
            />
          </Animated.View>
        )}
        {isError ? (
          <View style={styles.stateBox}>
            <View style={styles.stateTile}>
              <GearGlyph size={34} color={colors.body} />
            </View>
            <Text style={styles.stateTitle}>Ối, tải thất bại!</Text>
            <Text style={styles.stateDesc}>
              Kiểm tra mạng rồi thử lại nhé.{"\n"}Bạn vẫn xem được WC đã lưu.
            </Text>
            <PillButton title="Thử lại" onPress={() => refetch()} />
            <PillButton
              title="Nới rộng 5km"
              onPress={widenSearch}
              variant="secondary"
              size="sm"
            />
          </View>
        ) : (
          <BottomSheetFlatList
            data={sortedToilets}
            keyExtractor={(t) => t.id}
            showsVerticalScrollIndicator={false}
            removeClippedSubviews
            maxToRenderPerBatch={10}
            windowSize={7}
            initialNumToRender={10}
            onEndReached={() => {
              if (hasNextPage && !isFetchingNextPage) fetchNextPage();
            }}
            onEndReachedThreshold={0.4}
            ListFooterComponent={
              isFetchingNextPage ? (
                <ActivityIndicator color={colors.primary} style={styles.nextPage} />
              ) : null
            }
            contentContainerStyle={[
              styles.listPad,
              {
                // + navClear: sheet trượt tới đáy màn, nav overlay che đáy —
                // đệm để hàng cuối cuộn lên khỏi nav.
                paddingBottom: spacing.xl + navClear,
                paddingLeft: spacing.lg + insets.left,
                paddingRight: spacing.lg + insets.right,
              },
            ]}
            ListEmptyComponent={
              !isLoading ? (
                <View style={styles.stateBox}>
                  <View style={styles.stateTile}>
                    <Image source={APP_LOGO} style={styles.stateLogo} />
                  </View>
                  <Text style={styles.stateTitle}>Chưa thấy WC quanh đây</Text>
                  <Text style={styles.stateDesc}>
                    Kéo bản đồ đi xa hơn, hoặc nới rộng phạm vi tìm kiếm.
                  </Text>
                  <PillButton title="Nới rộng 5km" onPress={widenSearch} />
                  <TouchableOpacity
                    onPress={() => resetFilters(defaultRadius)}
                    hitSlop={8}
                  >
                    <Text style={styles.stateGhost}>Xóa hết bộ lọc</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <SkeletonRows />
              )
            }
            renderItem={renderPlaceRow}
          />
        )}
      </BottomSheet>

      <FilterSheet ref={filterRef} onClose={() => filterRef.current?.close()} />

      {/* Sheet địa chỉ: mount sau sheet list để nổi lên trên,
          nhưng vẫn trong Home nên BottomNav bên dưới còn thấy được. */}
      <AddressSearchSheet
        ref={addrRef}
        bias={center}
        onOpenChange={setAddrOpen}
        onClose={() => addrRef.current?.close()}
        onPick={pickAddress}
      />

      {/* Sheet điểm đi (GPS tắt): chọn địa chỉ làm origin lộ trình. */}
      <StartPointSheet
        ref={startRef}
        onDone={() => startRef.current?.close()}
        onOpenChange={setStartOpen}
        extraBottomPad={navClear}
      />
    </View>
  );
}

function Chip({
  label,
  on,
  onPress,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity onPress={onPress} style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </TouchableOpacity>
  );
}

// Skeleton rows lúc list đang tải lần đầu: user biết app đang làm việc,
// không tưởng trống/lỗi.
function SkeletonRows() {
  return (
    <View style={styles.skelBox} accessibilityLabel="Đang tải danh sách WC">
      {[0, 1, 2].map((i) => (
        <View key={i} style={styles.skelRow}>
          <View style={styles.skelTile} />
          <View style={styles.skelLines}>
            <View style={styles.skelLineWide} />
            <View style={styles.skelLineNarrow} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  loading: {
    flex: 1,
    backgroundColor: colors.canvas,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  loadingTile: {
    width: 104,
    height: 104,
    borderRadius: 36,
    backgroundColor: colors.surface,
    borderWidth: 3,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  loadingLogo: {
    width: 98,
    height: 98,
    borderRadius: 33,
  },
  loadingText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  loadingSub: {
    fontSize: type.body,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  map: { flex: 1 },
  // Bubble tên pin gần tâm map: card trắng viền aqua, shadow teal mềm,
  // 2 dòng (tên + khoảng cách) nên bo góc thường thay vì pill.
  tipBubble: {
    position: "absolute",
    maxWidth: 230,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  tipText: {
    includeFontPadding: false,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.ink,
    textAlign: "center",
  },
  tipDist: {
    includeFontPadding: false,
    marginTop: 1,
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.semiBold,
    fontWeight: "600",
    color: colors.muted,
    textAlign: "center",
  },
  focusWrap: { alignItems: "center", width: 200 },
  // Focus toy: thân deep teal + emoji trắng + viền sticker + bóng đổ,
  // cùng họ với ToiletMarker nhưng đảo màu để nổi bật nhất bản đồ.
  focusPin: {
    width: 60,
    height: 60,
    borderRadius: 22,
    backgroundColor: colors.primaryDark,
    borderWidth: 4,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    // shadowColor: colors.primaryDark,
    // shadowOpacity: 0.4,
    // shadowRadius: 14,
    // shadowOffset: { width: 0, height: 7 },
    elevation: 8,
  },
  ground: {
    marginTop: 2,
    width: 40,
    height: 8,
    borderRadius: 4,
    backgroundColor: scrim.deep20,
  },
  focusLabel: {
    marginTop: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.seaBlue,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    maxWidth: 200,
  },
  focusLabelText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: type.caption,
    lineHeight: 16,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.seaBlue,
  },
  topbar: {
    position: "absolute",
    top: 0,
    gap: spacing.md,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: 999,
    height: 52,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    gap: spacing.sm,
    minWidth: 0,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  searchMain: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 44,
  },
  searchDiv: { width: 1, height: 24, backgroundColor: colors.line },
  // Nút quét địa chỉ ghim trong search: khám phá được, khỏi mò FAB.
  searchScan: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua30,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  searchText: {
    fontFamily: fonts.medium,
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.muted,
    fontSize: 14,
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  // Hàng lọc: scroll co giãn + nút Lọc ghim phải luôn thấy được.
  chipRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minWidth: 0 },
  chipScroll: { flex: 1, minWidth: 0, flexShrink: 1 },
  chips: {
    flexDirection: "row",
    gap: spacing.sm,
    minWidth: 0,
    paddingRight: spacing.xs,
    alignItems: "center",
  },
  chip: {
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    justifyContent: "center",
    flexShrink: 0,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  chipOn: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  chipText: {
    fontFamily: fonts.semiBold,
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    color: colors.ink,
  },
  chipTextOn: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.surface,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  filterBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    minHeight: 44,
    justifyContent: "center",
    flexShrink: 0,
    borderWidth: 2,
    borderColor: outline.white65,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  // Badge đếm filter đang bật: user luôn thấy state lọc.
  filterBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  filterBadgeText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: type.caption,
    lineHeight: 14,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
  },
  // Nút xóa lọc icon-only: tròn 44pt ghim cạnh nút Lọc.
  clearChip: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.danger,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  locationBanner: {
    position: "absolute",
    left: spacing.lg,
    right: spacing.lg,
    backgroundColor: colors.amberBg,
    borderRadius: 20,
    padding: spacing.sm,
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.amberLine,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  bannerEmoji: { width: 24, alignItems: "center", justifyContent: "center" },
  bannerText: {
    includeFontPadding: false,
    flex: 1,
    minWidth: 0,
    color: colors.body,
    fontSize: type.caption,
    lineHeight: 16,
    fontFamily: fonts.regular,
  },
  bannerX: {
    width: 44,
    height: 44,
    marginVertical: -8,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  bannerBtn: {
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    justifyContent: "center",
    flexShrink: 0,
    borderWidth: 2,
    borderColor: outline.white65,
  },
  bannerBtnText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.surface,
    fontSize: type.body,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  // Rail điều khiển bản đồ: 1 cụm duy nhất (zoom + GPS), bo từng
  // nút con để không cắt bóng elevation trên Android.
  // Đặt trên sheet (thumb-zone 1/3 dưới) thay vì giữa màn hình.
  rail: {
    position: "absolute",
    right: spacing.lg,
    bottom: 230,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  railBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  railDiv: {
    height: 1,
    marginHorizontal: 8,
    backgroundColor: colors.line,
  },
  railLast: {
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
  // Nút tìm nhanh nằm đầu rail: bo góc trên; nền teal khi đang bật.
  railTop: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  railFindOn: {
    backgroundColor: colors.primary,
  },
  railTrafficOn: {
    backgroundColor: colors.primary,
  },
  railCompassOn: {
    backgroundColor: colors.primary,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
  // Bong bóng logo thay header "WC gần bạn": bấm để mở rộng danh sách.
  listBubble: {
    position: "absolute",
    bottom: 130,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.14,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  listBubbleLogo: { width: 42, height: 42, borderRadius: 21 },
  listBubbleCount: {
    position: "absolute",
    top: -5,
    right: -7,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  listBubbleCountText: {
    includeFontPadding: false,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "800",
    fontFamily: fonts.bold,
    color: colors.surface,
  },
  sheetBg: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  // Vùng handle mặc định padding 10 -> nén lại để đỡ trắng đầu sheet.
  sheetHandleWrap: {
    paddingTop: 6,
    paddingBottom: 6,
  },
  sheetHandle: {
    backgroundColor: colors.aqua,
    width: 48,
    height: 5,
  },
  routeBar: {
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua25,
    borderRadius: 16,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  routeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  routeText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    flex: 1,
    fontSize: type.body,
    lineHeight: 20,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    color: colors.primaryDark,
  },
  // Dòng ETA xe hơi theo giao thông tuyến đường khi đã chọn WC.
  routeTraffic: {
    includeFontPadding: false,
    fontSize: type.caption,
    lineHeight: 16,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  legendWrap: {
    position: "absolute",
    bottom: spacing.md,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  trafficLegend: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: {
    includeFontPadding: false,
    fontSize: 11,
    lineHeight: 14,
    fontFamily: fonts.semiBold,
    color: colors.body,
  },
  // Chip huỷ đường đi: nằm trong topbar ngay dưới hàng bộ lọc; nền đỏ +
  // chữ trắng để nổi bật như một hành động cảnh báo.
  routeCancel: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    height: 40,
    paddingHorizontal: spacing.md,
    borderRadius: 999,
    backgroundColor: colors.danger,
    borderWidth: 1,
    borderColor: outline.white65,
    shadowColor: colors.danger,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  routeCancelText: {
    includeFontPadding: false,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.surface,
  },
  // Ghi chú nguồn điểm đi khi GPS tắt — tách dòng để tiêu đề không bị cắt.
  startRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: outline.aqua25,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  startPin: { fontSize: 14, lineHeight: 20 },
  startText: {
    flex: 1,
    minWidth: 0,
    fontSize: type.caption,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.ink,
  },
  startEdit: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.primary,
  },
  // Vùng bấm 44pt: ôm vào padding của routeBar nên không phình layout.
  routeDismiss: {
    minWidth: 44,
    minHeight: 44,
    marginVertical: -8,
    marginRight: -8,
    alignItems: "center",
    justifyContent: "center",
  },
  listPad: {
    paddingBottom: spacing.xl,
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  // Trạng thái trong sheet: illustration tile + CTA (empty/error).
  stateBox: {
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.md,
  },
  // Skeleton loading cho list lần đầu.
  skelBox: { gap: spacing.md },
  skelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.lg,
  },
  skelTile: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.line,
    flexShrink: 0,
  },
  skelLines: { flex: 1, gap: spacing.sm },
  skelLineWide: {
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.line,
    width: "60%",
  },
  skelLineNarrow: {
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.line,
    width: "40%",
  },
  stateTile: {
    width: 96,
    height: 96,
    borderRadius: 34,
    backgroundColor: colors.accentSoft,
    borderWidth: 3,
    borderColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.15,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  stateLogo: {
    width: 90,
    height: 90,
    borderRadius: 31,
  },
  stateEmoji: { fontSize: 44 },
  stateTitle: {
    fontSize: type.title,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  stateDesc: {
    fontSize: type.body,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
  stateGhost: {
    color: colors.primaryDark,
    fontSize: type.body,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    paddingVertical: 12,
    minHeight: 44,
    textAlignVertical: "center",
  },
  nextPage: { paddingVertical: spacing.md },
});
