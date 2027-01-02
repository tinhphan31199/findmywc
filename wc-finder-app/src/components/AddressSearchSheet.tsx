import {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import BottomSheet, {
  BottomSheetFlatList,
  BottomSheetTextInput,
} from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { searchAddress, resolveHit, type GeocodeHit } from "../services/geocode";
import { ADDRESS_SEARCH_MAX } from "../utils/validation";
import { colors, fonts, outline, radius, shadow, spacing } from "../theme";
import { ArtIcon } from "./ArtIcon";
import { AiSparkIcon } from "./AiSparkIcon";
import { CloseGlyph, GpsGlyph } from "./icons";

export interface AddressPick {
  latitude: number;
  longitude: number;
  id?: string | null;
  name?: string | null;
}

const ADDRESS_SUGGESTIONS = [
  "Chợ Bến Thành",
  "Phố Nguyễn Huệ",
  "Bến xe Miền Đông",
];

// Sheet tìm WC theo địa chỉ: cùng ngôn ngữ UI với AiSearchSheet — sheet co
// theo nội dung, header có nút đóng, CTA chính dựng native (không dùng ảnh
// nút có chữ đúc sẵn để nhãn luôn khớp hành động).
export const AddressSearchSheet = forwardRef<
  BottomSheet,
  {
    onClose: () => void;
    onPick: (pick: AddressPick) => void;
    // Ưu tiên kết quả gần vùng đang xem.
    bias?: { latitude: number; longitude: number } | null;
    // Báo Home ẩn thanh tìm kiếm phía trên khi sheet mở (tránh 2 ô search).
    onOpenChange?: (open: boolean) => void;
    onOpenAi?: () => void;
  }
>(function AddressSearchSheet(
  { onClose, onPick, bias, onOpenChange, onOpenAi },
  ref,
) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const maxDynamicContentSize = useMemo(
    () => Math.round((windowHeight - insets.top) * 0.85),
    [windowHeight, insets.top],
  );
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
  const [failedPick, setFailedPick] = useState<GeocodeHit | null>(null);

  const emptyQuery = address.trim().length === 0;
  const canSearch = !emptyQuery && !loading && resolving === null;

  const resetSheet = useCallback(() => {
    requestSeq.current += 1;
    setAddress("");
    setError(null);
    setResults([]);
    setSearched(false);
    setLoading(false);
    setResolving(null);
    setFailedPick(null);
  }, []);

  useEffect(() => {
    return () => {
      requestSeq.current += 1;
    };
  }, []);

  const closeSheet = useCallback(() => {
    requestSeq.current += 1;
    onClose();
  }, [onClose]);

  const clearQuery = resetSheet;

  const pick = async (item: GeocodeHit) => {
    if (resolving) return;
    const seq = ++requestSeq.current;
    setResolving(item.placeId);
    setError(null);
    setFailedPick(null);
    let coords: Awaited<ReturnType<typeof resolveHit>> = null;
    try {
      coords = await resolveHit(item);
    } catch {
      coords = null;
    }
    if (seq !== requestSeq.current) return;
    setResolving(null);
    if (!coords) {
      setFailedPick(item);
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
    setFailedPick(null);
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
      enableDynamicSizing
      maxDynamicContentSize={maxDynamicContentSize}
      // Chừa status bar khi bàn phím đẩy sheet lên: trước đây tiêu đề
      // trượt lên đè đồng hồ máy.
      topInset={insets.top}
      enablePanDownToClose
      keyboardBehavior="interactive"
      android_keyboardInputMode="adjustResize"
      onClose={() => {
        resetSheet();
        onOpenChange?.(false);
        onClose();
      }}
      onChange={(idx) => {
        if (idx < 0) resetSheet();
        onOpenChange?.(idx >= 0);
      }}
      backgroundStyle={styles.sheetBg}
      handleIndicatorStyle={styles.sheetHandle}
    >
      <BottomSheetFlatList
        data={results}
        keyExtractor={(h, i) => `${h.placeId || h.full}-${i}`}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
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
              <View style={styles.headBadge}>
                <ArtIcon name="toilet" size={28} />
              </View>
              <View style={styles.headCopy}>
                <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
                  Tìm WC theo địa chỉ
                </Text>
                <Text style={styles.subtitle}>
                  Xem WC quanh khu vực bạn chọn.
                </Text>
              </View>
              <TouchableOpacity
                onPress={closeSheet}
                style={styles.closeBtn}
                hitSlop={8}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Đóng tìm kiếm theo địa chỉ"
              >
                <CloseGlyph size={20} color={colors.body} />
              </TouchableOpacity>
            </View>

            <View style={styles.inputBlock}>
              <Text style={styles.inputLabel}>
                Bạn muốn tìm WC quanh khu vực nào?
              </Text>
              <View
                style={[
                  styles.inputRow,
                  !emptyQuery && !loading && styles.inputRowAction,
                  inputFocused && styles.inputRowFocused,
                ]}
              >
                <ArtIcon name="search" size={22} />
                <BottomSheetTextInput
                  style={styles.input}
                  placeholder="VD: Chợ Bến Thành, Quận 1"
                  placeholderTextColor={colors.body}
                  value={address}
                  onChangeText={(text) => {
                    if (resolving) {
                      requestSeq.current += 1;
                      setResolving(null);
                    }
                    setAddress(text);
                    setFailedPick(null);
                    if (error) setError(null);
                  }}
                  returnKeyType="search"
                  maxLength={ADDRESS_SEARCH_MAX}
                  onSubmitEditing={() => void search()}
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => setInputFocused(false)}
                  accessibilityLabel="Địa chỉ cần tìm"
                />
                {!emptyQuery && !loading ? (
                  <TouchableOpacity
                    style={styles.clearBtn}
                    onPress={clearQuery}
                    hitSlop={6}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel="Xóa địa chỉ"
                  >
                    <CloseGlyph size={16} color={colors.body} />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            <TouchableOpacity
              onPress={() => void search()}
              disabled={!canSearch}
              activeOpacity={0.85}
              style={[
                styles.primaryBtn,
                emptyQuery && !loading && styles.primaryBtnOff,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Tìm WC theo địa chỉ"
              accessibilityState={{ disabled: !canSearch, busy: loading }}
            >
              {loading ? (
                <View style={styles.primaryBtnRow}>
                  <ActivityIndicator size="small" color={colors.surface} />
                  <Text style={styles.primaryBtnText}>Đang tìm…</Text>
                </View>
              ) : (
                <Text
                  style={[
                    styles.primaryBtnText,
                    emptyQuery && styles.primaryBtnTextOff,
                  ]}
                >
                  Tìm địa chỉ
                </Text>
              )}
            </TouchableOpacity>

            {onOpenAi ? (
              <TouchableOpacity
                onPress={onOpenAi}
                style={[styles.ghostBtn, styles.aiBtn]}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Tìm WC bằng AI"
              >
                <AiSparkIcon size={16} />
                <Text style={styles.ghostBtnText}>Tìm bằng AI</Text>
              </TouchableOpacity>
            ) : null}

            {/* Chưa tìm: gợi ý chạm-nhanh thay vì ô trống. */}
            {!searched && !loading && !error ? (
              <View style={styles.suggest}>
                <Text style={styles.suggestTitle}>Gợi ý nhanh</Text>
                <View style={styles.suggestGrid}>
                  {ADDRESS_SUGGESTIONS.map((s) => (
                    <TouchableOpacity
                      key={s}
                      style={styles.suggestChip}
                      onPress={() => void search(s)}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel={`Tìm: ${s}`}
                    >
                      <GpsGlyph size={16} color={colors.primaryDeep} />
                      <Text style={styles.suggestChipText} numberOfLines={2}>
                        {s}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : null}

            {error ? (
              <View style={styles.errorBox} accessibilityLiveRegion="polite">
                <View style={styles.errorIcon}>
                  <ArtIcon name="close" size={22} />
                </View>
                <Text style={styles.error}>{error}</Text>
                {!loading && !emptyQuery && (failedPick || searched) ? (
                  <TouchableOpacity
                    onPress={() => {
                      if (failedPick) void pick(failedPick);
                      else void search();
                    }}
                    style={styles.ghostBtn}
                    activeOpacity={0.8}
                    disabled={resolving !== null}
                    accessibilityRole="button"
                    accessibilityLabel="Thử lại tìm địa chỉ"
                  >
                    <Text style={styles.ghostBtnText}>Thử lại</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}

            {searched && !loading && !error && results.length > 0 ? (
              <Text style={styles.count} accessibilityLiveRegion="polite">
                Tìm thấy {results.length} địa chỉ — chạm để xem trên bản đồ
              </Text>
            ) : null}
          </View>
        }
        renderItem={({ item, index }) => {
          const resolvingThis = resolving === item.placeId;
          return (
            <TouchableOpacity
              style={styles.item}
              activeOpacity={0.75}
              disabled={resolving !== null}
              onPress={() => void pick(item)}
              accessibilityRole="button"
              accessibilityState={{
                disabled: resolving !== null,
                busy: resolvingThis,
              }}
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
                {resolvingThis ? (
                  <ActivityIndicator size="small" color={colors.primaryDark} />
                ) : null}
                <Text style={styles.go}>
                  {resolvingThis
                    ? "Đang xác định vị trí..."
                    : "Xem trên bản đồ"}
                </Text>
              </View>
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
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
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
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minWidth: 0,
  },
  headBadge: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua25,
    flexShrink: 0,
  },
  headCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  subtitle: {
    includeFontPadding: false,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    flexShrink: 0,
  },
  inputBlock: { gap: spacing.sm },
  inputLabel: {
    includeFontPadding: false,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
    borderRadius: radius.card,
    paddingLeft: spacing.md,
    paddingRight: spacing.md,
    minHeight: 56,
    minWidth: 0,
  },
  inputRowAction: { paddingRight: spacing.xs },
  inputRowFocused: {
    borderColor: colors.primaryDark,
    backgroundColor: colors.surface,
  },
  input: {
    includeFontPadding: false,
    textAlignVertical: "center",
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.medium,
    color: colors.ink,
    paddingVertical: spacing.md,
  },
  clearBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua30,
    flexShrink: 0,
  },
  primaryBtn: {
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    backgroundColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
    ...shadow.pop,
  },
  primaryBtnOff: {
    backgroundColor: colors.surfaceTint,
    borderColor: colors.line,
    shadowOpacity: 0,
    elevation: 0,
  },
  primaryBtnRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  primaryBtnText: {
    includeFontPadding: false,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.bold,
    color: colors.surface,
  },
  primaryBtnTextOff: { color: colors.body },
  ghostBtn: {
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  ghostBtnText: {
    includeFontPadding: false,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
  aiBtn: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  suggest: { gap: spacing.sm },
  suggestTitle: {
    includeFontPadding: false,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.ink,
  },
  suggestGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  suggestChip: {
    width: "48%",
    flexGrow: 1,
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.input,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  suggestChipText: {
    flex: 1,
    minWidth: 0,
    includeFontPadding: false,
    fontSize: 13,
    lineHeight: 17,
    fontFamily: fonts.semiBold,
    color: colors.primaryDeep,
  },
  errorBox: {
    backgroundColor: colors.roseBg,
    borderWidth: 1,
    borderColor: outline.danger45,
    borderRadius: radius.input,
    padding: spacing.lg,
    gap: spacing.sm,
    alignItems: "center",
  },
  errorIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: outline.danger40,
  },
  error: {
    color: colors.errorText,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.bold,
    textAlign: "center",
  },
  count: {
    includeFontPadding: false,
    color: colors.primaryDark,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  item: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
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
  rankText: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.amber,
  },
  name: {
    includeFontPadding: false,
    textAlignVertical: "center",
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
    fontSize: 15,
    lineHeight: 22,
    flexShrink: 1,
    flex: 1,
    minWidth: 0,
  },
  line: {
    includeFontPadding: false,
    color: colors.body,
    fontSize: 14,
    flexShrink: 1,
    lineHeight: 20,
  },
  lineRow: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  goPill: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    borderRadius: radius.pill,
    minHeight: 44,
  },
  go: {
    includeFontPadding: false,
    textAlignVertical: "center",
    color: colors.primaryDark,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
});
