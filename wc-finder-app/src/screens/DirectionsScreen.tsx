import {
  ActivityIndicator,
  Linking,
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
import { colors, fonts, spacing } from "../theme";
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

  // Đường đi tới WC này (OSRM, fallback đường thẳng).
  // Điểm đi: GPS nếu có, không thì tâm bản đồ (giống màn Home).
  const userLocation = useMapStore((s) => s.userLocation);
  const center = useMapStore((s) => s.center);
  const origin = userLocation ?? center;
  const dest =
    lat != null && lng != null ? { latitude: lat, longitude: lng } : null;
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
    Linking.openURL(
      `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
    );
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
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={12}>
          <Text style={styles.back}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
          Chỉ đường
        </Text>
        <View style={styles.back} />
      </View>

      <View style={styles.mapWrap}>
        {detail.isLoading ? (
          <ActivityIndicator color={colors.primary} style={styles.center} />
        ) : hasCoords ? (
          <MapView
            ref={mapRef}
            style={styles.map}
            provider={PROVIDER_GOOGLE}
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
                tracksViewChanges={false}
              >
                <View style={styles.you} />
              </Marker>
            )}
            <Marker coordinate={{ latitude: lat!, longitude: lng! }}>
              <View style={styles.pin}>
                <View style={styles.pinInner} />
              </View>
            </Marker>
          </MapView>
        ) : (
          <Text style={styles.error}>Không có tọa độ địa điểm.</Text>
        )}
      </View>

      <View
        style={[styles.summary, { paddingBottom: spacing.md + insets.bottom }]}
      >
        <View style={styles.trip}>
          <Text style={styles.dest} numberOfLines={1} ellipsizeMode="tail">
            {detail.data?.name ?? "Nhà vệ sinh công cộng"}
          </Text>
          <Text style={styles.details} numberOfLines={1} ellipsizeMode="tail">
            {!origin
              ? "Bật GPS để xem đường đi"
              : trip.isLoading || !trip.data
                ? "Đang tính lộ trình..."
                : !trip.data.fallback
                  ? `${formatWalking(trip.data.durationSeconds / 60)} · ${formatDistance(trip.data.distanceMeters)}${!userLocation ? " (từ tâm bản đồ)" : ""}`
                  : `Ngoại tuyến · đường chim bay${!userLocation ? " (từ tâm bản đồ)" : ""}`}
          </Text>
        </View>
        <TouchableOpacity
          onPress={openExternal}
          activeOpacity={0.85}
          style={[styles.start, !hasCoords && styles.startDisabled]}
          disabled={!hasCoords}
        >
          <Text style={styles.startText}>Bắt đầu</Text>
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
  back: { fontSize: 22, color: colors.ink, width: 18, textAlign: "center", flexShrink: 0 },
  title: { flex: 1, minWidth: 0, flexShrink: 1, fontSize: 18, fontWeight: "700", fontFamily: fonts.bold, color: colors.ink, textAlign: "center" },
  mapWrap: { flex: 1, minWidth: 0, backgroundColor: colors.canvas },
  map: { flex: 1 },
  center: { flex: 1 },
  error: { textAlign: "center", marginTop: spacing.xl, color: colors.danger },
  pin: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#ffffff",
  },
  pinInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#ffffff" },
  you: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primary,
    borderWidth: 3,
    borderColor: "#ffffff",
  },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: spacing.md,
    paddingHorizontal: spacing.md,
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  trip: { flex: 1, minWidth: 0, flexShrink: 1, gap: 3 },
  dest: { fontSize: 12, fontWeight: "700", fontFamily: fonts.bold, color: colors.ink, flexShrink: 1 },
  details: {fontFamily: fonts.regular,  fontSize: 10, color: colors.muted, flexShrink: 1 },
  start: {
    flexShrink: 0,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 18,
  },
  startDisabled: { opacity: 0.5 },
  startText: {includeFontPadding: false, textAlignVertical: "center", textAlign: "center", color: "#ffffff", fontWeight: "700", fontFamily: fonts.bold, fontSize: 11, lineHeight: 16 },
});
