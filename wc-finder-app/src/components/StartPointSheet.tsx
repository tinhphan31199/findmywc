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
import { resolveHit, searchAddress, type GeocodeHit } from "../services/geocode";
import { useMapStore } from "../stores/mapStore";
import { colors, fonts, outline, radius, spacing } from "../theme";
import { ArtIcon } from "./ArtIcon";
import { CloseGlyph, GpsGlyph } from "./icons";

// Sheet chọn điểm đi khi GPS tắt: cùng format với AiSearchSheet /
// AddressSearchSheet — sheet co theo nội dung, header badge + nút đóng,
// CTA dựng native.
export const StartPointSheet = forwardRef<
  BottomSheet,
  {
    onDone: () => void;
    onOpenChange?: (open: boolean) => void;
  }
>(function StartPointSheet({ onDone, onOpenChange }, ref) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const maxDynamicContentSize = useMemo(
    () => Math.round((windowHeight - insets.top) * 0.85),
    [windowHeight, insets.top],
  );
  const routeStart = useMapStore((s) => s.routeStart);
  const setRouteStart = useMapStore((s) => s.setRouteStart);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<GeocodeHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  // Goong trả toạ độ ở place detail, không có trong autocomplete -> resolve
  // lúc chạm, báo lỗi rõ nếu không phân giải được.
  const [resolving, setResolving] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [failedPick, setFailedPick] = useState<GeocodeHit | null>(null);
  const [inputFocused, setInputFocused] = useState(false);
  const seqRef = useRef(0);

  const emptyQuery = query.trim().length === 0;

  const resetSheet = useCallback(() => {
    seqRef.current += 1;
    setQuery("");
    setHits([]);
    setLoading(false);
    setSearched(false);
    setResolving(null);
    setPickError(null);
    setFailedPick(null);
  }, []);

  const runSearch = useCallback(async (q: string, seq: number) => {
    const st = useMapStore.getState();
    const bias = st.userLocation ?? st.center;
    try {
      const list = await searchAddress(q, bias);
      if (seqRef.current !== seq) return;
      setHits(list);
      setSearched(true);
    } catch {
      if (seqRef.current !== seq) return;
      setHits([]);
      setSearched(true);
      setPickError("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.");
    } finally {
      if (seqRef.current === seq) setLoading(false);
    }
  }, []);

  // Gõ địa chỉ -> gợi ý địa chỉ qua BE/Goong (debounce 500ms, bỏ kết quả cũ).
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      seqRef.current += 1;
      setHits([]);
      setLoading(false);
      setSearched(false);
      setPickError(null);
      setFailedPick(null);
      return;
    }
    const seq = ++seqRef.current;
    setLoading(true);
    setSearched(false);
    setPickError(null);
    setFailedPick(null);
    const timer = setTimeout(() => {
      void runSearch(q, seq);
    }, 500);
    return () => clearTimeout(timer);
  }, [query, runSearch]);

  const clearQuery = useCallback(() => {
    seqRef.current += 1;
    setQuery("");
    setHits([]);
    setLoading(false);
    setSearched(false);
    setPickError(null);
    setFailedPick(null);
  }, []);

  const retrySearch = () => {
    const q = query.trim();
    if (q.length < 2) return;
    const seq = ++seqRef.current;
    setResolving(null);
    setPickError(null);
    setFailedPick(null);
    setSearched(false);
    setLoading(true);
    void runSearch(q, seq);
  };

  const pick = async (h: GeocodeHit) => {
    if (resolving) return;
    const seq = ++seqRef.current;
    setResolving(h.placeId);
    setPickError(null);
    setFailedPick(null);
    let coords: Awaited<ReturnType<typeof resolveHit>> = null;
    try {
      coords = await resolveHit(h);
    } catch {
      coords = null;
    }
    if (seq !== seqRef.current) return;
    setResolving(null);
    if (!coords) {
      setFailedPick(h);
      setPickError(
        "Không xác định được vị trí địa chỉ này — thử gợi ý khác hoặc nhập số nhà, đường, quận.",
      );
      return;
    }
    setRouteStart({
      latitude: coords.latitude,
      longitude: coords.longitude,
      label: h.label,
    });
    seqRef.current += 1;
    setQuery("");
    setHits([]);
    setSearched(false);
    setPickError(null);
    setFailedPick(null);
    setLoading(false);
    onDone();
  };

  const clearStart = () => {
    setRouteStart(null);
    onDone();
  };

  return (
    <BottomSheet
      ref={ref}
      index={-1}
      enableDynamicSizing
      maxDynamicContentSize={maxDynamicContentSize}
      topInset={insets.top}
      enablePanDownToClose
      onClose={() => {
        resetSheet();
        onOpenChange?.(false);
      }}
      onChange={(idx) => {
        if (idx < 0) resetSheet();
        onOpenChange?.(idx >= 0);
      }}
      keyboardBehavior="interactive"
      android_keyboardInputMode="adjustResize"
      backgroundStyle={styles.sheetBg}
      handleIndicatorStyle={styles.sheetHandle}
    >
      <BottomSheetFlatList
        data={hits}
        keyExtractor={(h, i) => `${h.placeId}-${i}`}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.listPad,
          { paddingBottom: spacing.xl + Math.max(insets.bottom, 8) },
        ]}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.head}>
              <View style={styles.headBadge}>
                <ArtIcon name="pin" size={28} />
              </View>
              <View style={styles.headCopy}>
                <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
                  Điểm đi
                </Text>
                <Text style={styles.subtitle}>
                  Chọn địa chỉ làm điểm xuất phát.
                </Text>
              </View>
              <TouchableOpacity
                onPress={onDone}
                style={styles.closeBtn}
                hitSlop={8}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Đóng chọn điểm đi"
              >
                <CloseGlyph size={20} color={colors.body} />
              </TouchableOpacity>
            </View>

            {routeStart ? (
              <View style={styles.currentRow}>
                <Text style={styles.currentText} numberOfLines={1}>
                  Đang đi từ: {routeStart.label}
                </Text>
                <TouchableOpacity
                  onPress={clearStart}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Xóa điểm đi"
                >
                  <Text style={styles.currentClear}>Xóa</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <View style={styles.inputBlock}>
              <Text style={styles.inputLabel}>Nhập địa chỉ điểm đi</Text>
              <View
                style={[
                  styles.inputRow,
                  !emptyQuery && styles.inputRowAction,
                  inputFocused && styles.inputRowFocused,
                ]}
              >
                <ArtIcon name="search" size={22} />
                <BottomSheetTextInput
                  style={styles.input}
                  placeholder="VD: Chợ Bến Thành, Quận 1"
                  placeholderTextColor={colors.body}
                  value={query}
                  onChangeText={setQuery}
                  returnKeyType="search"
                  maxLength={120}
                  autoFocus={false}
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => setInputFocused(false)}
                  accessibilityLabel="Địa chỉ điểm đi"
                />
                {!emptyQuery ? (
                  <TouchableOpacity
                    style={styles.clearBtn}
                    onPress={clearQuery}
                    hitSlop={6}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel="Xóa địa chỉ điểm đi"
                  >
                    <CloseGlyph size={16} color={colors.body} />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            {loading ? (
              <View style={styles.statusRow}>
                <ActivityIndicator size="small" color={colors.primaryDark} />
                <Text style={styles.statusText}>Đang tìm địa chỉ…</Text>
              </View>
            ) : null}

            {searched && !loading && hits.length === 0 && !pickError ? (
              <View style={styles.errorBox} accessibilityLiveRegion="polite">
                <View style={styles.errorIcon}>
                  <ArtIcon name="close" size={22} />
                </View>
                <Text style={styles.error}>
                  Không tìm thấy địa chỉ — thử chi tiết hơn (số nhà, đường, quận).
                </Text>
                <TouchableOpacity
                  onPress={retrySearch}
                  style={styles.ghostBtn}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Thử lại tìm địa chỉ điểm đi"
                >
                  <Text style={styles.ghostBtnText}>Thử lại</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {pickError ? (
              <View style={styles.errorBox} accessibilityLiveRegion="polite">
                <View style={styles.errorIcon}>
                  <ArtIcon name="close" size={22} />
                </View>
                <Text style={styles.error}>{pickError}</Text>
                {!loading && (failedPick || searched) ? (
                  <TouchableOpacity
                    onPress={() => {
                      if (failedPick) void pick(failedPick);
                      else retrySearch();
                    }}
                    style={styles.ghostBtn}
                    activeOpacity={0.8}
                    disabled={resolving !== null}
                    accessibilityRole="button"
                    accessibilityLabel="Thử lại tìm địa chỉ điểm đi"
                  >
                    <Text style={styles.ghostBtnText}>Thử lại</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}

            {!loading && hits.length > 0 ? (
              <Text style={styles.count} accessibilityLiveRegion="polite">
                Tìm thấy {hits.length} địa chỉ — chạm để chọn điểm đi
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
              accessibilityLabel={`Chọn điểm đi ${item.full}`}
            >
              <View style={styles.itemHead}>
                <View style={styles.rank}>
                  <Text style={styles.rankText}>{index + 1}</Text>
                </View>
                <Text style={styles.name} numberOfLines={2}>
                  {item.label || item.full}
                </Text>
              </View>
              {item.full && item.full !== item.label ? (
                <View style={styles.lineRow}>
                  <GpsGlyph size={14} color={colors.body} />
                  <Text style={styles.line} numberOfLines={3}>
                    {item.full}
                  </Text>
                </View>
              ) : null}
              <View style={styles.goPill}>
                {resolvingThis ? (
                  <ActivityIndicator size="small" color={colors.primaryDark} />
                ) : null}
                <Text style={styles.go}>
                  {resolvingThis ? "Đang xác định vị trí..." : "Chọn điểm này"}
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
  currentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua30,
    borderRadius: radius.input,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  currentText: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    color: colors.primaryDeep,
  },
  currentClear: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.errorText,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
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
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: 4,
  },
  statusText: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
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
