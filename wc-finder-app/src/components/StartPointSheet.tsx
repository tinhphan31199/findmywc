import { forwardRef, useEffect, useRef, useState } from "react";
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
import { searchAddress, type GeocodeHit } from "../services/geocode";
import { useMapStore } from "../stores/mapStore";
import { colors, fonts, outline, spacing } from "../theme";
import { XMark } from "./icons";

// Sheet chọn điểm đi khi GPS tắt: gõ địa chỉ -> gợi ý (Nominatim) ->
// chạm là ghim làm origin lộ trình thay cho tâm bản đồ.
export const StartPointSheet = forwardRef<
  BottomSheet,
  {
    onDone: () => void;
    extraBottomPad?: number;
    onOpenChange?: (open: boolean) => void;
  }
>(function StartPointSheet({ onDone, extraBottomPad = 0, onOpenChange }, ref) {
  const insets = useSafeAreaInsets();
  const routeStart = useMapStore((s) => s.routeStart);
  const setRouteStart = useMapStore((s) => s.setRouteStart);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<GeocodeHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const seqRef = useRef(0);

  // Gõ địa chỉ -> Nominatim (debounce 500ms, bỏ kết quả cũ).
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      setLoading(false);
      setSearched(false);
      return;
    }
    const seq = ++seqRef.current;
    setLoading(true);
    setSearched(false);
    const timer = setTimeout(async () => {
      const st = useMapStore.getState();
      const bias = st.userLocation ?? st.center;
      const list = await searchAddress(q, bias);
      if (seqRef.current !== seq) return;
      setHits(list);
      setLoading(false);
      setSearched(true);
    }, 500);
    return () => clearTimeout(timer);
  }, [query]);

  const pick = (h: GeocodeHit) => {
    setRouteStart({
      latitude: h.latitude,
      longitude: h.longitude,
      label: h.label,
    });
    setQuery("");
    setHits([]);
    setSearched(false);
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
      snapPoints={["72%"]}
      enablePanDownToClose
      onChange={(idx) => onOpenChange?.(idx >= 0)}
      keyboardBehavior="interactive"
      android_keyboardInputMode="adjustResize"
      backgroundStyle={styles.sheetBg}
      handleIndicatorStyle={styles.sheetHandle}
    >
      <BottomSheetFlatList
        data={hits}
        keyExtractor={(h, i) => `${h.latitude},${h.longitude}-${i}`}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.listPad,
          // extraBottomPad: Home truyền chiều cao BottomNav overlay để hàng
          // cuối không nằm sau nav; màn Directions (không có nav) để 0.
          { paddingBottom: spacing.xl + insets.bottom + extraBottomPad },
        ]}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.head}>
              <Text style={styles.headPin}>📍</Text>
              <Text style={styles.title} numberOfLines={1}>
                Điểm đi
              </Text>
              <TouchableOpacity
                onPress={onDone}
                hitSlop={12}
                style={styles.close}
                accessibilityLabel="Đóng chọn điểm đi"
              >
                <XMark size={16} color={colors.body} />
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
                  accessibilityLabel="Xóa điểm đi"
                >
                  <Text style={styles.currentClear}>Xóa</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <View style={styles.inputRow}>
              <BottomSheetTextInput
                style={styles.input}
                placeholder="Nhập địa chỉ điểm đi…"
                placeholderTextColor={colors.muted}
                value={query}
                onChangeText={setQuery}
                returnKeyType="search"
                maxLength={120}
                autoFocus={false}
              />
            </View>

            {loading ? (
              <View style={styles.statusRow}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.statusText}>Đang tìm địa chỉ…</Text>
              </View>
            ) : searched && hits.length === 0 ? (
              <Text style={styles.statusText}>
                Không tìm thấy địa chỉ — thử chi tiết hơn (số nhà, đường, quận).
              </Text>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.item}
            activeOpacity={0.7}
            onPress={() => pick(item)}
            accessibilityLabel={`Chọn điểm đi ${item.full}`}
          >
            <Text style={styles.itemPin}>📌</Text>
            <Text style={styles.itemFull} numberOfLines={2}>
              {item.full}
            </Text>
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
    gap: spacing.sm,
  },
  header: { gap: spacing.md, paddingBottom: spacing.sm },
  head: { flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 },
  headPin: { fontSize: 20, lineHeight: 26 },
  title: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  close: {
    minWidth: 44,
    minHeight: 44,
    marginVertical: -8,
    marginRight: -8,
    alignItems: "center",
    justifyContent: "center",
  },
  currentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua30,
    borderRadius: 14,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  currentText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.semiBold,
    color: colors.primaryDark,
  },
  currentClear: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    fontWeight: "700",
    color: colors.error,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceTint,
    borderRadius: 16,
    paddingHorizontal: spacing.lg,
    minHeight: 52,
    minWidth: 0,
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
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 4,
  },
  statusText: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  item: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: spacing.md,
    minHeight: 52,
  },
  itemPin: { fontSize: 16, lineHeight: 22 },
  itemFull: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    color: colors.ink,
  },
});
