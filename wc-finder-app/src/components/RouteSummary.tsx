import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { ArtIcon } from "./ArtIcon";
import { XMark } from "./icons";
import { colors, fonts, outline, spacing, type } from "../theme";
import {
  displayPlaceName,
  formatDistance,
  formatWalking,
} from "../utils/format";

export interface RouteSummaryData {
  durationSeconds: number;
  distanceMeters: number;
  fallback?: boolean;
}

export function routeSummaryMessage({
  online,
  loading,
  route,
  hasOrigin,
}: {
  online: boolean;
  loading: boolean;
  route: RouteSummaryData | null;
  hasOrigin: boolean;
}): { text: string; loading: boolean } {
  if (!online) {
    return { text: "Cần kết nối mạng để mở chỉ đường", loading: false };
  }
  if (loading) {
    return { text: "Đang tính đường đi…", loading: true };
  }
  if (route && !route.fallback) {
    return {
      text: `Đi bộ ${formatWalking(route.durationSeconds / 60)} · ${formatDistance(route.distanceMeters)}`,
      loading: false,
    };
  }
  if (route) {
    return { text: "Đường đi ngoại tuyến", loading: false };
  }
  return {
    text: hasOrigin ? "Không tính được đường đi" : "Nhập điểm đi để xem đường đi",
    loading: false,
  };
}

export function RouteSummary({
  name,
  online,
  loading,
  route,
  hasOrigin,
  etaSeconds,
  onCancel,
  showBadge = false,
}: {
  name: string | null | undefined;
  online: boolean;
  loading: boolean;
  route: RouteSummaryData | null;
  hasOrigin: boolean;
  etaSeconds?: number | null;
  onCancel: () => void;
  showBadge?: boolean;
}) {
  const summary = routeSummaryMessage({ online, loading, route, hasOrigin });
  return (
    <View style={styles.head}>
      {showBadge ? (
        <View style={styles.badge}>
          <ArtIcon name="toilet" size={22} />
        </View>
      ) : null}
      <View style={styles.info}>
        <Text style={showBadge ? styles.title : styles.sheetTitle} numberOfLines={1}>
          {displayPlaceName(name)}
        </Text>
        {summary.loading ? (
          <View style={styles.loading}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.meta} numberOfLines={2}>
              {summary.text}
            </Text>
          </View>
        ) : (
          <Text
            style={showBadge ? styles.meta : styles.sheetMeta}
            numberOfLines={2}
          >
            {summary.text}
          </Text>
        )}
        {etaSeconds != null && online && !loading ? (
          <Text style={styles.eta} numberOfLines={1}>
            Lái xe {formatWalking(etaSeconds / 60)} (ước tính)
          </Text>
        ) : null}
      </View>
      <TouchableOpacity
        onPress={onCancel}
        style={styles.dismiss}
        accessibilityRole="button"
        accessibilityLabel="Xóa đường đi"
      >
        <XMark size={14} color={colors.primaryDark} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  badge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua25,
  },
  info: { flex: 1, minWidth: 0, gap: 1 },
  title: {
    includeFontPadding: false,
    fontSize: type.body,
    lineHeight: 20,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    color: colors.ink,
  },
  sheetTitle: {
    includeFontPadding: false,
    fontSize: type.body,
    lineHeight: 20,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    color: colors.ink,
  },
  meta: {
    includeFontPadding: false,
    flexShrink: 1,
    fontSize: type.caption,
    lineHeight: 16,
    fontFamily: fonts.medium,
    color: colors.body,
  },
  sheetMeta: {
    includeFontPadding: false,
    textAlignVertical: "center",
    flexShrink: 1,
    fontSize: type.body,
    lineHeight: 20,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    color: colors.primaryDeep,
  },
  loading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  eta: {
    includeFontPadding: false,
    fontSize: type.caption,
    lineHeight: 16,
    fontWeight: "600",
    fontFamily: fonts.semiBold,
    color: colors.primary,
  },
  dismiss: {
    minWidth: 44,
    minHeight: 44,
    marginVertical: -8,
    marginRight: -8,
    alignItems: "center",
    justifyContent: "center",
  },
});
