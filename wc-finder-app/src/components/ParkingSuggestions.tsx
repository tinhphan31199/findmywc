import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import type { ParkingMode, ParkingSuggestion } from "../services/parking";
import { colors, fonts } from "../theme";
import { formatDistance } from "../utils/format";
import { parkingDetailLabels } from "../utils/parking";
import { ArtIcon } from "./ArtIcon";

function ParkingBadge({ size = 22, selected = false }: { size?: number; selected?: boolean }) {
  return <View
    style={[
      styles.badge,
      { width: size, height: size, borderRadius: Math.max(5, Math.round(size * 0.28)) },
      selected && styles.badgeSelected,
    ]}
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
  >
    <Text
      style={[
        styles.badgeText,
        { fontSize: Math.max(10, Math.round(size * 0.56)), lineHeight: Math.round(size * 0.7) },
        selected && styles.badgeTextSelected,
      ]}
      allowFontScaling={false}
    >P</Text>
  </View>;
}

export function ParkingSuggestions({
  items,
  mode,
  loading,
  error,
  offline,
  selectedId,
  onSelect,
  onRetry,
}: {
  items: ParkingSuggestion[];
  mode: ParkingMode;
  loading: boolean;
  error: boolean;
  offline: boolean;
  selectedId: string | null;
  onSelect: (spot: ParkingSuggestion) => void;
  onRetry: () => void;
}) {
  if (loading && items.length === 0) {
    return <View style={styles.statusRow} accessibilityLiveRegion="polite">
      <ActivityIndicator size="small" color={colors.primaryDark} />
      <Text style={styles.statusText}>Đang tìm chỗ đỗ xe…</Text>
    </View>;
  }
  if (error && items.length === 0) {
    return <View style={styles.statusRow} accessibilityLiveRegion="polite">
      <Text style={styles.statusText}>{offline ? "Cần mạng để gợi ý chỗ đỗ xe" : "Chưa tải được gợi ý chỗ đỗ"}</Text>
      {!offline && <TouchableOpacity
        style={styles.retryButton}
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel="Thử lại gợi ý chỗ đỗ"
      ><Text style={styles.retryText}>Thử lại</Text></TouchableOpacity>}
    </View>;
  }
  if (items.length === 0) {
    return <View style={styles.statusRow}>
      <Text style={styles.statusText}>Chưa tìm thấy chỗ đỗ xe gần WC</Text>
    </View>;
  }
  return <View style={styles.root}>
    <View style={styles.header}>
      <ParkingBadge size={18} />
      <Text style={styles.title}>Chỗ đỗ gần WC</Text>
      <Text style={styles.source}>OpenStreetMap</Text>
    </View>
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.list}
      accessibilityLabel="Gợi ý chỗ đỗ xe gần WC"
    >
      {items.map((spot) => {
        const selected = spot.id === selectedId;
        const labels = parkingDetailLabels(spot, mode);
        const distance = `Cách WC ${formatDistance(spot.distanceMeters)}`;
        const details = labels.join(", ");
        return <TouchableOpacity
          key={spot.id}
          style={[styles.card, selected && styles.cardSelected]}
          activeOpacity={0.85}
          onPress={() => onSelect(spot)}
          accessibilityRole="button"
          accessibilityLabel={`Gợi ý đỗ xe ${spot.name}, ${distance}${details ? `, ${details}` : ""}`}
          accessibilityState={{ selected }}
        >
          <View style={styles.cardTop}>
            <ParkingBadge size={22} selected={selected} />
            <Text style={styles.name} numberOfLines={1}>{spot.name}</Text>
            {selected ? <ArtIcon name="check" size={15} /> : null}
          </View>
          {spot.address ? <Text style={styles.address} numberOfLines={1}>{spot.address}</Text> : null}
          <View style={styles.metaRow}>
            <Text style={styles.distance}>{distance}</Text>
            {details ? <Text style={styles.details} numberOfLines={1}>· {details}</Text> : null}
          </View>
        </TouchableOpacity>;
      })}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  root: { gap: 6 },
  header: { flexDirection: "row", alignItems: "center", gap: 6 },
  badge: { alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryDark, borderWidth: 1, borderColor: colors.primaryDark },
  badgeSelected: { backgroundColor: colors.surface },
  badgeText: { fontFamily: fonts.extraBold, color: colors.surface, includeFontPadding: false, textAlignVertical: "center" },
  badgeTextSelected: { color: colors.primaryDark },
  title: { flex: 1, minWidth: 0, fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: colors.ink },
  source: { fontFamily: fonts.medium, fontSize: 10, lineHeight: 14, color: colors.muted },
  list: { gap: 8, paddingRight: 4, paddingBottom: 2 },
  card: { width: 224, minHeight: 76, gap: 4, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surfaceTint },
  cardSelected: { borderColor: colors.primaryDark, backgroundColor: colors.accentSoft },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flex: 1, minWidth: 0, fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: colors.ink },
  address: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 15, color: colors.body },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  distance: { flexShrink: 0, fontFamily: fonts.bold, fontSize: 11, lineHeight: 15, color: colors.primaryDark },
  details: { flex: 1, minWidth: 0, fontFamily: fonts.medium, fontSize: 11, lineHeight: 15, color: colors.muted },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36 },
  statusText: { flex: 1, minWidth: 0, fontFamily: fonts.medium, fontSize: 12, lineHeight: 17, color: colors.body },
  retryButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  retryText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primaryDark },
});
