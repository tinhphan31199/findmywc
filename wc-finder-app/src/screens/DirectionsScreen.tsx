import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Camera,
  LineLayer,
  MapView,
  PointAnnotation,
  ShapeSource,
  type CameraRef,
  type PointAnnotationRef,
} from "@maplibre/maplibre-react-native";
import mobileAds, { BannerAd, BannerAdSize, TestIds } from "react-native-google-mobile-ads";
import type BottomSheet from "@gorhom/bottom-sheet";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import type { RootStackParamList } from "../navigation/types";
import { useRoute } from "../hooks/useRoute";
import { useEtaEstimate } from "../hooks/useEtaEstimate";
import type { RouteMode } from "../services/directions";
import { toiletApi } from "../services/toilets";
import { useMapStore } from "../stores/mapStore";
import { colors, fonts, outline, scrim, spacing } from "../theme";
import { ArtButton } from "../components/ArtButton";
import { BackButton } from "../components/icons";
import { ArtIcon } from "../components/ArtIcon";
import { ArtTile } from "../components/ArtTile";
import { ONBOARD_ART_1 } from "../assets/slideArtSource";
import { ToiletArt } from "../components/markerArt";
import { UserDot } from "../components/home/HomePins";
import { GoongMapFallback } from "../components/GoongMapFallback";
import { MapLoadOverlay } from "../components/MapLoadOverlay";
import { StartPointSheet } from "../components/StartPointSheet";
import {
  clearNativeCameraStop,
  clearNativeCameraStopOnRegionChange,
  fitMapCamera,
  GOONG_MAP_STYLE_URL,
  HOME_ZOOM,
  lineFeature,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
} from "../utils/goongMap";
import {
  displayPlaceName,
  formatDistance,
  formatWalking,
  openLabel,
} from "../utils/format";
import { noti } from "../utils/noti";

type Props = NativeStackScreenProps<RootStackParamList, "Directions">;

// Unit quảng cáo banner thật lấy từ EXPO_PUBLIC_ADMOB_BANNER_UNIT; chỉ dev
// mới fallback TEST id của Google. Release thiếu unit thì ẩn banner (và
// build production đã bị app.config.js chặn sớm nếu thiếu env).
const AD_BANNER_UNIT =
  (process.env.EXPO_PUBLIC_ADMOB_BANNER_UNIT ?? "").trim() ||
  (__DEV__ ? TestIds.BANNER : "");

// Phương tiện: mỗi mode có profile OSRM riêng (đi bộ / xe đạp / ô tô).
const MODES: {
  key: RouteMode;
  label: string;
  emoji: string;
}[] = [
  { key: "foot", label: "Đi bộ", emoji: "🚶" },
  { key: "bike", label: "Xe đạp", emoji: "🚲" },
  { key: "car", label: "Ô tô", emoji: "🚗" },
];

let adsInitialization: Promise<unknown> | null = null;

export function DirectionsScreen({ navigation, route }: Props) {
  const [adsReady, setAdsReady] = useState(false);
  useEffect(() => {
    if (!AD_BANNER_UNIT) return;
    let mounted = true;
    adsInitialization ??= mobileAds().initialize().catch(() => {
      adsInitialization = null;
      return null;
    });
    void adsInitialization.then((result) => {
      if (mounted && result) setAdsReady(true);
    });
    return () => { mounted = false; };
  }, []);
  const insets = useSafeAreaInsets();
  const { id } = route.params;
  const detail = useQuery({
    queryKey: ["toilet", id],
    queryFn: () => toiletApi.detail(id),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
  });

  const lat = detail.data?.location.latitude;
  const lng = detail.data?.location.longitude;
  const hasCoords = lat != null && lng != null;
  const cameraRef = useRef<CameraRef>(null);
  const destPinRef = useRef<PointAnnotationRef>(null);
  // Marker chờ bản đồ load xong mới mount (giống Home): mount sớm lúc style
  // còn tải làm snapshot annotation chụp thiếu lớp (chấm GPS chỉ còn lõi).
  const [mapReady, setMapReady] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);
  const [mapEpoch, setMapEpoch] = useState(0);
  // MLRN chỉ đọc defaultSettings một lần lúc Camera mount; giữ tham chiếu ổn
  // định để memo của Camera không vỡ khi màn re-render (xem HomeScreen).
  const cameraDefaultSettings = useMemo(
    () =>
      lat != null && lng != null
        ? { centerCoordinate: [lng, lat], zoomLevel: HOME_ZOOM }
        : undefined,
    [lat, lng],
  );
  const startRef = useRef<BottomSheet>(null);
  const [startOpen, setStartOpen] = useState(false);

  // Back cứng khi sheet điểm đi đang mở: đóng sheet thay vì pop màn
  // (màn này được push lên stack, không có handler thoát app của MainTabs).
  useEffect(() => {
    if (!startOpen) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      startRef.current?.close();
      return true;
    });
    return () => sub.remove();
  }, [startOpen]);

  // Đường đi tới WC này (OSRM theo phương tiện đang chọn, fallback đường thẳng).
  // Điểm đi: GPS nếu có; GPS tắt thì điểm đi nhập tay (không còn tự lấy
  // tâm bản đồ như trước).
  const [mode, setMode] = useState<RouteMode>("foot");
  const userLocation = useMapStore((s) => s.userLocation);
  const routeStart = useMapStore((s) => s.routeStart);
  // Điểm đi chốt 1 lần khi mở màn (fix GPS lúc mở): đang di chuyển không
  // tính lại tuyến liên tục. Mở lúc chưa có fix thì nhận fix đầu tiên.
  const [gpsOriginAtOpen, setGpsOriginAtOpen] = useState(userLocation);
  useEffect(() => {
    if (!gpsOriginAtOpen && userLocation) setGpsOriginAtOpen(userLocation);
  }, [gpsOriginAtOpen, userLocation]);
  const origin = gpsOriginAtOpen ?? routeStart;
  const dest = lat != null && lng != null ? { latitude: lat, longitude: lng } : null;
  const trip = useRoute(origin, dest, mode);
  // Ô tô dùng thêm ETA lái xe ước tính (Goong Distance Matrix qua server);
  // Đi bộ/Xe đạp lấy thời gian từ tuyến OSRM. Goong không có dữ liệu giao
  // thông thời gian thực nên đây chỉ là ước tính theo điều kiện thường.
  const carEta = useEtaEstimate(origin, mode === "car" ? dest : null);
  // Đáy pill trạng thái (đo bằng onLayout) để modeBar luôn nằm dưới pill,
  // kể cả khi tripLine xuống 2 dòng.
  const [pillBottom, setPillBottom] = useState(0);
  const currentMode = MODES.find((m) => m.key === mode) ?? MODES[0];
  const routeLine = useMemo(
    () =>
      trip.data && trip.data.coords.length >= 2
        ? lineFeature(trip.data.coords)
        : null,
    [trip.data],
  );

  useEffect(() => {
    const coords = trip.data?.coords;
    if (!coords || coords.length < 2) return;
    fitMapCamera(cameraRef.current, coords, [60, 60, 60, 60], 500);
  }, [trip.data]);

  // Dòng trạng thái lộ trình: dùng chung cho pill nổi trên map + summary.
  // Có nhánh lỗi riêng (trước đây lỗi là treo "Đang tính..." mãi).
  // Dưới 50m là làm tròn hiển thị thành "0.0 km" — coi như đã tới nơi và
  // báo "Đã đến" thay vì con số 0 vô nghĩa (fallback không tính, nó là 0 giả;
  // điểm đi nhập tay cũng không tính vì không phải vị trí người dùng thật).
  const arrived =
    !!userLocation && !!trip.data && !trip.data.fallback && trip.data.distanceMeters < 50;
  const tripLine = !origin
    ? "Nhập điểm đi để xem lộ trình"
    : trip.isError
      ? "Không tính được lộ trình"
      : trip.isLoading || !trip.data
        ? "Đang tính lộ trình..."
        : trip.data.fallback
          ? "Ngoại tuyến · đường chim bay (ước tính)"
          : arrived
            ? "📍 Đã đến điểm hẹn"
            : mode === "car" && carEta?.etaSeconds != null
              ? `🚗 ${formatWalking(carEta.etaSeconds / 60)} · ${formatDistance(
                  carEta.distanceMeters ?? trip.data.distanceMeters,
                )} (ước tính)`
              : `${currentMode.emoji} ${formatWalking(trip.data.durationSeconds / 60)} · ${formatDistance(trip.data.distanceMeters)}`;
  const showTripRetry = trip.isError || (trip.data?.fallback ?? false);
  const overlayTop = pillBottom > 0 ? pillBottom + spacing.sm : 64;
  const placeName = displayPlaceName(detail.data?.name);
  const showAddress =
    !!detail.data?.address &&
    detail.data.address.trim().toLowerCase() !== placeName.trim().toLowerCase();

  const openExternalMaps = async () => {
    if (lat == null || lng == null) return;
    const gMode =
      mode === "car" ? "driving" : mode === "bike" ? "bicycling" : "walking";
    const googleWeb = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=${gMode}`;
    try {
      if (Platform.OS === "ios") {
        const googleApp = `comgooglemaps://?daddr=${lat},${lng}&directionsmode=${gMode}`;
        if (await Linking.canOpenURL(googleApp)) {
          await Linking.openURL(googleApp);
          return;
        }
        const appleFlag = mode === "car" ? "d" : "w";
        await Linking.openURL(
          `http://maps.apple.com/?daddr=${lat},${lng}&dirflg=${appleFlag}`,
        );
        return;
      }
      await Linking.openURL(googleWeb);
    } catch {
      noti("Không mở được bản đồ", "Không tìm thấy ứng dụng bản đồ trên thiết bị.");
    }
  };

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top + spacing.sm,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
          Chỉ đường
        </Text>
        <View style={styles.side} />
      </View>

      <View style={styles.mapWrap}>
        {detail.isLoading ? (
          <View style={styles.loadingBox}>
            <ArtTile source={ONBOARD_ART_1.source} size={72} radius={25} />
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.loadingText}>Đang tải địa điểm...</Text>
          </View>
        ) : detail.isError ? (
          <View style={styles.errorBox}>
            <ArtTile source={ONBOARD_ART_1.source} size={72} radius={25} />
            <Text style={styles.errorTitle}>Không tải được địa điểm 😵</Text>
            <Text style={styles.errorDesc}>Kiểm tra mạng rồi thử lại nhé.</Text>
            <ArtButton
              art="dirRetry"
              onPress={() => detail.refetch()}
              accessibilityLabel="Thử lại"
            />
            <ArtButton
              art="dirBackSm"
              onPress={() => navigation.goBack()}
              accessibilityLabel="Quay lại"
            />
          </View>
        ) : hasCoords ? (
          <>
            {GOONG_MAP_STYLE_URL ? (
              <MapView
                key={`directions-map-${mapEpoch}`}
                style={styles.map}
                mapStyle={GOONG_MAP_STYLE_URL}
                regionDidChangeDebounceTime={0}
                onDidFinishLoadingMap={() => {
                  setMapReady(true);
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
                onRegionWillChange={(f) => {
                  if (!f.properties?.isUserInteraction) return;
                  clearNativeCameraStop(cameraRef.current);
                }}
                onRegionDidChange={(f) => {
                  clearNativeCameraStopOnRegionChange(
                    cameraRef.current,
                    !!f.properties?.isUserInteraction,
                  );
                }}
              >
                <Camera
                  ref={cameraRef}
                  defaultSettings={cameraDefaultSettings}
                  minZoomLevel={MIN_MAP_ZOOM}
                  maxZoomLevel={MAX_MAP_ZOOM}
                />
                {routeLine && (
                  <>
                    <ShapeSource id="directions-route" shape={routeLine}>
                      <LineLayer
                        id="directions-route-outline"
                        style={{
                          lineColor: outline.white95,
                          lineWidth: 9,
                          lineCap: "round",
                          lineJoin: "round",
                        }}
                      />
                    </ShapeSource>
                    <ShapeSource id="directions-route-base" shape={routeLine}>
                      <LineLayer
                        id="directions-route-base-line"
                        style={{
                          lineColor: colors.primary,
                          lineWidth: 5,
                          lineCap: "round",
                          lineJoin: "round",
                        }}
                      />
                    </ShapeSource>
                  </>
                )}
                {mapReady && userLocation && (
                  <UserDot
                    id="directions-user"
                    latitude={userLocation.latitude}
                    longitude={userLocation.longitude}
                  />
                )}
                {/* GPS tắt: chấm điểm đi nhập tay (cùng visual UserDot). */}
                {mapReady && !userLocation && routeStart && (
                  <UserDot
                    id="directions-start"
                    latitude={routeStart.latitude}
                    longitude={routeStart.longitude}
                  />
                )}
                {mapReady && (
                  <PointAnnotation
                    ref={destPinRef}
                    id="directions-dest"
                    coordinate={[lng!, lat!]}
                    anchor={{ x: 0.5, y: 1 }}
                  >
                    {/* 1 child duy nhất + paddingTop chứa pinCap nhô lên:
                      nhiều child / tràn bound đo là Android cắt marker. */}
                    <View style={styles.destWrap} collapsable={false}>
                      <View style={styles.pin}>
                        <View
                          style={[styles.pinCap, { backgroundColor: colors.open }]}
                        />
                        {/* Icon base64 decode sau lúc chụp bitmap -> onLoad
                            gọi refresh() vẽ lại annotation có icon. */}
                        <ToiletArt
                          size={24}
                          onLoad={() => destPinRef.current?.refresh()}
                        />
                      </View>
                      <View style={styles.ground} />
                    </View>
                  </PointAnnotation>
                )}
              </MapView>
            ) : (
              <GoongMapFallback style={styles.map} />
            )}
            {mapFailed && GOONG_MAP_STYLE_URL ? (
              <MapLoadOverlay
                onRetry={() => {
                  setMapReady(false);
                  setMapFailed(false);
                  setMapEpoch((e) => e + 1);
                }}
              />
            ) : null}
            {/* Pill trạng thái nổi: nhìn map là biết đi bao lâu + thử lại
              khi lỗi/ngoại tuyến. */}
            <View
              style={styles.tripPill}
              onLayout={(e) => {
                const b = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
                if (b !== pillBottom) setPillBottom(b);
              }}
            >
              <Text style={styles.tripPillText} numberOfLines={1}>
                {tripLine}
              </Text>
              {showTripRetry && (
                <TouchableOpacity
                  onPress={() => trip.refetch()}
                  hitSlop={12}
                  style={styles.tripRetry}
                  accessibilityLabel="Tính lại lộ trình"
                >
                  <Text style={styles.tripRetryText}>Thử lại</Text>
                </TouchableOpacity>
              )}
            </View>
            {/* Chọn phương tiện: đổi mode là queryKey đổi -> tự tính lại
              lộ trình theo profile tương ứng (đi bộ / xe đạp / ô tô). */}
            <View style={[styles.modeBar, { top: overlayTop }]}>
              {MODES.map((m) => (
                <TouchableOpacity
                  key={m.key}
                  onPress={() => setMode(m.key)}
                  style={[styles.modeChip, mode === m.key && styles.modeChipOn]}
                  activeOpacity={0.8}
                  // Chip thấp 32dp — nới vùng chạm dọc lên chuẩn 48dp.
                  hitSlop={{ top: 8, bottom: 8 }}
                  accessibilityLabel={`Phương tiện ${m.label}`}
                  accessibilityState={{ selected: mode === m.key }}
                >
                  <Text
                    style={[styles.modeChipText, mode === m.key && styles.modeChipTextOn]}
                  >
                    {m.emoji} {m.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        ) : (
          <View style={styles.errorBox}>
            <ArtTile source={ONBOARD_ART_1.source} size={72} radius={25} />
            <Text style={styles.errorTitle}>Chưa có tọa độ 🗺️</Text>
            <Text style={styles.errorDesc}>
              Địa điểm này thiếu vị trí nên không vẽ đường được.
            </Text>
            <ArtButton
              art="dirBack"
              onPress={() => navigation.goBack()}
              accessibilityLabel="Quay lại"
            />
          </View>
        )}
      </View>

      <View style={[styles.summary, { paddingBottom: spacing.md + insets.bottom }]}>
        {/* GPS tắt: chọn điểm đi bằng địa chỉ (thay tâm bản đồ cũ). */}
        {!userLocation && (
          <TouchableOpacity
            style={styles.startRow}
            onPress={() => startRef.current?.snapToIndex(0)}
            activeOpacity={0.8}
            accessibilityLabel={
              routeStart ? `Đổi điểm đi, đang đi từ ${routeStart.label}` : "Nhập điểm đi"
            }
          >
            <ArtIcon name="pin" size={20} />
            <Text style={styles.startText} numberOfLines={1}>
              {routeStart ? `Đi từ: ${routeStart.label}` : "GPS đang tắt — nhập điểm đi"}
            </Text>
            <Text style={styles.startEdit}>{routeStart ? "Đổi" : "Nhập"}</Text>
          </TouchableOpacity>
        )}
        <View style={styles.summaryRow}>
          <View style={styles.trip}>
            <Text style={styles.dest} numberOfLines={1} ellipsizeMode="tail">
              {placeName}
            </Text>
            {showAddress ? (
              <Text style={styles.details} numberOfLines={1} ellipsizeMode="tail">
                {detail.data?.address}
              </Text>
            ) : null}
            {detail.data && (
              <View style={styles.metaRow}>
                <View
                  style={[
                    styles.metaPill,
                    detail.data.is_free ? styles.metaFree : styles.metaPaid,
                  ]}
                >
                  <Text
                    style={[
                      styles.metaText,
                      detail.data.is_free ? styles.metaFreeText : styles.metaPaidText,
                    ]}
                  >
                    {detail.data.is_free
                      ? "💧 Miễn phí"
                      : detail.data.is_free === false
                        ? "💰 Có phí"
                        : "💰 Chưa rõ giá"}
                  </Text>
                </View>
                <View style={styles.metaPill}>
                  <Text
                    style={[
                      styles.metaText,
                      detail.data.open_now
                        ? styles.metaOpenText
                        : detail.data.open_now === false
                          ? styles.metaClosedText
                          : styles.metaMutedText,
                    ]}
                  >
                    ● {openLabel(detail.data.open_now)}
                  </Text>
                </View>
              </View>
            )}
          </View>
        </View>
        {hasCoords && (
          <TouchableOpacity
            style={styles.extMapsBtn}
            onPress={openExternalMaps}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Mở chỉ đường bằng Google Maps"
          >
            <ArtIcon name="compass" size={20} />
            <Text style={styles.extMapsText}>Mở Google Maps</Text>
          </TouchableOpacity>
        )}
        {/* Banner quảng cáo đáy màn hình (adaptive, co giãn theo bề ngang). */}
        {AD_BANNER_UNIT && adsReady ? (
          <BannerAd unitId={AD_BANNER_UNIT} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} />
        ) : null}
      </View>

      <StartPointSheet
        ref={startRef}
        onDone={() => startRef.current?.close()}
        onOpenChange={setStartOpen}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface, minWidth: 0 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    paddingHorizontal: spacing.lg,
    minWidth: 0,
  },
  side: { width: 44, flexShrink: 0 },
  title: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    textAlign: "center",
  },
  mapWrap: { flex: 1, minWidth: 0, backgroundColor: colors.mapBg },
  map: { flex: 1 },
  // Loading giữa map: mascot + spinner + copy thân thiện.
  loadingBox: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  loadingText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    color: colors.primaryDark,
  },
  // Pill trạng thái nổi trên map: tự tin mở đầu (Order/Status pattern).
  tripPill: {
    position: "absolute",
    top: spacing.md,
    alignSelf: "center",
    maxWidth: "85%",
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  tripPillText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
  tripRetry: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
    marginVertical: -8,
    flexShrink: 0,
  },
  tripRetryText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.primary,
  },
  // Segmented chọn phương tiện, nổi dưới pill trạng thái trên map.
  modeBar: {
    position: "absolute",
    alignSelf: "center",
    flexDirection: "row",
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.surface,
    borderRadius: 999,
    padding: spacing.xs,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  modeChip: {
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    minHeight: 32,
    justifyContent: "center",
  },
  modeChipOn: { backgroundColor: colors.primary },
  modeChipText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.body,
  },
  modeChipTextOn: { color: colors.surface },
  // Error không tọa độ: illustration + CTA quay lại.
  errorBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 24,
  },
  errorTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  errorDesc: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: "center",
  },
  // Điểm đến: mini WC house cùng họ ToiletMarker (mái hiên xanh mở).
  // Trong <PointAnnotation>: bỏ elevation trên Android để khỏi cắt bitmap.
  destWrap: {
    paddingTop: 19,
    paddingHorizontal: 12,
    paddingBottom: 12,
    alignItems: "center",
  },
  pin: {
    width: 48,
    height: 48,
    borderRadius: 18,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: colors.surface,
    // shadowColor: colors.primaryDark,
    // shadowOpacity: 0.25,
    // shadowRadius: 10,
    // shadowOffset: { width: 0, height: 5 },
    elevation: Platform.OS === "android" ? 0 : 6,
  },
  pinCap: {
    position: "absolute",
    top: -5,
    width: 26,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  ground: {
    marginTop: 2,
    width: 36,
    height: 8,
    borderRadius: 4,
    backgroundColor: scrim.deep18,
    alignSelf: "center",
  },
  summary: {
    padding: spacing.lg,
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  // Điểm đi nhập tay (GPS tắt): hàng bấm mở sheet chọn địa chỉ.
  startRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  startText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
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
  trip: { flex: 1, minWidth: 0, flexShrink: 1, gap: 4 },
  dest: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.ink,
    flexShrink: 1,
  },
  details: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.body,
    flexShrink: 1,
  },
  // Meta pills: giá + giờ mở — mùi thông tin trước khi đi. Wrap để pill
  // không tràn khi màn hẹp / chữ dài.
  metaRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  metaPill: {
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  metaFree: { backgroundColor: colors.accentSoft, borderColor: outline.aqua35 },
  metaPaid: { backgroundColor: colors.amberBg, borderColor: colors.amberLine },
  metaText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.body,
  },
  metaFreeText: { color: colors.primaryDark },
  metaPaidText: { color: colors.amber },
  metaOpenText: { color: colors.okDark },
  metaClosedText: { color: colors.error },
  metaMutedText: { color: colors.body },
  extMapsBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    minHeight: 46,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.xs,
  },
  extMapsText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.surface,
  },
});
