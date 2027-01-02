import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Easing,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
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
import BottomSheet, {
  BottomSheetFlatList,
  BottomSheetScrollView,
} from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { AddressSearchSheet, type AddressPick } from "../components/AddressSearchSheet";
import { AiSearchSheet } from "../components/AiSearchSheet";
import { AiSparkIcon } from "../components/AiSparkIcon";
import { StartPointSheet } from "../components/StartPointSheet";
import { ArtButton } from "../components/ArtButton";
import { StartDirectionsCta } from "../components/StartDirectionsCta";
import { RouteSummary } from "../components/RouteSummary";
import { FilterSheet } from "../components/FilterSheet";
import { closeTopSheetOnBack, useSheetBack } from "../hooks/useSheetBack";
import { PlaceRow } from "../components/PlaceRow";
import { GoongMapFallback } from "../components/GoongMapFallback";
import { MapLoadOverlay } from "../components/MapLoadOverlay";
import { HomeMapLayers, HomeUserDot } from "../components/home/HomeMapLayers";
import { MascotBubble } from "../components/home/MascotBubble";
import { BackButton, CloseGlyph, GpsGlyph, XMark } from "../components/icons";
import { ArtIcon } from "../components/ArtIcon";
import { ArtTile } from "../components/ArtTile";
import { ToiletArt } from "../components/markerArt";
import { HOME_HERO } from "../assets/heroArtSource";
import { SEARCH_EMPTY_ART } from "../assets/slideArtSource";
import { distanceMeters } from "../utils/distance";
import {
  clearNativeCameraStop,
  clearNativeCameraStopOnRegionChange,
  DEFAULT_LATITUDE_DELTA,
  easeMapCamera,
  fitMapCamera,
  HOME_ZOOM,
  lineFeature,
  MAP_AREA_ZOOM,
  MAP_FOCUS_ZOOM,
  MAP_RECENTER_ZOOM,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
  regionFromFeature,
} from "../utils/goongMap";
import { useGoongMapStyle } from "../hooks/useGoongMapStyle";
import { useLocation } from "../hooks/useLocation";
import { useNearbyToilets } from "../hooks/useNearbyToilets";
import { useRoute } from "../hooks/useRoute";
import { useEtaEstimates } from "../hooks/useEtaEstimates";
import { useReducedMotion } from "../hooks/useReducedMotion";
import type { RootStackParamList } from "../navigation/types";
import { downloadOfflineArea } from "../services/offlineSync";
import { useConnectivity } from "../stores/connectivity";
import { logSearch } from "../stores/history";
import { useOffline } from "../stores/offline";
import { useSettings } from "../stores/settings";
import { useMapStore } from "../stores/mapStore";
import { askPermission } from "../stores/permissionDialog";
import { useToast } from "../stores/toast";
import { openLocationSettings } from "../utils/permissions";
import { colors, fonts, motion, outline, radius, scrim, shadow, spacing, type } from "../theme";
import {
  displayPlaceName,
  distanceBubble,
  formatDistance,
  formatWalking,
  openLabel,
  timeAgo,
} from "../utils/format";
import type { NearbyToilet } from "../types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

const toiletKey = (toilet: NearbyToilet) => toilet.id;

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

// ~zoom 15.5 MapLibre (tương đương ~zoom 15 trên bản đồ web, khung nhìn dọc).
const DELTA = DEFAULT_LATITUDE_DELTA;
const MIN_ZOOM = MIN_MAP_ZOOM;
const MAX_ZOOM = MAX_MAP_ZOOM;
// Kéo map dưới ngưỡng này thì giữ nguyên query center -> không fetch.
// Tránh fetch liên tục khi dịch chuyển nhẹ; chỉ fetch khi kéo xa hẳn.
const MIN_FETCH_DISTANCE_M = 500;
const TIP_LIFT = 36;
// Tooltip chỉ chạy khi zoom đủ gần (latitudeDelta nhỏ, ~zoom >= 14).
// Zoom ra xa quá (nhìn cả vùng/thành phố) thì tắt để khỏi rối bản đồ.
const TIP_MAX_LATITUDE_DELTA = 0.03;
// 6 nút tròn 46 + 5 khe 10 (gear + 5 nút sổ ra): kẹp railTop để không tràn.
const RAIL_HEIGHT = 6 * 46 + 5 * 10;
// Chiếm chỗ dọc của từng banner (gồm cả khe với phần tử dưới). Chrome trên đầu,
// banner và rail đều đọc hai số này nên không thể lệch nhau nữa.
const OFFLINE_BANNER_SPACE = 64; // 4 + 44 + 4 + 12
const LOCATION_BANNER_SPACE = 68; // 8 + 44 + 8 hộp + 8 dự phòng
const MAX_SEARCH_RADIUS = 5000;

function formatRadiusKm(meters: number): string {
  const km = meters / 1000;
  return `${Number.isInteger(km) ? km : km.toFixed(1)}km`;
}
// Pin focus (điểm được chọn từ địa chỉ/kết quả không có trong list nearby). PointAnnotation trên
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
          <ToiletArt size={38} />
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

export function NearbyMapScreen() {
  const insets = useSafeAreaInsets();
  const safeBottom = Math.max(insets.bottom, 8);
  const navigation = useNavigation<Nav>();
  const focusedScreen = useIsFocused();
  const { state: locationState, requestAccess: requestLocationAccess } =
    useLocation(focusedScreen);
  // Chế độ chỉ xem WC đã lưu (screen-scoped): không đổi cờ connectivity
  // toàn cục, chỉ đổi nguồn dữ liệu của query nearby trên màn này.
  const [savedOnly, setSavedOnly] = useState(false);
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
    offline,
    offlineCachedAt,
    offlineTotalSaved,
  } = useNearbyToilets(undefined, undefined, { forceOffline: savedOnly });
  const online = useConnectivity((s) => s.online);
  const downloading = useOffline((s) => s.downloading);
  const downloadProgress = useOffline((s) => s.downloadProgress);
  const savedCount = useOffline((s) => Object.keys(s.toilets).length);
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
  const aiRef = useRef<BottomSheet>(null);
  const startRef = useRef<BottomSheet>(null);
  // Sheet tìm WC theo địa chỉ đang mở: ẩn topbar để không hiện 2 thanh
  // tìm kiếm cùng lúc. Sheet AI Search chiếm cùng vị trí nên cũng ẩn.
  const [addrOpen, setAddrOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  // Cao dock nổi chứa CTA "Bắt đầu chỉ đường": đo để đẩy bong bóng Flushy
  // lên trên, không đè nhau khi đã chọn WC mà danh sách chưa mở.
  const [routeDockH, setRouteDockH] = useState(0);
  // Hardware Back đóng sheet trên cùng trước, sau đó mới rời màn bản đồ.
  useSheetBack(listOpen, () => listRef.current?.close());
  useSheetBack(addrOpen, () => addrRef.current?.close());
  useSheetBack(aiOpen, () => aiRef.current?.close());
  useSheetBack(startOpen, () => startRef.current?.close());
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (closeTopSheetOnBack()) return true;
        navigation.goBack();
        return true;
      });
      return () => sub.remove();
    }, [navigation]),
  );
  const mapRef = useRef<MapViewRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  // MLRN chỉ đọc defaultSettings một lần lúc Camera mount; chốt object một
  // lần (khi đã có center) để memo của Camera không vỡ vì object literal mới
  // mỗi render.
  const cameraDefaultSettingsRef = useRef<{
    centerCoordinate: number[];
    zoomLevel: number;
  } | null>(null);
  if (!cameraDefaultSettingsRef.current && center) {
    cameraDefaultSettingsRef.current = {
      centerCoordinate: [center.longitude, center.latitude],
      zoomLevel: HOME_ZOOM,
    };
  }
  const cameraDefaultSettings = cameraDefaultSettingsRef.current;
  // La bàn: xoay bản đồ theo hướng điện thoại.
  // headingAnim chạy bằng native driver (góc kim đã unwrap, không giật
  // khi heading vượt 0/360); camHeading là heading camera đang áp.
  const [compassOn, setCompassOn] = useState(false);
  const headingAnim = useRef(new Animated.Value(0)).current;
  const needleDeg = useRef(0);
  const camHeading = useRef(0);
  const headingTick = useRef(0);
  // Đáy cụm search + filter (2 hàng đo riêng rồi cộng): banner và rail neo vào
  // đây để cụm nút không nhảy xuống khi bấm "tự động tìm".
  const rowH = useRef({ search: 0, filter: 0 });
  const [chromeH, setChromeH] = useState(0);
  const measureChrome = (key: "search" | "filter", h: number) => {
    if (rowH.current[key] === h) return;
    rowH.current[key] = h;
    setChromeH(rowH.current.search + rowH.current.filter);
  };
  // Chỉ mount marker sau khi style bản đồ load xong (onDidFinishLoadingMap)
  // để annotation bitmap không mount trong lúc native map còn khởi tạo.
  const [markersReady, setMarkersReady] = useState(false);
  // Style bản đồ lỗi (mất mạng, Goong từ chối key...): hiện overlay + Thử
  // lại (remount MapView qua mapEpoch) thay vì màn trắng không ai biết.
  const [mapFailed, setMapFailed] = useState(false);
  const [mapEpoch, setMapEpoch] = useState(0);
  const {
    enabled: mapConfigured,
    style: goongMapStyle,
    failed: goongStyleFailed,
    retry: retryGoongStyle,
  } = useGoongMapStyle();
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
  const { width: windowW, height: windowH } = useWindowDimensions();
  const [rootH, setRootH] = useState(windowH);
  const openList = useCallback(() => {
    setListOpen(true);
    listRef.current?.snapToIndex(0);
  }, []);
  // Banner GPS có thể đóng: user kéo map khám phá thì không bị che.
  const [bannerGone, setBannerGone] = useState(false);
  // Mới vào map mà định vị đang tắt: hỏi bật đúng 1 lần mỗi lượt vào.
  const askedEnableRef = useRef(false);
  useEffect(() => {
    if (locationState !== "DISABLED" || askedEnableRef.current) return;
    askedEnableRef.current = true;
    void askPermission({
      kind: "gps",
      kicker: "ĐỊNH VỊ",
      title: "Bật định vị để tìm WC gần bạn?",
      body: "Định vị đang tắt nên Flushy chưa thể chỉ WC gần nhất và đường đi.",
      reasons: ["Hiện vị trí của bạn trên bản đồ", "Gợi ý WC gần nhất & chỉ đường"],
      confirmLabel: "Mở cài đặt",
      cancelLabel: "Để sau",
    }).then((go) => {
      if (go) openLocationSettings();
    });
  }, [locationState]);
  // Tắt định vị giữa chừng: banner phải hiện lại dù user từng đóng tay.
  // Bật lại định vị sau khi user đã kéo map đi xa: bay camera về vị trí GPS
  // thật, bỏ chọn + bỏ route cũ (đang trỏ về chỗ xa), và CHỜ nearby quanh
  // GPS tải xong mới auto chọn lại WC gần nhất để vẽ đường. Lượt chọn này
  // đi tiếp đúng nhánh auto-focus (focus + fit tuyến) như lúc mở app để
  // pin đang chọn + đường đi hiện rõ, không chìm trong cụm pin ở zoom 14.
  const prevLocState = useRef(locationState);
  // Mốc thời gian GPS vừa được bật lại: auto-focus chỉ chạy lại khi nearby
  // có data mới hơn mốc này VÀ data thuộc vùng quanh GPS (hoặc list cũ đã
  // có WC cách GPS <= 1km). Không có chốt 5s mở khoá non: API chậm/lỗi mà
  // thả gate sớm sẽ chọn nhầm từ list cũ quanh chỗ user kéo tới.
  const gpsRecoveredAt = useRef<number | null>(null);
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
  // Sheet danh sách co theo nội dung (tối đa 85% màn hình) như các sheet khác.
  const listMaxContentSize = useMemo(
    () => Math.round((windowH - insets.top) * 0.85),
    [windowH, insets.top],
  );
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

  // Empty-state CTA: nới rộng theo bán kính hiện tại (x2, tối đa 5km) thay
  // vì luôn nhảy thẳng 5km; ẩn khi offline hoặc đã kịch trần.
  const currentRadius = filters.radius || defaultRadius || 2000;
  const nextWidenRadius = Math.min(currentRadius * 2, MAX_SEARCH_RADIUS);
  const canWidenSearch = online && nextWidenRadius > currentRadius;
  const widenRadiusLabel = formatRadiusKm(nextWidenRadius);
  const widenSearch = useCallback(() => {
    if (!online) return;
    const current = useMapStore.getState().filters.radius || defaultRadius || 2000;
    const next = Math.min(current * 2, MAX_SEARCH_RADIUS);
    if (next <= current) return;
    setFilters({ radius: next });
  }, [online, defaultRadius, setFilters]);

  const downloadCurrentArea = useCallback(async () => {
    if (useOffline.getState().downloading) return;
    if (!useConnectivity.getState().online) {
      useToast.getState().show("Cần kết nối mạng để lưu khu vực");
      return;
    }
    const target = useMapStore.getState().center;
    if (!target) {
      useToast.getState().show("Chưa xác định được khu vực để lưu");
      return;
    }
    const radius = filters.radius || defaultRadius || 2000;
    try {
      const res = await downloadOfflineArea(target, radius);
      useToast
        .getState()
        .show(`Đã lưu ${res.count} WC quanh khu vực để xem khi mất mạng`);
    } catch (error) {
      useToast
        .getState()
        .show(
          error instanceof Error
            ? `Chưa lưu được khu vực: ${error.message}`
            : "Chưa lưu được khu vực. Thử lại sau.",
        );
    }
  }, [filters.radius, defaultRadius]);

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
  // ETA lái xe ước tính (12 WC gần nhất + WC đang chọn): xếp hạng lại
  // danh sách theo thời gian di chuyển ước tính, không chỉ khoảng cách.
  // Server lỗi / thiếu GOONG_API_KEY -> etaMap rỗng, danh sách giữ nguyên
  // thứ tự khoảng cách.
  // Ưu tiên origin đã chốt của WC đang chọn; chưa chọn thì dùng fix phiên
  // GPS (không phải userLocation live) để không gọi lại ETA liên tục.
  const etaOrigin = routeOrigin ?? gpsOrigin ?? routeStart ?? center;
  const etaMap = useEtaEstimates(etaOrigin, toilets, selectedId);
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
  const routeLine = useMemo(
    () =>
      route.data && route.data.coords.length >= 2 ? lineFeature(route.data.coords) : null,
    [route.data],
  );
  const routeSummaryData = route.data
    ? {
        durationSeconds: route.data.durationSeconds,
        distanceMeters: route.data.distanceMeters,
        fallback: route.data.fallback,
      }
    : null;

  const visiblePins = useMemo(() => toilets.slice(0, 500), [toilets]);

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
        const pt = await mapRef.current?.getPointInView([best.longitude, best.latitude]);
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
  // Là state chứ không phải ref vì nút cần hiện vòng quay khi đang chờ.
  const [quickFindPending, setQuickFindPending] = useState(false);
  // Cài đặt bản đồ: gom 5 nút điều khiển vào một nút gear sổ ra cho gọn map.
  const [railOpen, setRailOpen] = useState(false);
  const railItems = useRef(
    Array.from({ length: 5 }, () => new Animated.Value(0)),
  ).current;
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
    focusOn({
      latitude: nearest.latitude,
      longitude: nearest.longitude,
      id: nearest.id,
      name: nearest.name ?? null,
      keepCenter: true,
    });
    if (__DEV__) {
      console.log(
        `[home] auto-focus: nearest=${nearest.id} type=${nearest.toilet_type ?? "null"}`,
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
      setQuickFindPending(false);
      const st = useMapStore.getState();
      if (st.selected && st.selected.id === autoFocusedId.current) {
        autoRouteCancelled.current = true;
        autoFocusedId.current = null;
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
    if (toilets.length > 0 && freshAroundGps(toilets, st.userLocation, dataCenter)) {
      runQuickFind(origin);
      return;
    }
    // Chưa có data quanh GPS: kéo query về vị trí thật rồi chọn khi tải
    // xong — không chọn theo list cũ quanh chỗ user vừa kéo map tới.
    setQuickFindPending(true);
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
  // Nút "Cài đặt bản đồ": sổ ra 5 nút điều khiển, bấm lần nữa để thu lại.
  const toggleRail = () => {
    const next = !railOpen;
    setRailOpen(next);
    // Dừng stagger/parallel đang chạy trước: bấm nhanh 2 lần mà không stop thì
    // hai chuỗi cùng ghi một Animated.Value, rail có thể tự thu/mở lưng chừng.
    railItems.forEach((v) => v.stopAnimation());
    if (reducedMotion) {
      railItems.forEach((v) => v.setValue(next ? 1 : 0));
      return;
    }
    if (next) {
      Animated.stagger(
        30,
        railItems.map((v) =>
          Animated.timing(v, {
            toValue: 1,
            duration: 170,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ),
      ).start();
    } else {
      Animated.parallel(
        [...railItems].reverse().map((v) =>
          Animated.timing(v, {
            toValue: 0,
            duration: 110,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
        ),
      ).start();
    }
  };
  const railItemStyle = (v: Animated.Value) => ({
    opacity: v,
    transform: [
      {
        translateY: v.interpolate({
          inputRange: [0, 1],
          outputRange: [-10, 0],
        }),
      },
      {
        scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] }),
      },
    ],
  });
  // Khi rail thu lại, "đang bật" chỉ hiện bằng chấm teal (màu) nên màn đọc
  // không thấy được: đưa cả trạng thái vào nhãn của nút gear.
  const railActiveLabel = [
    autoFind ? "tự động tìm đang bật" : null,
    compassOn ? "la bàn đang bật" : null,
  ]
    .filter(Boolean)
    .join(", ");
  // Chờ data nearby quanh GPS tải xong sau khi bấm nút tìm nhanh.
  useEffect(() => {
    if (!quickFindPending) return;
    if (!autoFind) {
      setQuickFindPending(false);
      return;
    }
    const st = useMapStore.getState();
    const origin = st.userLocation ?? st.center;
    if (!origin || toilets.length === 0) return;
    if (!freshAroundGps(toilets, st.userLocation, dataCenter)) return;
    setQuickFindPending(false);
    const target = pickAutoWc(toilets, origin);
    if (!target) return;
    // Gate auto-focus vừa chọn/focus đúng điểm này trong cùng lượt data:
    // khỏi select + bay camera lần 2.
    if (st.selected?.id === target.id && st.focus?.id === target.id) return;
    runQuickFind(origin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toilets, dataCenter, locationState, autoFind, quickFindPending]);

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
  // Focus một WC/điểm cụ thể: center camera lên điểm đó.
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
    select(null);
    clearFocus();
  };

  // Nút Bắt đầu: mở màn Chỉ đường trong app cho WC đang chọn.
  const startDirections = () => {
    if (!selected) return;
    if (!useConnectivity.getState().online) {
      useToast.getState().show("Cần kết nối mạng để mở chỉ đường");
      return;
    }
    navigation.navigate("Directions", { id: selected.id });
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

  // Chọn địa chỉ -> focus đúng điểm đó trên bản đồ.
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
    logSearch("address", {
      query: pick.name ?? "vị trí đã chọn",
      place: pick,
    });
  };

  // Chạm marker = chọn WC để xem tóm tắt tuyến + CTA chỉ đường (giống
  // chọn trong list), không nhảy thẳng vào màn chi tiết.
  const handleMarkerPress = useCallback(
    (t: NearbyToilet) => {
      tipSeq.current += 1;
      setTip(null);
      select(t);
    },
    [select],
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

  const zoomToCluster = useCallback(
    (longitude: number, latitude: number, zoom: number) => {
      tipSeq.current += 1;
      setTip(null);
      easeMapCamera(cameraRef.current, {
        centerCoordinate: [longitude, latitude],
        zoomLevel: Math.min(MAX_ZOOM, zoom),
        animationDuration: 350,
      });
    },
    [],
  );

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
        <View
          style={[
            styles.loadingBack,
            { top: insets.top + spacing.xs, left: spacing.lg + insets.left },
          ]}
        >
          <BackButton onPress={() => navigation.goBack()} />
        </View>
        <ArtTile source={HOME_HERO.source} size={96} radius={32} />
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Đang tìm vị trí của bạn...</Text>
        <Text style={styles.loadingSub}>Đang tải bản đồ...</Text>
      </View>
    );
  }

  const anySheetOpen =
    listOpen || filterOpen || addrOpen || aiOpen || startOpen;
  const showOfflineBanner = !online && !anySheetOpen;
  const showLocationBanner =
    locationState !== "GRANTED" &&
    locationState !== "LOADING" &&
    !bannerGone &&
    !anySheetOpen;
  const bannerSpace =
    (showOfflineBanner ? OFFLINE_BANNER_SPACE : 0) +
    (showLocationBanner ? LOCATION_BANNER_SPACE : 0);
  // Đáy cụm search + filter — phần chrome ổn định, chỉ phụ thuộc 2 hàng được
  // đo nên chọn WC hay vẽ route không làm banner/rail nhảy.
  const chromeBottom =
    chromeH > 0 ? insets.top + spacing.xs + spacing.md + chromeH : insets.top + 120;
  const bannerBottom = chromeBottom + bannerSpace;
  // Rail bám theo cụm tìm kiếm/bộ lọc trên đầu thay vì trôi giữa màn hình:
  // né 2 banner khi chúng hiện, kẹp lại để không chui xuống sheet.
  const railTop = Math.min(
    bannerBottom + spacing.md,
    Math.max(spacing.lg, rootH - safeBottom - RAIL_HEIGHT - spacing.lg),
  );
  // Chọn WC (auto-focus / tự động tìm) mà sheet danh sách còn đóng thì dock
  // nổi cuối màn hình luôn lộ CTA "Bắt đầu chỉ đường". Ẩn khi sheet khác mở
  // để không chồng lên bottom sheet; khi list mở thì routeBar trong sheet lo.
  const showRouteDock = !!selected && !anySheetOpen;
  const mascotLift = showRouteDock
    ? Math.max(0, routeDockH + spacing.md + spacing.sm - 130)
    : 0;
  // Header sheet danh sách + thanh tóm tắt đường đi: nằm trong
  // ListHeaderComponent/BottomSheetScrollView để sheet co theo nội dung đo
  // được (dynamic sizing chỉ tính phần bên trong scrollable).
  const listSheetHead = (
    <View style={styles.header}>
      <View style={styles.head}>
        <View style={styles.headBadge}>
          <ArtIcon name="toilet" size={28} />
        </View>
        <View style={styles.headCopy}>
          <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
            WC quanh đây
          </Text>
          <Text style={styles.subtitle}>
            {isLoading
              ? "Đang tải danh sách WC quanh bạn…"
              : total > 0
                ? `${total} WC quanh khu vực đang xem`
                : "WC quanh khu vực bạn đang xem"}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => listRef.current?.close()}
          style={styles.closeBtn}
          hitSlop={8}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Đóng danh sách WC"
        >
          <CloseGlyph size={20} color={colors.body} />
        </TouchableOpacity>
      </View>

      {/* Tóm tắt đường đi tới marker đang chọn + nút Bắt đầu + nút xóa. */}
      {selected ? (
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
          <RouteSummary
            name={selected.name}
            online={online}
            loading={route.isLoading}
            route={routeSummaryData}
            hasOrigin={!!routeOrigin}
            etaSeconds={selectedEta?.etaSeconds ?? null}
            onCancel={cancelRoute}
          />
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
          <StartDirectionsCta
            onPress={startDirections}
            disabled={!online}
            active={focusedScreen && listOpen}
          />
        </Animated.View>
      ) : null}

      {offline ? (
        <View style={styles.offlineListNote}>
          <ArtIcon name="clock" size={16} />
          <Text style={styles.offlineListNoteText}>
            {savedOnly
              ? "Đang chỉ xem WC đã lưu trên máy"
              : `${online ? "Máy chủ chưa phản hồi" : "Đang ngoại tuyến"} · hiển thị dữ liệu đã lưu`}
            {offlineCachedAt
              ? ` · cập nhật ${timeAgo(new Date(offlineCachedAt).toISOString())}`
              : ""}
          </Text>
          {savedOnly ? (
            <TouchableOpacity
              onPress={() => setSavedOnly(false)}
              activeOpacity={0.8}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Thoát chế độ chỉ xem WC đã lưu"
            >
              <Text style={styles.offlineListNoteAction}>Thoát</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={styles.root} onLayout={(e) => setRootH(e.nativeEvent.layout.height)}>
      {mapConfigured ? (
        goongMapStyle ? (
          <MapView
            key={`home-map-${mapEpoch}`}
            ref={mapRef}
            style={styles.map}
            mapStyle={goongMapStyle}
            regionDidChangeDebounceTime={0}
            onDidFinishLoadingMap={() => {
              setMarkersReady(true);
              setMapFailed(false);
            }}
            onDidFailLoadingMap={() => setMapFailed(true)}
            zoomEnabled
            scrollEnabled
            pitchEnabled
            rotateEnabled
            attributionEnabled
            logoEnabled={false}
            compassEnabled={false}
            onRegionDidChange={(f) => {
              clearNativeCameraStopOnRegionChange(
                cameraRef.current,
                !!f.properties?.isUserInteraction,
              );
              const r = regionFromFeature(f);
              lastRegionRef.current = { latitudeDelta: r.latitudeDelta };
              showNearestTip(r);
              const next = { latitude: r.latitude, longitude: r.longitude };
              // Lấy center mới nhất từ store (tránh closure cũ): dịch nhẹ thì
              // bỏ qua để không fetch, kéo xa hơn ngưỡng mới fetch.
              const prev = useMapStore.getState().center;
              if (prev && distanceMeters(prev, next) < MIN_FETCH_DISTANCE_M) return;
              setCenter(next);
            }}
            onRegionWillChange={(f) => {
              if (!f.properties?.isUserInteraction) return;
              // User bắt đầu kéo/pinch: xoá stop native còn sót từ lần setCamera
              // trước để re-render giữa gesture không kéo camera về chỗ cũ.
              clearNativeCameraStop(cameraRef.current);
              // Chỉ ẩn tooltip khi user kéo bản đồ; animation camera tự động
              // không làm mất tooltip.
              if (!tip) return;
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
              defaultSettings={cameraDefaultSettings!}
              minZoomLevel={MIN_MAP_ZOOM}
              maxZoomLevel={MAX_MAP_ZOOM}
            />
            {markersReady && (
              <HomeMapLayers
                toilets={visiblePins}
                selectedId={selected?.id}
                focusedId={focusMatch?.id}
                tippedId={tip?.id}
                onSelect={handleMarkerPress}
                onCluster={zoomToCluster}
              />
            )}
            {markersReady && userLocation && (
              <HomeUserDot
                latitude={userLocation.latitude}
                longitude={userLocation.longitude}
              />
            )}
            {/* Pin focus riêng khi WC được focus không có trong list nearby:
              icon to + xanh biển, nổi trên cùng. */}
            {markersReady && focus && !focusMatch && (
              <FocusPinMarker
                // focusSeq + focusTapEpoch vào key: đổi điểm focus hoặc chạm
                // lại -> remount annotation để bitmap và trạng thái active mới.
                key={`focus-${focusSeq}-${focusTapEpoch}`}
                annotationId={`focus-${focusSeq}-${focusTapEpoch}`}
                latitude={focus.latitude}
                longitude={focus.longitude}
                name={focus.name}
                // Có id (điểm trùng DB) -> vào thẳng chi tiết;
                // không thì chạm để tắt focus (fallback MapView onPress).
                onPress={() => {
                  setFocusTapEpoch((n) => n + 1);
                  if (focus.id) navigation.navigate("Detail", { id: focus.id });
                  else clearFocus();
                }}
              />
            )}
            {/* Đường đi GPS -> marker đang chọn: viền trắng + lõi primary.
              Guard selected vì route.data cũ vẫn còn cache sau khi bỏ chọn. */}
            {selected && routeLine && (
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
          </MapView>
        ) : (
          <View style={[styles.map, styles.mapPlaceholder]} />
        )
      ) : (
        <GoongMapFallback style={styles.map} />
      )}
      {(mapFailed || goongStyleFailed) && mapConfigured ? (
        <MapLoadOverlay
          offline={!online}
          onRetry={() => {
            setMarkersReady(false);
            setMapFailed(false);
            setMapEpoch((e) => e + 1);
            retryGoongStyle();
          }}
        />
      ) : null}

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

      {!anySheetOpen && (
        <View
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
          <View
            style={styles.searchRow}
            onLayout={(e) => measureChrome("search", e.nativeEvent.layout.height)}
          >
            <BackButton onPress={() => navigation.goBack()} />
            <View style={styles.search}>
              <TouchableOpacity
                activeOpacity={0.85}
                style={styles.searchMain}
                onPress={() => navigation.navigate("Search")}
                accessibilityLabel="Tìm kiếm nhà vệ sinh"
              >
                <ArtIcon name="search" size={24} />
                <Text style={styles.searchText} numberOfLines={1} ellipsizeMode="tail">
                  Tìm WC sạch gần bạn
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.searchScan}
                onPress={() => aiRef.current?.snapToIndex(0)}
                activeOpacity={0.8}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                accessibilityLabel="Tìm WC bằng AI"
                accessibilityHint="Mở sheet tìm kiếm bằng Gemini Nano trên thiết bị"
              >
                <AiSparkIcon size={40} />
              </TouchableOpacity>
            </View>
          </View>
          {/* Hàng lọc gọn: một capsule trắng duy nhất gồm nhóm chip lọc nhanh,
            nhóm lối tắt (ngăn bằng vạch dọc) cuộn ngang + nút Lọc ghim phải. */}
          <View
            style={styles.chipRow}
            onLayout={(e) => measureChrome("filter", e.nativeEvent.layout.height)}
          >
            <View style={styles.chipScrollWrap}>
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
                {/* Quick-filter: chỉ 2 cái dùng nhiều nhất; sort chuyển vào
                  FilterSheet để hàng lọc gọn và dễ quét mắt. */}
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
                <View style={styles.chipDivider} />
                <Chip
                  label={
                    downloading
                      ? `Đang lưu ${downloadProgress?.loaded ?? 0}${
                          downloadProgress?.total ? `/${downloadProgress.total}` : ""
                        }`
                      : "Lưu khu vực"
                  }
                  on={false}
                  nav
                  onPress={downloadCurrentArea}
                />
                <Chip
                  label="Đã xem"
                  on={false}
                  nav
                  onPress={() => navigation.navigate("History")}
                />
                <Chip
                  label="Góc tiện ích"
                  icon="store"
                  on={false}
                  nav
                  onPress={() => navigation.navigate("AffiliateDiscover")}
                />
              </ScrollView>
              {/* Mờ mép phải để chip bị cắt không loé nửa vời sát vạch ngăn. */}
              <View pointerEvents="none" style={styles.chipFade}>
                <Svg width="100%" height="100%" viewBox="0 0 22 44">
                  <Defs>
                    <LinearGradient id="mapChipFade" x1="0" y1="0" x2="1" y2="0">
                      <Stop offset="0" stopColor={colors.surface} stopOpacity="0" />
                      <Stop offset="1" stopColor={colors.surface} stopOpacity="1" />
                    </LinearGradient>
                  </Defs>
                  <Rect x="0" y="0" width="22" height="44" fill="url(#mapChipFade)" />
                </Svg>
              </View>
            </View>
            <View style={styles.filterDivider} />
            {/* Xóa lọc ghim cố định ngoài vùng cuộn để không bị cuộn khuất. */}
            {activeFilterCount > 0 && (
              <TouchableOpacity
                style={styles.clearChip}
                onPress={() => resetFilters(defaultRadius)}
                activeOpacity={0.8}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Xóa bộ lọc"
              >
                <XMark size={13} color={colors.errorText} />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.filterBtn}
              onPress={() => filterRef.current?.snapToIndex(0)}
              activeOpacity={0.85}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={`Lọc${activeFilterCount > 0 ? `, ${activeFilterCount} đang bật` : ""}`}
            >
              <ArtIcon name="filter" size={20} />
              {activeFilterCount > 0 && (
                <View style={styles.filterBadge}>
                  <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}

      {showOfflineBanner && (
        <View
          style={[
            styles.offlineBanner,
            {
              top: chromeBottom + spacing.sm,
              left: spacing.lg + insets.left,
              right: spacing.lg + insets.right,
            },
          ]}
        >
          <ArtIcon name="clock" size={18} />
          <Text style={styles.offlineBannerText} numberOfLines={2}>
            {offline && offlineTotalSaved > 0
              ? `Ngoại tuyến · ${offlineTotalSaved} WC đã lưu trong khu vực${
                  offlineCachedAt
                    ? ` · ${timeAgo(new Date(offlineCachedAt).toISOString())}`
                    : ""
                }`
              : savedCount > 0
                ? `Ngoại tuyến · đã lưu ${savedCount} WC trên máy`
                : "Ngoại tuyến · chưa có WC nào được lưu trên máy"}
          </Text>
          <TouchableOpacity
            onPress={() => navigation.navigate("Settings")}
            style={styles.offlineBannerAction}
            accessibilityRole="button"
            accessibilityLabel="Quản lý dữ liệu ngoại tuyến"
          >
            <Text style={styles.offlineBannerActionText}>Quản lý</Text>
          </TouchableOpacity>
        </View>
      )}

      {showLocationBanner && (
        <View
          style={[
            styles.locationBanner,
            {
              // Neo theo đáy cụm search+filter (không đổi khi chọn WC) nên
              // banner không giật xuống lúc bấm "tự động tìm".
              top:
                chromeBottom +
                (showOfflineBanner ? spacing.sm + OFFLINE_BANNER_SPACE : spacing.lg),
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
          <ArtButton
            art={locationState === "DENIED" ? "homeBannerLoc" : "homeBannerGps"}
            onPress={() => {
              if (locationState === "DENIED") requestLocationAccess();
              else openLocationSettings();
            }}
            accessibilityLabel={
              locationState === "DENIED" ? "Bật quyền vị trí" : "Bật GPS"
            }
          />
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

      {/* Rail điều khiển bản đồ: nút "Cài đặt" gear neo dưới hàng bộ lọc,
          bấm để sổ ra 5 nút điều khiển (tự động tìm, zoom, định vị, la bàn)
          cho gọn map. Chấm teal báo đang có điều khiển bật khi đã thu lại. */}
      {!anySheetOpen && (
        <View style={[styles.rail, { right: spacing.lg + insets.right, top: railTop }]}>
          <TouchableOpacity
            style={styles.railBtn}
            onPress={toggleRail}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityState={{ expanded: railOpen }}
            accessibilityLabel={
              railOpen
                ? "Đóng cài đặt bản đồ"
                : railActiveLabel
                  ? `Mở cài đặt bản đồ · ${railActiveLabel}`
                  : "Mở cài đặt bản đồ"
            }
          >
            <ArtIcon name={railOpen ? "close" : "gear"} size={26} />
            {!railOpen && (autoFind || compassOn) ? (
              <View style={styles.railDot} pointerEvents="none" />
            ) : null}
          </TouchableOpacity>
          <Animated.View
            pointerEvents={railOpen ? "auto" : "none"}
            accessibilityElementsHidden={!railOpen}
            importantForAccessibility={railOpen ? "auto" : "no-hide-descendants"}
            style={railItemStyle(railItems[0])}
          >
            {/* Nút tìm nhanh = công tắc "tự động tìm WC": teal khi bật;
              bấm khi đang bật -> tắt (dừng auto-focus, bỏ route auto);
              bấm khi đang tắt -> bật lại + tìm WC công cộng gần nhất. */}
            <TouchableOpacity
              style={[styles.railBtn, autoFind && styles.railFindOn]}
              onPress={quickFind}
              activeOpacity={0.8}
              accessibilityRole="switch"
              accessibilityState={{ checked: autoFind, busy: quickFindPending }}
              accessibilityLabel={autoFind ? "Tắt tự động tìm WC" : "Bật tự động tìm WC"}
            >
              {/* Nền teal khi bật làm art toilet (nền sáng) chìm xuống ~1.6:1 —
                chip trắng giữ nền cố định (không đổi backgroundColor động vì
                Android làm mất bo góc thành hình vuông khi bật lại). */}
              <View style={styles.railIconChip}>
                <ArtIcon
                  name="toilet"
                  size={26}
                  style={quickFindPending ? styles.railIconBusy : undefined}
                />
              </View>
              {quickFindPending && (
                <View style={styles.railBusyWrap} pointerEvents="none">
                  <ActivityIndicator size="small" color={colors.primaryDark} />
                </View>
              )}
            </TouchableOpacity>
          </Animated.View>
          <Animated.View
            pointerEvents={railOpen ? "auto" : "none"}
            accessibilityElementsHidden={!railOpen}
            importantForAccessibility={railOpen ? "auto" : "no-hide-descendants"}
            style={railItemStyle(railItems[1])}
          >
            <TouchableOpacity
              style={styles.railBtn}
              onPress={() => zoomBy(1)}
              activeOpacity={0.8}
              accessibilityLabel="Phóng to bản đồ"
            >
              <ArtIcon name="plus" size={24} />
            </TouchableOpacity>
          </Animated.View>
          <Animated.View
            pointerEvents={railOpen ? "auto" : "none"}
            accessibilityElementsHidden={!railOpen}
            importantForAccessibility={railOpen ? "auto" : "no-hide-descendants"}
            style={railItemStyle(railItems[2])}
          >
            <TouchableOpacity
              style={styles.railBtn}
              onPress={() => zoomBy(-1)}
              activeOpacity={0.8}
              accessibilityLabel="Thu nhỏ bản đồ"
            >
              <ArtIcon name="minus" size={26} />
            </TouchableOpacity>
          </Animated.View>
          <Animated.View
            pointerEvents={railOpen ? "auto" : "none"}
            accessibilityElementsHidden={!railOpen}
            importantForAccessibility={railOpen ? "auto" : "no-hide-descendants"}
            style={railItemStyle(railItems[3])}
          >
            <TouchableOpacity
              style={styles.railBtn}
              onPress={recenter}
              activeOpacity={0.8}
              accessibilityLabel="Về vị trí hiện tại"
            >
              <ArtIcon name="locate" size={26} />
            </TouchableOpacity>
          </Animated.View>
          <Animated.View
            pointerEvents={railOpen ? "auto" : "none"}
            accessibilityElementsHidden={!railOpen}
            importantForAccessibility={railOpen ? "auto" : "no-hide-descendants"}
            style={railItemStyle(railItems[4])}
          >
            <TouchableOpacity
              style={[styles.railBtn, compassOn && styles.railCompassOn]}
              onPress={toggleCompass}
              activeOpacity={0.8}
              accessibilityLabel={
                compassOn ? "Tắt la bàn" : "Xoay bản đồ theo hướng điện thoại"
              }
            >
              {/* Nền teal khi bật -> chip trắng cố định để la bàn 3D không chìm
                màu và giữ bo tròn ổn định trên Android. */}
              <Animated.View
                style={[
                  styles.compassSpin,
                  {
                    transform: [
                      {
                        rotate: headingAnim.interpolate({
                          inputRange: [-10800, 10800],
                          outputRange: ["-10800deg", "10800deg"],
                        }),
                      },
                    ],
                  },
                ]}
              >
                <ArtIcon name="compass" size={compassOn ? 26 : 30} />
              </Animated.View>
            </TouchableOpacity>
          </Animated.View>
        </View>
      )}

      {!anySheetOpen ? (
        <MascotBubble
          width={windowW}
          height={rootH}
          insetLeft={insets.left}
          insetTop={insets.top}
          navClear={safeBottom}
          total={total}
          active={focusedScreen}
          onOpen={openList}
          bottomOffset={mascotLift}
        />
      ) : null}

      {/* Dock nổi cuối màn hình: đã chọn WC mà chưa mở danh sách (auto-focus
          hoặc bấm tự động tìm) thì CTA "Bắt đầu chỉ đường" và tóm tắt tuyến
          luôn hiện ngay dưới mắt, không cần mở sheet. */}
      {showRouteDock && selected && (
        <Animated.View
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h !== routeDockH) setRouteDockH(h);
          }}
          style={[
            styles.routeDock,
            {
              left: spacing.lg + insets.left,
              right: spacing.lg + insets.right,
              bottom: safeBottom + spacing.md,
              opacity: routePop,
              transform: [
                {
                  translateY: routePop.interpolate({
                    inputRange: [0, 1],
                    outputRange: [12, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <RouteSummary
            name={selected.name}
            online={online}
            loading={route.isLoading}
            route={routeSummaryData}
            hasOrigin={!!routeOrigin}
            etaSeconds={selectedEta?.etaSeconds ?? null}
            onCancel={cancelRoute}
            showBadge
          />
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
          <StartDirectionsCta
            onPress={startDirections}
            disabled={!online}
            active={focusedScreen}
          />
        </Animated.View>
      )}

      <BottomSheet
        ref={listRef}
        index={-1}
        enableDynamicSizing
        maxDynamicContentSize={listMaxContentSize}
        topInset={insets.top}
        enablePanDownToClose
        onAnimate={(_from, to) => {
          if (to >= 0) setListOpen(true);
        }}
        onChange={(idx) => setListOpen(idx >= 0)}
        backgroundStyle={styles.sheetBg}
        handleIndicatorStyle={styles.sheetHandle}
      >
        {isError ? (
          <BottomSheetScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.listPad,
              {
                paddingBottom: spacing.xl + safeBottom,
                paddingLeft: spacing.lg + insets.left,
                paddingRight: spacing.lg + insets.right,
              },
            ]}
          >
            {listSheetHead}
            <View style={styles.stateBox}>
              <View style={styles.stateTile}>
                <ArtIcon name={online && !savedOnly ? "refresh" : "clock"} size={44} />
              </View>
              <Text style={styles.stateTitle}>
                {online && !savedOnly
                  ? "Không tải được danh sách"
                  : "Chưa có WC đã lưu quanh đây"}
              </Text>
              <Text style={styles.stateDesc}>
                {savedOnly
                  ? "Chưa lưu WC nào quanh khu vực này. Kết nối mạng để tải danh sách hoặc lưu khu vực khi có mạng."
                  : online
                    ? `Kiểm tra kết nối mạng rồi thử lại.${
                        savedCount > 0 ? "\nCác WC đã lưu trên máy vẫn xem được." : ""
                      }`
                    : "Bạn đang ngoại tuyến và khu vực này chưa được lưu trên máy. Kết nối mạng để tải thêm hoặc lưu khu vực khi có mạng."}
              </Text>
              {online && !savedOnly ? (
                <TouchableOpacity
                  onPress={() => refetch()}
                  activeOpacity={0.85}
                  style={styles.primaryBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Thử lại"
                >
                  <Text style={styles.primaryBtnText}>Thử lại</Text>
                </TouchableOpacity>
              ) : savedOnly ? (
                <TouchableOpacity
                  onPress={() => setSavedOnly(false)}
                  activeOpacity={0.85}
                  style={styles.primaryBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Thử lại"
                >
                  <Text style={styles.primaryBtnText}>Thử lại</Text>
                </TouchableOpacity>
              ) : null}
              {online && !savedOnly && savedCount > 0 ? (
                <TouchableOpacity
                  onPress={() => setSavedOnly(true)}
                  activeOpacity={0.8}
                  style={styles.ghostBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Xem WC đã lưu"
                >
                  <Text style={styles.ghostBtnText}>Xem WC đã lưu</Text>
                </TouchableOpacity>
              ) : null}
              {!online || savedOnly ? (
                <TouchableOpacity
                  onPress={() => navigation.navigate("Settings")}
                  activeOpacity={0.8}
                  style={styles.ghostBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Quản lý dữ liệu ngoại tuyến"
                >
                  <Text style={styles.ghostBtnText}>Quản lý dữ liệu ngoại tuyến</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </BottomSheetScrollView>
        ) : (
          <BottomSheetFlatList
            data={sortedToilets}
            keyExtractor={toiletKey}
            showsVerticalScrollIndicator={false}
            maxToRenderPerBatch={10}
            windowSize={7}
            initialNumToRender={10}
            onEndReached={() => {
              if (listOpen && hasNextPage && !isFetchingNextPage) fetchNextPage();
            }}
            onEndReachedThreshold={0.4}
            ListHeaderComponent={listSheetHead}
            ListFooterComponent={
              isFetchingNextPage ? (
                <ActivityIndicator color={colors.primary} style={styles.nextPage} />
              ) : null
            }
            contentContainerStyle={[
              styles.listPad,
              {
                paddingBottom: spacing.xl + safeBottom,
                paddingLeft: spacing.lg + insets.left,
                paddingRight: spacing.lg + insets.right,
              },
            ]}
            ListEmptyComponent={
              !isLoading ? (
                <View style={styles.stateBox}>
                  <ArtTile source={SEARCH_EMPTY_ART.source} size={90} radius={30} />
                  <Text style={styles.stateTitle}>Chưa thấy WC quanh đây</Text>
                  <Text style={styles.stateDesc}>
                    {offline
                      ? "Không có WC đã lưu phù hợp trong khu vực này. Nới rộng phạm vi hoặc kết nối mạng để tải thêm."
                      : "Kéo bản đồ đi xa hơn, hoặc nới rộng phạm vi tìm kiếm."}
                  </Text>
                  {canWidenSearch ? (
                    nextWidenRadius >= MAX_SEARCH_RADIUS ? (
                      <TouchableOpacity
                        onPress={widenSearch}
                        activeOpacity={0.85}
                        style={styles.primaryBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Nới rộng 5km"
                      >
                        <Text style={styles.primaryBtnText}>Nới rộng 5km</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        onPress={widenSearch}
                        activeOpacity={0.85}
                        style={styles.primaryBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`Nới rộng ${widenRadiusLabel}`}
                      >
                        <Text style={styles.primaryBtnText}>
                          Nới rộng {widenRadiusLabel}
                        </Text>
                      </TouchableOpacity>
                    )
                  ) : null}
                  {activeFilterCount > 0 ? (
                    <TouchableOpacity
                      onPress={() => resetFilters(defaultRadius)}
                      activeOpacity={0.8}
                      style={styles.ghostBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Xóa hết bộ lọc"
                    >
                      <Text style={styles.ghostBtnText}>Xóa hết bộ lọc</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : (
                <SkeletonRows />
              )
            }
            renderItem={renderPlaceRow}
          />
        )}
      </BottomSheet>

      <FilterSheet
        ref={filterRef}
        onOpenChange={setFilterOpen}
        onClose={() => filterRef.current?.close()}
      />

      {/* Sheet địa chỉ: mount sau sheet list để nổi lên trên. */}
      <AddressSearchSheet
        ref={addrRef}
        bias={center}
        onOpenChange={setAddrOpen}
        onClose={() => addrRef.current?.close()}
        onPick={pickAddress}
        onOpenAi={() => {
          addrRef.current?.close();
          aiRef.current?.snapToIndex(0);
        }}
      />

      {/* Sheet AI Search: vào từ nút search ở cụm topbar (thay chỗ sheet địa
          chỉ); mount cuối để phủ lên sheet địa chỉ khi user chọn "Tìm theo địa chỉ". */}
      <AiSearchSheet
        ref={aiRef}
        onOpenChange={setAiOpen}
        onClose={() => aiRef.current?.close()}
        onOpenAddress={() => {
          aiRef.current?.close();
          addrRef.current?.snapToIndex(0);
        }}
      />

      {/* Sheet điểm đi (GPS tắt): chọn địa chỉ làm origin lộ trình. */}
      <StartPointSheet
        ref={startRef}
        onDone={() => startRef.current?.close()}
        onOpenChange={setStartOpen}
      />
    </View>
  );
}

function Chip({
  label,
  on,
  nav = false,
  icon = "clock",
  onPress,
}: {
  label: string;
  on: boolean;
  nav?: boolean;
  icon?: "clock" | "store";
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
      style={[styles.chip, on && styles.chipOn, nav && styles.chipNav]}
      accessibilityRole={nav ? "button" : "checkbox"}
      accessibilityState={nav ? undefined : { checked: on }}
    >
      {nav && <ArtIcon name={icon} size={16} />}
      <Text
        style={[styles.chipText, on && styles.chipTextOn, nav && styles.chipNavText]}
      >
        {label}
      </Text>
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
  loadingBack: {
    position: "absolute",
    zIndex: 2,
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
  mapPlaceholder: { backgroundColor: colors.mapBg },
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
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  search: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: 999,
    height: 52,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    gap: spacing.sm,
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
  // Nút AI Search trong search: quả cầu gradient + sparkle, nổi khối teal.
  searchScan: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryDeep,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    shadowColor: "#0E8F9E",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  searchText: {
    fontFamily: fonts.medium,
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.muted,
    fontSize: type.body,
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  // Hàng lọc: một capsule trắng duy nhất chứa nhóm chip cuộn ngang +
  // nút Lọc ghim bên phải, thay cho các pill rời có bóng riêng.
  chipRow: {
    flexDirection: "row",
    alignItems: "center",
    height: 46,
    minWidth: 0,
    backgroundColor: colors.surface,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    paddingLeft: 4,
    paddingRight: 4,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.1,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  chipScrollWrap: {
    flex: 1,
    minWidth: 0,
    height: "100%",
    justifyContent: "center",
  },
  chipScroll: { flexGrow: 0, flexShrink: 1, minWidth: 0 },
  chipFade: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 0,
    width: 22,
  },
  chips: {
    flexDirection: "row",
    gap: 4,
    minWidth: 0,
    alignItems: "center",
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: colors.canvas,
    flexShrink: 0,
  },
  chipOn: { backgroundColor: colors.primaryDark },
  chipNav: { backgroundColor: "transparent", paddingHorizontal: 10 },
  chipDivider: {
    width: 1,
    height: 18,
    borderRadius: 1,
    backgroundColor: colors.line,
    marginHorizontal: 2,
    flexShrink: 0,
  },
  chipNavText: { color: colors.primaryDark },
  chipText: {
    fontFamily: fonts.semiBold,
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 13,
    lineHeight: 18,
    color: colors.body,
  },
  // Giữ cùng font cho hai trạng thái để bề rộng chip không đổi khi bật/tắt.
  chipTextOn: { color: colors.surface },
  filterDivider: {
    width: 1,
    height: 20,
    borderRadius: 1,
    backgroundColor: colors.line,
    marginLeft: 2,
    marginRight: 5,
    flexShrink: 0,
  },
  filterBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    backgroundColor: colors.primaryDark,
  },
  // Badge đếm filter đang bật: gắn absolute để nút Lọc không đổi kích thước.
  filterBadge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  filterBadgeText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.primaryDark,
  },
  // Nút xóa lọc gọn trong capsule; hitSlop nâng vùng chạm lên 44pt.
  clearChip: {
    backgroundColor: colors.roseBg,
    borderRadius: 16,
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    marginRight: 4,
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
  offlineBanner: {
    position: "absolute",
    backgroundColor: colors.skySoft,
    borderRadius: 16,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    // Nút "Quản lý" cao 44 nên hộp banner phải có đệm dọc, tránh pill chạm mép.
    paddingVertical: spacing.xs,
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  offlineBannerText: {
    includeFontPadding: false,
    flex: 1,
    minWidth: 0,
    color: colors.ink,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.medium,
  },
  offlineBannerAction: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  offlineBannerActionText: {
    includeFontPadding: false,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
  offlineListNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.amberBg,
    borderWidth: 1,
    borderColor: colors.amberLine,
    borderRadius: 14,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  offlineListNoteText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.medium,
    color: colors.amber,
  },
  offlineListNoteAction: {
    includeFontPadding: false,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
  // Rail điều khiển bản đồ: các nút tròn tách rời (zoom + GPS).
  // Đặt trên sheet (thumb-zone 1/3 dưới) thay vì giữa màn hình.
  rail: {
    position: "absolute",
    right: spacing.lg,
    alignItems: "center",
    gap: 10,
  },
  railBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  // Nút tìm nhanh: nền teal khi đang bật.
  railFindOn: {
    backgroundColor: colors.primary,
  },
  // Chấm báo còn điều khiển đang bật (auto-find / la bàn) khi rail đã thu lại.
  railDot: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.primary,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  // Chip trắng cố định (không bật/tắt backgroundColor): trên Android đổi
  // nền động có thể làm mất bo góc, lộ cạnh vuông ở lần bấm thứ hai.
  railIconChip: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  // Icon mờ khi đang chờ data, vòng quay teal đè lên chip trắng.
  railIconBusy: { opacity: 0.25 },
  railBusyWrap: {
    position: "absolute",
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  compassSpin: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  railCompassOn: {
    backgroundColor: colors.primary,
  },
  sheetBg: {
    backgroundColor: colors.surface,
    borderTopWidth: 3,
    borderTopColor: colors.aqua,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
  },
  sheetHandle: {
    backgroundColor: colors.aqua,
    width: 48,
    height: 5,
  },
  // Header sheet: cùng format với AiSearchSheet / AddressSearchSheet.
  header: { gap: spacing.md, paddingBottom: spacing.sm },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minWidth: 0,
  },
  headBadge: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua25,
    flexShrink: 0,
  },
  headCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  subtitle: {
    includeFontPadding: false,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    flexShrink: 0,
  },
  routeBar: {
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua25,
    borderRadius: radius.input,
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
    color: colors.primaryDeep,
  },
  // Dòng ETA lái xe ước tính khi đã chọn WC.
  routeEta: {
    includeFontPadding: false,
    fontSize: type.caption,
    lineHeight: 16,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    color: colors.primary,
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
  // Dock nổi cuối màn hình khi đã chọn WC nhưng chưa mở danh sách.
  routeDock: {
    position: "absolute",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: outline.aqua25,
    borderRadius: 22,
    padding: spacing.md,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.2,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  routeDockHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  routeDockBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua25,
  },
  routeDockInfo: { flex: 1, minWidth: 0, gap: 1 },
  routeDockTitle: {
    includeFontPadding: false,
    fontSize: type.body,
    lineHeight: 20,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    color: colors.ink,
  },
  routeDockMeta: {
    includeFontPadding: false,
    flexShrink: 1,
    fontSize: type.caption,
    lineHeight: 16,
    fontFamily: fonts.medium,
    color: colors.body,
  },
  routeDockLoading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  listPad: {
    paddingBottom: spacing.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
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
  primaryBtn: {
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    backgroundColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
    ...shadow.pop,
  },
  primaryBtnText: {
    includeFontPadding: false,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.bold,
    color: colors.surface,
  },
  ghostBtn: {
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    alignSelf: "stretch",
  },
  ghostBtnText: {
    includeFontPadding: false,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
  nextPage: { paddingVertical: spacing.md },
});
