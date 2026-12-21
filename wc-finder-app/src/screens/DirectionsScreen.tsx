import {
  ActivityIndicator,
  BackHandler,
  Image,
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
} from "@maplibre/maplibre-react-native";
import { BannerAd, BannerAdSize, TestIds } from "react-native-google-mobile-ads";
import type BottomSheet from "@gorhom/bottom-sheet";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import type { RootStackParamList } from "../navigation/types";
import { useRoute } from "../hooks/useRoute";
import { useRouteTraffic } from "../hooks/useRouteTraffic";
import type { RouteMode } from "../services/directions";
import { toiletApi } from "../services/toilets";
import { useMapStore } from "../stores/mapStore";
import { colors, fonts, outline, scrim, spacing } from "../theme";
import { PillButton } from "../components/ui";
import { BackButton, TrafficGlyph } from "../components/icons";
import { APP_LOGO } from "../assets/logoSource";
import { ToiletArt } from "../components/markerArt";
import { GoongMapFallback } from "../components/GoongMapFallback";
import { StartPointSheet } from "../components/StartPointSheet";
import {
  fitMapCamera,
  GOONG_MAP_STYLE_URL,
  HOME_ZOOM,
  lineFeature,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
  trafficFeatureCollection,
} from "../utils/goongMap";
import {
  displayPlaceName,
  formatDistance,
  formatWalking,
  openLabel,
} from "../utils/format";

type Props = NativeStackScreenProps<RootStackParamList, "Directions">;

// Unit quảng cáo banner: mặc định TEST id của Google; build thật set
// EXPO_PUBLIC_ADMOB_BANNER_UNIT trong .env để thay unit id thật.
const AD_BANNER_UNIT = process.env.EXPO_PUBLIC_ADMOB_BANNER_UNIT || TestIds.BANNER;

// Phương tiện: mỗi mode có profile OSRM riêng + travelmode tương ứng khi mở
// Google Maps (deep link).
const MODES: {
  key: RouteMode;
  label: string;
  emoji: string;
  travel: string;
}[] = [
  { key: "foot", label: "Đi bộ", emoji: "🚶", travel: "walking" },
  { key: "bike", label: "Xe đạp", emoji: "🚲", travel: "bicycling" },
  { key: "car", label: "Ô tô", emoji: "🚗", travel: "driving" },
];

export function DirectionsScreen({ navigation, route }: Props) {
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
  // Lớp giao thông + chú thích: bật mặc định ở mọi phương tiện, có nút tắt.
  // Khúc tuyến tô màu kẹt cho mọi mode; ETA theo giao thông chỉ khi Ô tô —
  // ETA giao thông là thời gian lái xe, gắn lên tuyến đi bộ/xe đạp sẽ sai nghĩa.
  const [trafficOn, setTrafficOn] = useState(true);
  // Đáy pill trạng thái (đo bằng onLayout) để modeBar/trafficBtn luôn nằm
  // dưới pill, kể cả khi tripLine xuống 2 dòng.
  const [pillBottom, setPillBottom] = useState(0);
  const trafficEnabled = trafficOn;
  const routeTraffic = useRouteTraffic(
    trafficEnabled && trip.data && !trip.data.fallback ? trip.data.coords : null,
  );
  const currentMode = MODES.find((m) => m.key === mode) ?? MODES[0];
  const routeLine = useMemo(
    () =>
      trip.data && trip.data.coords.length >= 2
        ? lineFeature(trip.data.coords)
        : null,
    [trip.data],
  );
  const routeTrafficLines = useMemo(
    () => (routeTraffic ? trafficFeatureCollection(routeTraffic.chunks) : null),
    [routeTraffic],
  );

  useEffect(() => {
    const coords = trip.data?.coords;
    if (!coords || coords.length < 2) return;
    fitMapCamera(cameraRef.current, coords, [60, 60, 60, 60], 500);
  }, [trip.data]);

  const openExternal = () => {
    if (!hasCoords) return;
    // GPS tắt + có điểm đi nhập tay: Google Maps bắt đầu từ điểm đó.
    const fromParam =
      !userLocation && routeStart
        ? `&origin=${routeStart.latitude},${routeStart.longitude}`
        : "";
    Linking.openURL(
      `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}` +
        `&travelmode=${currentMode.travel}${fromParam}`,
    );
  };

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
            : mode === "car" && routeTraffic?.etaSeconds != null
              ? `🚗 ${formatWalking(routeTraffic.etaSeconds / 60)} · ${formatDistance(
                  routeTraffic.distanceMeters ?? trip.data.distanceMeters,
                )} theo giao thông`
              : `${currentMode.emoji} ${formatWalking(trip.data.durationSeconds / 60)} · ${formatDistance(trip.data.distanceMeters)}`;
  const showTripRetry = trip.isError || (trip.data?.fallback ?? false);
  const overlayTop = pillBottom > 0 ? pillBottom + spacing.sm : 64;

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
            <Image source={APP_LOGO} style={styles.artLogo} />
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.loadingText}>Đang tải địa điểm...</Text>
          </View>
        ) : detail.isError ? (
          <View style={styles.errorBox}>
            <Image source={APP_LOGO} style={styles.artLogo} />
            <Text style={styles.errorTitle}>Không tải được địa điểm 😵</Text>
            <Text style={styles.errorDesc}>Kiểm tra mạng rồi thử lại nhé.</Text>
            <PillButton title="Thử lại" onPress={() => detail.refetch()} />
            <PillButton
              title="Quay lại"
              onPress={() => navigation.goBack()}
              variant="secondary"
              size="sm"
            />
          </View>
        ) : hasCoords ? (
          <>
            {GOONG_MAP_STYLE_URL ? (
              <MapView
                style={styles.map}
                mapStyle={GOONG_MAP_STYLE_URL}
                regionDidChangeDebounceTime={0}
                zoomEnabled
                scrollEnabled
                pitchEnabled
                rotateEnabled
                attributionEnabled
                logoEnabled={false}
                compassEnabled={false}
              >
                <Camera
                  ref={cameraRef}
                  defaultSettings={{
                    centerCoordinate: [lng!, lat!],
                    zoomLevel: HOME_ZOOM,
                  }}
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
                    {routeTrafficLines ? (
                      <ShapeSource
                        id="directions-route-traffic"
                        shape={routeTrafficLines}
                      >
                        <LineLayer
                          id="directions-route-traffic-line"
                          style={{
                            lineColor: ["get", "color"] as const,
                            lineWidth: 5,
                            lineCap: "round",
                            lineJoin: "round",
                          }}
                        />
                      </ShapeSource>
                    ) : (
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
                    )}
                  </>
                )}
                {userLocation && (
                  <PointAnnotation
                    id="directions-user"
                    coordinate={[userLocation.longitude, userLocation.latitude]}
                  >
                    <View style={styles.halo}>
                      <View style={styles.ring}>
                        <View style={styles.core} />
                      </View>
                    </View>
                  </PointAnnotation>
                )}
                {/* GPS tắt: chấm điểm đi nhập tay (cùng visual UserDot). */}
                {!userLocation && routeStart && (
                  <PointAnnotation
                    id="directions-start"
                    coordinate={[routeStart.longitude, routeStart.latitude]}
                  >
                    <View style={styles.halo}>
                      <View style={styles.ring}>
                        <View style={styles.core} />
                      </View>
                    </View>
                  </PointAnnotation>
                )}
                <PointAnnotation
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
                      <ToiletArt size={24} />
                    </View>
                    <View style={styles.ground} />
                  </View>
                </PointAnnotation>
              </MapView>
            ) : (
              <GoongMapFallback style={styles.map} />
            )}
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
            {/* Bật/tắt dữ liệu giao thông tô màu tuyến đường. */}
            <TouchableOpacity
              onPress={() => setTrafficOn((v) => !v)}
              style={[styles.trafficBtn, { top: overlayTop }, trafficOn && styles.trafficBtnOn]}
              activeOpacity={0.8}
              accessibilityLabel={
                trafficOn ? "Tắt dữ liệu giao thông" : "Bật dữ liệu giao thông"
              }
            >
              <TrafficGlyph size={20} color={trafficOn ? colors.surface : colors.ink} />
            </TouchableOpacity>
            {/* Chú thích màu giao thông tuyến đường (khớp màu khúc trên map). */}
            {trafficEnabled && (
              <View pointerEvents="none" style={styles.legendWrap}>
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
          </>
        ) : (
          <View style={styles.errorBox}>
            <Image source={APP_LOGO} style={styles.artLogo} />
            <Text style={styles.errorTitle}>Chưa có tọa độ 🗺️</Text>
            <Text style={styles.errorDesc}>
              Địa điểm này thiếu vị trí nên không vẽ đường được.
            </Text>
            <PillButton title="Quay lại" onPress={() => navigation.goBack()} />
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
            <Text style={styles.startPin}>📍</Text>
            <Text style={styles.startText} numberOfLines={1}>
              {routeStart ? `Đi từ: ${routeStart.label}` : "GPS đang tắt — nhập điểm đi"}
            </Text>
            <Text style={styles.startEdit}>{routeStart ? "Đổi" : "Nhập"}</Text>
          </TouchableOpacity>
        )}
        <View style={styles.summaryRow}>
          <View style={styles.trip}>
            <Text style={styles.dest} numberOfLines={1} ellipsizeMode="tail">
              {displayPlaceName(detail.data?.name)}
            </Text>
            <Text style={styles.details} numberOfLines={1} ellipsizeMode="tail">
              {tripLine}
            </Text>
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
          <PillButton
            title={`Bắt đầu đi thôi ${currentMode.emoji}`}
            onPress={openExternal}
            disabled={!hasCoords}
            style={[styles.start, !hasCoords && styles.startDisabled]}
          />
        </View>
        {/* Banner quảng cáo đáy màn hình (adaptive, co giãn theo bề ngang). */}
        <BannerAd unitId={AD_BANNER_UNIT} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} />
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
  artLogo: { width: 72, height: 72, borderRadius: 25 },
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
    // shadowColor: colors.primaryDark,
    // shadowOpacity: 0.2,
    // shadowRadius: 12,
    // shadowOffset: { width: 0, height: 6 },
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
  // Nút tròn bật/tắt traffic, đứng cạnh thanh chọn phương tiện.
  trafficBtn: {
    position: "absolute",
    right: spacing.md,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
  },
  trafficBtnOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  modeChipText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.body,
  },
  modeChipTextOn: { color: colors.surface },
  // Chú thích màu giao thông nổi giữa đáy map (chỉ khi chọn Ô tô).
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
  // GPS: halo aqua + nhân teal, cùng họ UserDot (bản nhỏ).
  halo: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(25,184,176,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  ring: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    // Trong <PointAnnotation>: bỏ elevation trên Android để khỏi cắt bitmap.
    elevation: Platform.OS === "android" ? 0 : 5,
  },
  core: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.surface,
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
  startPin: { fontSize: 14, lineHeight: 20 },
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
  // không tràn xuống dưới nút CTA khi màn hẹp / chữ dài.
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
  start: { flexShrink: 0 },
  startDisabled: { opacity: 0.5 },
});
