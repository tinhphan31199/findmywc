import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { PlaceRow } from "../components/PlaceRow";
import { BOTTOM_NAV_HEIGHT } from "../components/BottomNav";
import { EmptyArtCard } from "../components/EmptyArtCard";
import { ArtIcon } from "../components/ArtIcon";
import { FAVORITES_EMPTY_BG } from "../assets/favoritesEmptySource";
import type { ArtIconName } from "../assets/iconArtSource";
import type { RootStackParamList } from "../navigation/types";
import { syncFavorites } from "../services/favoriteSync";
import { useConnectivity } from "../stores/connectivity";
import { useFavorites } from "../stores/favorites";
import { useMapStore } from "../stores/mapStore";
import { useSession } from "../stores/session";
import type { NearbyToilet } from "../types";
import { timeAgo } from "../utils/format";
import { noti } from "../utils/noti";
import { setPendingAuthAction } from "../utils/authFlow";
import { colors, fonts, outline, spacing } from "../theme";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function FavoritesScreen() {
  const insets = useSafeAreaInsets();
  const navClear = BOTTOM_NAV_HEIGHT + Math.max(insets.bottom, 8);
  const navigation = useNavigation<Nav>();
  const items = useFavorites((s) => s.items);
  const loaded = useFavorites((s) => s.loaded);
  const load = useFavorites((s) => s.load);
  const pending = useFavorites((s) => s.pending);
  const syncState = useFavorites((s) => s.syncState);
  const lastSyncedAt = useFavorites((s) => s.lastSyncedAt);
  const syncError = useFavorites((s) => s.syncError);
  const online = useConnectivity((s) => s.online);
  const signedIn = useSession((s) => s.signedIn);
  const userId = useSession((s) => s.userId);
  const [manualBusy, setManualBusy] = useState(false);

  const pendingCount = Object.keys(pending).length;
  const syncing = syncState === "syncing" || manualBusy;

  const renderPlaceRow = useCallback(
    ({ item }: { item: NearbyToilet }) => <PlaceRow toilet={item} />,
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  const handleSync = useCallback(async () => {
    if (manualBusy || useFavorites.getState().syncState === "syncing") return;
    const session = useSession.getState();
    const activeUserId = session.userId;
    if (!session.signedIn || !activeUserId) {
      noti("Cần đăng nhập", "Đăng nhập để đồng bộ yêu thích giữa các thiết bị.");
      return;
    }
    if (!useConnectivity.getState().online) {
      noti(
        "Đang ngoại tuyến",
        "Thay đổi yêu thích sẽ tự đồng bộ khi có mạng.",
      );
      return;
    }
    setManualBusy(true);
    try {
      const map = useMapStore.getState();
      const res = await syncFavorites(
        activeUserId,
        map.userLocation ?? map.center,
      );
      if (res.skipped && res.ok) return;
      if (res.ok) {
        noti(
          "Đã đồng bộ",
          res.synced > 0
            ? `${res.synced} thay đổi yêu thích đã được đồng bộ.`
            : "Danh sách yêu thích đã được cập nhật.",
        );
      } else {
        noti(
          "Chưa đồng bộ được",
          res.error ?? "Kiểm tra kết nối mạng rồi thử lại.",
        );
      }
    } finally {
      setManualBusy(false);
    }
  }, [manualBusy]);

  const loginForSync = useCallback(() => {
    setPendingAuthAction(() => {
      void handleSync();
    });
    navigation.navigate("Login");
  }, [handleSync, navigation]);

  const status: {
    icon: ArtIconName;
    title: string;
    desc: string;
    bg: string;
    border: string;
    fg: string;
  } = !online
    ? {
        icon: "clock",
        title:
          pendingCount > 0
            ? `Ngoại tuyến · ${pendingCount} thay đổi chờ đồng bộ`
            : "Đang ngoại tuyến",
        desc:
          pendingCount > 0
            ? "Danh sách vẫn xem được trên máy; thay đổi sẽ tự đồng bộ khi có mạng."
            : "Đang xem danh sách yêu thích đã lưu trên máy.",
        bg: colors.amberBg,
        border: colors.amberLine,
        fg: colors.amber,
      }
    : syncing
      ? {
          icon: "refresh",
          title: "Đang đồng bộ yêu thích...",
          desc: "Đang gửi thay đổi và cập nhật danh sách mới.",
          bg: colors.skySoft,
          border: colors.line,
          fg: colors.primaryDark,
        }
      : syncState === "error"
        ? {
            icon: "flag",
            title: "Đồng bộ yêu thích bị gián đoạn",
            desc: syncError ?? "Kiểm tra kết nối rồi thử lại.",
            bg: colors.roseBg,
            border: colors.line,
            fg: colors.closed,
          }
        : pendingCount > 0
          ? {
              icon: "refresh",
              title: `${pendingCount} thay đổi chờ đồng bộ`,
              desc: signedIn
                ? "Sẽ tự đồng bộ khi có mạng hoặc bấm Đồng bộ ngay."
                : "Đăng nhập để đồng bộ thay đổi này.",
              bg: colors.skySoft,
              border: colors.line,
              fg: colors.primaryDark,
            }
          : !signedIn
            ? {
                icon: "heart",
                title: "Yêu thích lưu trên máy",
                desc: "Đăng nhập để đồng bộ yêu thích giữa các thiết bị.",
                bg: colors.skySoft,
                border: colors.line,
                fg: colors.primaryDark,
              }
            : lastSyncedAt
              ? {
                  icon: "check",
                  title: `Đã đồng bộ · ${timeAgo(new Date(lastSyncedAt).toISOString())}`,
                  desc: "Yêu thích vẫn xem được khi mất mạng và tự đồng bộ khi có kết nối.",
                  bg: colors.mintBg,
                  border: colors.line,
                  fg: colors.okDark,
                }
              : {
                  icon: "refresh",
                  title: "Sẵn sàng đồng bộ",
                  desc: "Yêu thích lưu trên máy và sẽ đồng bộ với tài khoản khi có mạng.",
                  bg: colors.skySoft,
                  border: colors.line,
                  fg: colors.primaryDark,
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
        <View style={{ width: 44 }} />
        <View style={styles.titleRow}>
          <Text style={styles.title}>Yêu thích</Text>
          {items.length > 0 ? (
            <View style={styles.countBubble}>
              <Text style={styles.countText}>{items.length}</Text>
            </View>
          ) : null}
        </View>
        <TouchableOpacity
          onPress={() => navigation.navigate("Search")}
          hitSlop={8}
          style={styles.searchBtn}
          accessibilityRole="button"
          accessibilityLabel="Tìm kiếm"
        >
          <ArtIcon name="search" size={28} />
        </TouchableOpacity>
      </View>

      {loaded ? (
        <View
          style={[
            styles.syncStrip,
            { backgroundColor: status.bg, borderColor: status.border },
          ]}
        >
          <View style={styles.syncIcon}>
            <ArtIcon name={status.icon} size={22} />
          </View>
          <View style={styles.syncBody}>
            <Text style={[styles.syncTitle, { color: status.fg }]} numberOfLines={2}>
              {status.title}
            </Text>
            <Text style={styles.syncDesc} numberOfLines={2}>
              {status.desc}
            </Text>
          </View>
          {signedIn ? (
            <TouchableOpacity
              onPress={handleSync}
              activeOpacity={0.8}
              disabled={syncing}
              style={[styles.syncBtn, syncing && styles.syncBtnBusy]}
              accessibilityRole="button"
              accessibilityLabel="Đồng bộ yêu thích ngay"
              accessibilityState={{ disabled: syncing, busy: syncing }}
            >
              {syncing ? (
                <ActivityIndicator size="small" color={colors.primaryDark} />
              ) : (
                <Text style={styles.syncBtnText}>
                  {syncState === "error" ? "Thử lại" : "Đồng bộ ngay"}
                </Text>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={loginForSync}
              activeOpacity={0.8}
              style={styles.syncBtn}
              accessibilityRole="button"
              accessibilityLabel="Đăng nhập để đồng bộ yêu thích"
            >
              <Text style={styles.syncBtnText}>Đăng nhập</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : null}

      {!loaded ? (
        <View style={[styles.loading, { paddingBottom: navClear }]}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : items.length === 0 ? (
        <View style={[styles.emptyWrap, { paddingBottom: navClear }]}>
          <EmptyArtCard
            source={FAVORITES_EMPTY_BG.source}
            title="Chưa có WC yêu thích nào"
            desc="Lưu những WC sạch, tiện để tìm lại trong tích tắc."
            onPressCta={() => navigation.navigate("NearbyMap")}
            ctaLabel="Tìm WC gần đây"
            tip="Mẹo: chạm trái tim ở bất kỳ WC nào để lưu vào đây"
          />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(t) => t.id}
          renderItem={renderPlaceRow}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews
          contentContainerStyle={[
            styles.list,
            { paddingBottom: spacing.xl + navClear },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  header: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    paddingHorizontal: spacing.lg,
  },
  title: { fontSize: 18, lineHeight: 24, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink, textAlign: "center", flexShrink: 1 },
  titleRow: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minWidth: 0 },
  countBubble: {
    backgroundColor: colors.blush,
    borderWidth: 1,
    borderColor: outline.blush50,
    borderRadius: 999,
    minWidth: 28,
    height: 28,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  countText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.berry,
  },
  searchBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  syncStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 16,
    borderWidth: 1,
  },
  syncIcon: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  syncBody: { flex: 1, minWidth: 0, gap: 2 },
  syncTitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  syncDesc: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  syncBtn: {
    minHeight: 44,
    minWidth: 64,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  syncBtnBusy: { opacity: 0.7 },
  syncBtnText: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.primaryDark,
  },
  list: { paddingHorizontal: spacing.lg, gap: spacing.md },
  emptyWrap: { flex: 1 },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
