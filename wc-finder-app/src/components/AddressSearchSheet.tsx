import { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import {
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
import { searchAddress, resolveHit, type GeocodeHit } from "../services/geocode";
import { ADDRESS_SEARCH_MAX } from "../utils/validation";
import { colors, fonts, outline, spacing } from "../theme";
import { ArtButton } from "./ArtButton";
import { ArtIcon } from "./ArtIcon";
import { GpsGlyph } from "./icons";

export interface AddressPick {
  latitude: number;
  longitude: number;
  id?: string | null;
  name?: string | null;
}

// Sheet tìm WC theo địa chỉ: Gorhom BottomSheet như FilterSheet —
// nằm trong màn bản đồ, vuốt xuống để đóng.
export const AddressSearchSheet = forwardRef<
  BottomSheet,
  {
    onClose: () => void;
    onPick: (pick: AddressPick) => void;
    // Ưu tiên kết quả gần vùng đang xem.
    bias?: { latitude: number; longitude: number } | null;
    // Báo Home ẩn thanh tìm kiếm phía trên khi sheet mở (tránh 2 ô search).
    onOpenChange?: (open: boolean) => void;
  }
>(function AddressSearchSheet(
  { onClose, onPick, bias, onOpenChange },
  ref,
) {
  const snapPoints = useMemo(() => ["85%"], []);
  const insets = useSafeAreaInsets();
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<GeocodeHit[]>([]);
  const [searched, setSearched] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const requestSeq = useRef(0);
  // Goong chỉ trả toạ độ ở place detail, không có trong autocomplete -> phải
  // resolve ngay lúc chạm. Giữ place_id đang resolve để hàng đó hiện trạng thái.
  const [resolving, setResolving] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      requestSeq.current += 1;
    };
  }, []);

  const pick = async (item: GeocodeHit) => {
    if (resolving) return;
    setResolving(item.placeId);
    const coords = await resolveHit(item);
    setResolving(null);
    if (!coords) {
      setError(
        "Không xác định được vị trí địa chỉ này. Thử gợi ý khác hoặc nhập chi tiết hơn.",
      );
      return;
    }
    onPick({
      latitude: coords.latitude,
      longitude: coords.longitude,
      name: item.full,
    });
  };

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
    const seq = ++requestSeq.current;
    setError(null);
    setResolving(null);
    setResults([]);
    setSearched(false);
    setLoading(true);
    try {
      const hits = await searchAddress(q, bias ?? null);
      if (seq !== requestSeq.current) return;
      setResults(hits);
      setSearched(true);
      if (hits.length === 0) {
        setError("Không tìm thấy địa chỉ phù hợp. Thử địa chỉ chi tiết hơn.");
      }
    } catch {
      if (seq !== requestSeq.current) return;
      setResults([]);
      setSearched(true);
      setError("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.");
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  };

  return (
    <BottomSheet
      ref={ref}
      index={-1}
      snapPoints={snapPoints}
      // Chừa status bar khi bàn phím đẩy sheet lên: trước đây tiêu đề
      // trượt lên đè đồng hồ máy.
      topInset={insets.top}
      enablePanDownToClose
      keyboardBehavior="interactive"
      android_keyboardInputMode="adjustResize"
      onClose={() => {
        requestSeq.current += 1;
        onOpenChange?.(false);
        onClose();
      }}
      onChange={(idx) => {
        if (idx < 0) requestSeq.current += 1;
        onOpenChange?.(idx >= 0);
      }}
      backgroundStyle={styles.sheetBg}
      handleIndicatorStyle={styles.sheetHandle}
    >
      <BottomSheetFlatList
        data={results}
        keyExtractor={(h, i) => `${h.placeId || h.full}-${i}`}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.listPad,
          {
            paddingBottom:
              spacing.xl + Math.max(insets.bottom, 8),
          },
        ]}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.head}>
              <ArtIcon name="toilet" size={30} />
              <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
                Tìm WC theo địa chỉ
              </Text>
            </View>

            <View style={[styles.inputRow, inputFocused && styles.inputRowFocused]}>
              <ArtIcon name="search" size={22} />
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
                <Text style={styles.suggestTitle}>Thử ngay</Text>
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

            <ArtButton
              art={loading ? "addressFindBusy" : "addressFind"}
              onPress={() => search()}
              disabled={loading}
              accessibilityLabel="Tìm địa chỉ"
              fluid
            />

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.error}>{error}</Text>
                <ArtButton
                  art="addressRetry"
                  onPress={() => search()}
                  accessibilityLabel="Thử lại"
                />
              </View>
            ) : null}

            {searched && !loading && !error && results.length > 0 && (
              <Text style={styles.count}>
                Tìm thấy {results.length} địa chỉ — chạm để xem trên bản đồ
              </Text>
            )}

            {loading && (
              <Text style={styles.searching}>Đang tìm địa chỉ...</Text>
            )}
          </View>
        }
        renderItem={({ item, index }) => (
          <TouchableOpacity
            style={styles.item}
            activeOpacity={0.7}
            disabled={resolving !== null}
            onPress={() => pick(item)}
          >
            <View style={styles.itemHead}>
              <View style={styles.rank}>
                <Text style={styles.rankText}>{index + 1}</Text>
              </View>
              <Text style={styles.name} numberOfLines={2}>
                {item.label || item.full}
              </Text>
            </View>
            <View style={styles.lineRow}>
              <GpsGlyph size={14} color={colors.body} />
              <Text style={styles.line} numberOfLines={3}>
                {item.full}
              </Text>
            </View>
            <View style={styles.goPill}>
              <Text style={styles.go}>
                {resolving === item.placeId
                  ? "Đang xác định vị trí..."
                  : "Xem trên bản đồ"}
              </Text>
            </View>
          </TouchableOpacity>
        )}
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
  suggestChipText: { fontSize: 14, lineHeight: 20, fontFamily: fonts.semiBold, color: colors.primaryDeep },
  errorBox: {
    backgroundColor: colors.roseBg,
    borderWidth: 1,
    borderColor: outline.danger45,
    borderRadius: 16,
    padding: 12,
    gap: 8,
  },
  error: { color: colors.errorText, fontSize: 14, lineHeight: 20, fontFamily: fonts.semiBold, textAlign: "center" },
  count: {includeFontPadding: false, textAlignVertical: "center", color: colors.primaryDark, fontSize: 14, lineHeight: 20, fontWeight: "700", fontFamily: fonts.bold },
  searching: { color: colors.body, fontSize: 14, lineHeight: 20, fontFamily: fonts.regular, textAlign: "center" },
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
  lineRow: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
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
});
