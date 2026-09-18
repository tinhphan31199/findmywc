import {
  ActivityIndicator,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from "react-native-maps";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import type { RootStackParamList } from "../navigation/types";
import { useRoute } from "../hooks/useRoute";
import { toiletApi } from "../services/toilets";
import { useMapStore } from "../stores/mapStore";
import { colors, fonts, kawaiiMapStyle, spacing } from "../theme";
import { ToiletGlyph, BackButton } from "../components/icons";
import { useSettled } from "../components/home/HomePins";
import { formatDistance, formatWalking } from "../utils/format";

type Props = NativeStackScreenProps<RootStackParamList, "Directions">;

export function DirectionsScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { id } = route.params;
  const detail = useQuery({
    queryKey: ["toilet", id],
    queryFn: () => toiletApi.detail(id),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    retry: 2,
  });

  const lat = detail.data?.location.latitude;
  const lng = detail.data?.location.longitude;
  const hasCoords = lat != null && lng != null;
  const mapRef = useRef<MapView>(null);
  // Chấm GPS: live lúc mount để Android snapshot đúng (onLayout),
  // rồi đóng băng. Freeze cứng từ frame đầu là nguyên nhân marker
  // "khuyết" trên bản release.
  const { settled: dotSettled, onLayout: dotLayout } = useSettled();

  // Đường đi tới WC này (OSRM, fallback đường thẳng).
  // Điểm đi: GPS nếu có, không thì tâm bản đồ (giống màn Home).
  const userLocation = useMapStore((s) => s.userLocation);
  const center = useMapStore((s) => s.center);
  const origin = userLocation ?? center;
  const dest = lat != null && lng != null ? { latitude: lat, longitude: lng } : null;
  const trip = useRoute(origin, dest);

  useEffect(() => {
    const coords = trip.data?.coords;
    if (!coords || coords.length < 2) return;
    mapRef.current?.fitToCoordinates(coords, {
      edgePadding: { top: 60, right: 60, bottom: 60, left: 60 },
      animated: true,
    });
  }, [trip.data]);

  const openExternal = () => {
    if (!hasCoords) return;
    Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`);
  };

  // Dòng trạng thái lộ trình: dùng chung cho pill nổi trên map + summary.
  // Có nhánh lỗi riêng (trước đây lỗi là treo "Đang tính..." mãi).
  const tripLine = !origin
    ? "Bật GPS để xem đường đi"
    : trip.isError
      ? "Không tính được lộ trình"
      : trip.isLoading || !trip.data
        ? "Đang tính lộ trình..."
        : !trip.data.fallback
          ? `🚶 ${formatWalking(trip.data.durationSeconds / 60)} · ${formatDistance(trip.data.distanceMeters)}${!userLocation ? " (từ tâm bản đồ)" : ""}`
          : `Ngoại tuyến · đường chim bay (ước tính)${!userLocation ? " (từ tâm bản đồ)" : ""}`;
  const showTripRetry = trip.isError || (trip.data?.fallback ?? false);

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
            <ToiletGlyph size={56} />
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.loadingText}>Đang tải địa điểm...</Text>
          </View>
        ) : hasCoords ? (
          <>
            <MapView
              ref={mapRef}
              style={styles.map}
              provider={PROVIDER_GOOGLE}
              customMapStyle={kawaiiMapStyle}
              zoomEnabled
              zoomControlEnabled
              scrollEnabled
              pitchEnabled
              rotateEnabled
              minZoomLevel={10}
              maxZoomLevel={20}
              initialRegion={{
                latitude: lat!,
                longitude: lng!,
                latitudeDelta: 0.012,
                longitudeDelta: 0.012,
              }}
            >
              {trip.data && trip.data.coords.length >= 2 && (
                <>
                  <Polyline
                    coordinates={trip.data.coords}
                    strokeWidth={9}
                    strokeColor="rgba(255,255,255,0.95)"
                    lineCap="round"
                    lineJoin="round"
                  />
                  <Polyline
                    coordinates={trip.data.coords}
                    strokeWidth={5}
                    strokeColor={colors.primary}
                    lineCap="round"
                    lineJoin="round"
                  />
                </>
              )}
              {userLocation && (
                <Marker
                  coordinate={{
                    latitude: userLocation.latitude,
                    longitude: userLocation.longitude,
                  }}
                  anchor={{ x: 0.5, y: 0.5 }}
                  tracksViewChanges={!dotSettled}
                >
                  <View style={styles.halo} onLayout={dotLayout}>
                    <View style={styles.ring}>
                      <View style={styles.core} />
                    </View>
                  </View>
                </Marker>
              )}
              <Marker coordinate={{ latitude: lat!, longitude: lng! }}>
                {/* 1 child duy nhất + paddingTop chứa pinCap nhô lên:
                  nhiều child / tràn bound đo là Android cắt marker. */}
                <View style={styles.destWrap}>
                  <View style={styles.pin}>
                    <View style={[styles.pinCap, { backgroundColor: colors.open }]} />
                    <ToiletGlyph size={24} />
                  </View>
                  <View style={styles.ground} />
                </View>
              </Marker>
            </MapView>
            {/* Pill trạng thái nổi: nhìn map là biết đi bao lâu + thử lại
              khi lỗi/ngoại tuyến. */}
            <View style={styles.tripPill}>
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
          </>
        ) : (
          <View style={styles.errorBox}>
            <ToiletGlyph size={56} />
            <Text style={styles.errorTitle}>Chưa có tọa độ 🗺️</Text>
            <Text style={styles.errorDesc}>
              Địa điểm này thiếu vị trí nên không vẽ đường được.
            </Text>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={styles.errorBtn}
              activeOpacity={0.85}
            >
              <Text style={styles.errorBtnText}>Quay lại</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <View style={[styles.summary, { paddingBottom: spacing.md + insets.bottom }]}>
        <View style={styles.trip}>
          <Text style={styles.dest} numberOfLines={1} ellipsizeMode="tail">
            {detail.data?.name ?? "Nhà vệ sinh công cộng"}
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
                    detail.data.open_now ? styles.metaOpenText : styles.metaMutedText,
                  ]}
                >
                  ● {detail.data.open_now ? "Đang mở" : "Chưa rõ giờ mở"}
                </Text>
              </View>
            </View>
          )}
        </View>
        <TouchableOpacity
          onPress={openExternal}
          activeOpacity={0.85}
          style={[styles.start, !hasCoords && styles.startDisabled]}
          disabled={!hasCoords}
        >
          <Text style={styles.startText}>Bắt đầu đi thôi 🚶</Text>
        </TouchableOpacity>
      </View>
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
  mapWrap: { flex: 1, minWidth: 0, backgroundColor: "#D8EFF0" },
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
    top: 12,
    alignSelf: "center",
    maxWidth: "85%",
    backgroundColor: "#FFFFFF",
    borderWidth: 2,
    borderColor: "#FFFFFF",
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    // shadowColor: "#087F83",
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
    paddingHorizontal: 4,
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
  errorBtn: {
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    height: 52,
    paddingHorizontal: 32,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.65)",
    marginTop: 4,
  },
  errorBtnText: {
    color: "#FFFFFF",
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  // Điểm đến: mini WC house cùng họ ToiletMarker (mái hiên xanh mở).
  // Trong <Marker>: bỏ elevation trên Android để khỏi cắt bitmap.
  destWrap: { paddingTop: 7, alignItems: "center" },
  pin: {
    width: 48,
    height: 48,
    borderRadius: 18,
    backgroundColor: "#DFF6F4",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: "#FFFFFF",
    // shadowColor: "#087F83",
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
    borderColor: "#FFFFFF",
  },
  ground: {
    marginTop: 2,
    width: 36,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(6,95,99,0.18)",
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
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    // Trong <Marker>: bỏ elevation trên Android để khỏi cắt bitmap.
    elevation: Platform.OS === "android" ? 0 : 5,
  },
  core: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    gap: 12,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: "#D9ECEA",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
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
  // Meta pills: giá + giờ mở — mùi thông tin trước khi đi.
  metaRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  metaPill: {
    backgroundColor: "#F4FCFB",
    borderWidth: 1,
    borderColor: "#D9ECEA",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  metaFree: { backgroundColor: "#DFF6F4", borderColor: "rgba(25,184,176,0.35)" },
  metaPaid: { backgroundColor: "#FFF6E3", borderColor: "#FFE3A3" },
  metaText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.body,
  },
  metaFreeText: { color: colors.primaryDark },
  metaPaidText: { color: "#B25E09" },
  metaOpenText: { color: "#0E7A55" },
  metaMutedText: { color: colors.body },
  start: {
    flexShrink: 0,
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    height: 52,
    paddingHorizontal: 24,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.65)",
  },
  startDisabled: { opacity: 0.5 },
  startText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    textAlign: "center",
    color: "#ffffff",
    fontWeight: "700",
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 20,
  },
});
