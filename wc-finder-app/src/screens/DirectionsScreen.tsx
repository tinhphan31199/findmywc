import {
  ActivityIndicator,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import type { RootStackParamList } from "../navigation/types";
import { toiletApi } from "../services/toilets";
import { colors, spacing } from "../theme";
import { formatDistance, formatWalking } from "../utils/format";

type Props = NativeStackScreenProps<RootStackParamList, "Directions">;

export function DirectionsScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { id } = route.params;
  const detail = useQuery({
    queryKey: ["toilet", id],
    queryFn: () => toiletApi.detail(id),
  });

  const lat = detail.data?.location.latitude;
  const lng = detail.data?.location.longitude;
  const hasCoords = lat != null && lng != null;

  const openExternal = () => {
    if (!hasCoords) return;
    Linking.openURL(
      `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
    );
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={12}>
          <Text style={styles.back}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Chỉ đường</Text>
        <View style={styles.back} />
      </View>

      <View style={styles.mapWrap}>
        {detail.isLoading ? (
          <ActivityIndicator color={colors.primary} style={styles.center} />
        ) : hasCoords ? (
          <MapView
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

      <View style={styles.summary}>
        <View style={styles.trip}>
          <Text style={styles.dest} numberOfLines={1}>
            {detail.data?.name ?? "Nhà vệ sinh công cộng"}
          </Text>
          <Text style={styles.details}>
            {detail.data
              ? `${formatWalking(5)} · ${formatDistance(350)}`
              : "Đang tính lộ trình..."}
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
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    paddingHorizontal: spacing.lg,
  },
  back: { fontSize: 22, color: colors.ink, width: 18, textAlign: "center" },
  title: { flex: 1, fontSize: 18, fontWeight: "700", color: colors.ink, textAlign: "center" },
  mapWrap: { flex: 1, backgroundColor: colors.canvas },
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
  summary: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  trip: { flex: 1, gap: 3 },
  dest: { fontSize: 12, fontWeight: "700", color: colors.ink },
  details: { fontSize: 10, color: colors.muted },
  start: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 18,
  },
  startDisabled: { opacity: 0.5 },
  startText: { color: "#ffffff", fontWeight: "700", fontSize: 11 },
});
