import { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import BottomSheet, {
  BottomSheetFlatList,
  BottomSheetTextInput,
} from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { toiletApi } from "../services/toilets";
import { ADDRESS_SEARCH_MAX } from "../utils/validation";
import { colors, fonts, outline, spacing } from "../theme";
import { BOTTOM_NAV_HEIGHT } from "./BottomNav";
import { SearchGlyph, ToiletGlyph } from "./icons";
import type { AiScannedToilet } from "../types";

export interface AddressPick {
  latitude: number;
  longitude: number;
  id?: string | null;
  name?: string | null;
}

// Tọa độ BE trả về dạng [lat, lng] (đã chuẩn hoá). Trả null nếu thiếu.
// Giữ lại id (nếu có) để HomeScreen highlight đúng pin nearby khi focus.
export function parseAddressCoords(item: AiScannedToilet): AddressPick | null {
  const c = item.coordinates;
  if (!Array.isArray(c) || c.length < 2) return null;
  const lat = Number(c[0]);
  const lng = Number(c[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return {
    latitude: lat,
    longitude: lng,
    id: item.id ?? null,
    name: item.name ?? item.address ?? null,
  };
}

// Sheet tìm WC theo địa chỉ: Gorhom BottomSheet như FilterSheet —
// nằm trong Home, nổi trên BottomNav, vuốt xuống để đóng.
export const AddressSearchSheet = forwardRef<
  BottomSheet,
  { onClose: () => void; onPick: (pick: AddressPick) => void }
>(function AddressSearchSheet({ onClose, onPick }, ref) {
  const snapPoints = useMemo(() => ["85%"], []);
  const insets = useSafeAreaInsets();
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(false);
  const [searchStatus, setSearchStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<AiScannedToilet[]>([]);
  const [searched, setSearched] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  // Cờ sống ngoài closure: đóng sheet/unmount -> dừng poll AI ngay thay vì
  // tiếp tục gọi /ai-scan/jobs nền tới 180s.
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  // Gợi ý chọn nhanh (Selection over manual input): chạm là quét luôn.
  // POST nhận job ngay rồi poll mỗi 2s, hiện "đang tìm kiếm…" tới khi có KQ.
  const search = async (preset?: string) => {
    const raw = preset ?? address;
    if (preset != null) setAddress(preset);
    const q = raw.trim().slice(0, ADDRESS_SEARCH_MAX);
    if (q.length < 2) {
      setError(
        q ? "Địa chỉ quá ngắn, nhập chi tiết hơn." : "Vui lòng nhập địa chỉ.",
      );
      return;
    }
    if (loading) return;
    setError(null);
    setLoading(true);
    setSearchStatus(`Đang tìm kiếm WC trong khu vực ${q}…`);
    aliveRef.current = true;
    try {
      // Gọi API Gemini qua BE: tìm WC quanh địa chỉ, mỗi item kèm tọa độ.
      const job = await toiletApi.aiScanAndWait(q, undefined, undefined, 10, {
        intervalMs: 2000,
        onTick: (ms) => {
          if (aliveRef.current)
            setSearchStatus(
              `Đang tìm kiếm WC trong khu vực ${q}… (${Math.round(ms / 1000)}s)`,
            );
        },
        cancelled: () => !aliveRef.current,
      });
      if (!aliveRef.current) return;
      if (job.status === "failed") {
        setSearched(true);
        setItems([]);
        setError(job.error || "Tìm WC thất bại. Thử lại.");
        return;
      }
      setItems(job.items ?? []);
      setSearched(true);
      if ((job.items ?? []).length === 0) {
        setError("Gemini không tìm thấy WC nào quanh địa chỉ này.");
      }
    } catch (e) {
      if (!aliveRef.current) return;
      setSearched(true);
      setItems([]);
      setError(
        (e as Error)?.message === "timeout"
          ? "Tìm WC quá lâu, thử lại sau."
          : "Tìm WC thất bại. Kiểm tra mạng/BE rồi thử lại.",
      );
    } finally {
      aliveRef.current = false;
      setLoading(false);
      setSearchStatus(null);
    }
  };

  return (
    <BottomSheet
      ref={ref}
      index={-1}
      snapPoints={snapPoints}
      enablePanDownToClose
      keyboardBehavior="interactive"
      android_keyboardInputMode="adjustResize"
      onClose={() => {
        aliveRef.current = false;
        onClose();
      }}
      onChange={(idx) => {
        if (idx < 0) aliveRef.current = false;
      }}
      backgroundStyle={styles.sheetBg}
      handleIndicatorStyle={styles.sheetHandle}
    >
      <BottomSheetFlatList
        data={items}
        keyExtractor={(it, i) => `${it.id ?? it.name ?? "wc"}-${i}`}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.listPad,
          {
            // + nav: sheet trượt tới đáy màn, BottomNav overlay che đáy.
            paddingBottom:
              spacing.xl + BOTTOM_NAV_HEIGHT + Math.max(insets.bottom, 8),
          },
        ]}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.head}>
              <ToiletGlyph size={28} />
              <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
                Tìm WC theo địa chỉ
              </Text>
            </View>

            <View style={[styles.inputRow, inputFocused && styles.inputRowFocused]}>
              <SearchGlyph size={18} color={colors.primary} />
              <BottomSheetTextInput
                style={styles.input}
                placeholder="VD: Chợ Bến Thành, Quận 1"
                placeholderTextColor={colors.muted}
                value={address}
                onChangeText={setAddress}
                returnKeyType="search"
                maxLength={ADDRESS_SEARCH_MAX}
                onSubmitEditing={() => search()}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
              />
            </View>

            {/* Chưa tìm: gợi ý chạm-nhanh thay vì ô trống. */}
            {!searched && !loading && (
              <View style={styles.suggest}>
                <Text style={styles.suggestTitle}>Thử ngay ✨</Text>
                <View style={styles.suggestChips}>
                  {["Chợ Bến Thành", "Phố Nguyễn Huệ", "Bến xe Miền Đông"].map((s) => (
                    <TouchableOpacity
                      key={s}
                      style={styles.suggestChip}
                      onPress={() => search(s)}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.suggestChipText} numberOfLines={1}>{s}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            <TouchableOpacity
              onPress={() => search()}
              activeOpacity={0.85}
              style={[styles.find, loading && styles.findOff]}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color={colors.surface} />
              ) : (
                <Text style={styles.findText}>✨ Tìm WC bằng AI</Text>
              )}
            </TouchableOpacity>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.error}>⚠️ {error}</Text>
                <TouchableOpacity
                  onPress={() => search()}
                  style={styles.retryBtn}
                  activeOpacity={0.85}
                >
                  <Text style={styles.retryText}>Thử lại</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {searched && !loading && !error && items.length > 0 && (
              <Text style={styles.count}>
                ✨ Tìm thấy {items.length} WC — chạm để xem trên bản đồ
              </Text>
            )}

            {loading && (
              <Text style={styles.scanning}>
                {searchStatus ?? "🧹 AI đang quét quanh địa chỉ này..."}
              </Text>
            )}

            {searched && !loading && !error && items.length === 0 && (
              <Text style={styles.empty}>
                Chưa có kết quả. Thử địa chỉ chi tiết hơn.
              </Text>
            )}
          </View>
        }
        renderItem={({ item, index }) => {
          const target = parseAddressCoords(item);
          return (
            <TouchableOpacity
              style={[styles.item, !target && styles.itemNoCoords]}
              activeOpacity={0.7}
              disabled={!target}
              onPress={() => target && onPick(target)}
            >
              <View style={styles.itemHead}>
                <View style={styles.rank}>
                  <Text style={styles.rankText}>{index + 1}</Text>
                </View>
                <Text style={styles.name} numberOfLines={2}>
                  {item.name ?? "WC"}
                </Text>
              </View>
              {!!item.address && (
                <Text style={styles.line} numberOfLines={3}>
                  📍 {item.address}
                </Text>
              )}
              {!!item.opening_hours && (
                <Text style={styles.line} numberOfLines={2}>
                  🕐 {item.opening_hours}
                </Text>
              )}
              {!!item.description && (
                <Text style={styles.line} numberOfLines={4}>
                  📝 {item.description}
                </Text>
              )}
              {target ? (
                <View style={styles.goPill}>
                  <Text style={styles.go}>🗺️ Xem trên bản đồ</Text>
                </View>
              ) : (
                <Text style={styles.noCoords}>Chưa có tọa độ</Text>
              )}
            </TouchableOpacity>
          );
        }}
      />
    </BottomSheet>
  );
});

const styles = StyleSheet.create({
  sheetBg: {
    backgroundColor: colors.surface,
    borderTopWidth: 3,
    borderTopColor: colors.aqua,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  sheetHandle: {
    backgroundColor: colors.aqua,
    width: 48,
    height: 5,
  },
  listPad: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  header: { gap: spacing.md, paddingBottom: spacing.sm },
  head: { flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 },
  title: { flex: 1, minWidth: 0, flexShrink: 1, fontSize: 18, lineHeight: 24, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
    borderRadius: 16,
    paddingHorizontal: spacing.lg,
    minHeight: 52,
    minWidth: 0,
  },
  // Focus ring: viền teal đậm + nền trắng để user biết đang gõ ô này.
  inputRowFocused: {
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  input: {
    includeFontPadding: false,
    textAlignVertical: "center",
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.ink,
    paddingVertical: spacing.md,
  },
  // Gợi ý chạm-nhanh: không để sheet trống khi mới mở.
  suggest: { gap: 8 },
  suggestTitle: { fontSize: 14, lineHeight: 20, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink },
  suggestChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  suggestChip: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua30,
    borderRadius: 999,
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: "center",
    maxWidth: "100%",
  },
  suggestChipText: { fontSize: 14, lineHeight: 20, fontFamily: fonts.semiBold, color: colors.primaryDark },
  find: {
    backgroundColor: colors.primaryDark,
    borderRadius: 999,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: outline.white65,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  findOff: { opacity: 0.7 },
  findText: {includeFontPadding: false, textAlignVertical: "center", textAlign: "center", color: colors.surface, fontWeight: "700", fontFamily: fonts.bold, fontSize: 15, lineHeight: 20 },
  errorBox: {
    backgroundColor: colors.roseBg,
    borderWidth: 1,
    borderColor: outline.danger45,
    borderRadius: 16,
    padding: 12,
    gap: 8,
  },
  error: { color: colors.error, fontSize: 14, lineHeight: 20, fontFamily: fonts.semiBold, textAlign: "center" },
  retryBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: outline.danger50,
    borderRadius: 999,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  retryText: {
    color: colors.error,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  count: {includeFontPadding: false, textAlignVertical: "center", color: colors.primaryDark, fontSize: 14, lineHeight: 20, fontWeight: "700", fontFamily: fonts.bold },
  scanning: { color: colors.body, fontSize: 14, lineHeight: 20, fontFamily: fonts.regular, textAlign: "center" },
  empty: { color: colors.body, fontSize: 14, lineHeight: 20, textAlign: "center" },
  item: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: spacing.lg,
    gap: 8,
    minWidth: 0,
    shadowColor: colors.primaryDark,
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  itemNoCoords: { opacity: 0.7 },
  itemHead: { flexDirection: "row", alignItems: "center", gap: 12, minWidth: 0 },
  // Huy hiệu thứ hạng: kem vàng để tách khỏi chip aqua + pill teal.
  rank: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.amberBg,
    borderWidth: 1,
    borderColor: colors.amberLine,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  rankText: {includeFontPadding: false, textAlignVertical: "center", fontSize: 14, lineHeight: 18, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.amber },
  name: {includeFontPadding: false, textAlignVertical: "center", fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink, fontSize: 15, lineHeight: 22, flexShrink: 1, flex: 1, minWidth: 0 },
  line: {includeFontPadding: false, color: colors.body, fontSize: 14, flexShrink: 1, lineHeight: 20 },
  goPill: {
    marginTop: 4,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua35,
    borderRadius: 999,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  go: {includeFontPadding: false, textAlignVertical: "center", color: colors.primaryDark, fontSize: 14, lineHeight: 20, fontWeight: "700", fontFamily: fonts.bold },
  noCoords: {includeFontPadding: false, textAlignVertical: "center", color: colors.body, fontSize: 12, lineHeight: 16, marginTop: 8 },
});
