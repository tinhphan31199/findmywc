import { forwardRef, useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import BottomSheet, {
  BottomSheetScrollView,
  BottomSheetTextInput,
} from "@gorhom/bottom-sheet";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArtIcon } from "./ArtIcon";
import { PlaceRow } from "./PlaceRow";
import type { RootStackParamList } from "../navigation/types";
import { NOT_READY_MESSAGE } from "../services/DeviceAIService";
import { runAiWcSearch, type AiSearchOutcome } from "../services/aiSearch";
import { useDeviceAI } from "../stores/deviceAi";
import { useHistory } from "../stores/history";
import { useMapStore } from "../stores/mapStore";
import {
  AI_QUERY_MAX,
  AI_SEARCH_EXAMPLES,
  describeCriteria,
  describeIgnoredCriteria,
} from "../utils/aiQuery";
import { colors, fonts, outline, spacing } from "../theme";

type Nav = NativeStackNavigationProp<RootStackParamList>;

// Sheet AI Search — thay chỗ sheet "Tìm WC theo địa chỉ" ở cụm search trên bản đồ.
// SPEC §3.2–§3.4: chỉ hiện ô câu hỏi khi Gemini Nano READY; NOT_READY /
// NOT_SUPPORTED / ERROR hiển thị "AI Search không khả dụng" và không có màn nhập
// prompt. Không có luồng nào gọi Gemini Cloud.
export const AiSearchSheet = forwardRef<
  BottomSheet,
  {
    onClose: () => void;
    // Home ẩn thanh tìm kiếm phía trên khi sheet mở (tránh 2 ô search).
    onOpenChange?: (open: boolean) => void;
    // Lối thoát thủ công khi AI chưa khả dụng: mở lại sheet tìm theo địa chỉ.
    onOpenAddress?: () => void;
  }
>(function AiSearchSheet({ onClose, onOpenChange, onOpenAddress }, ref) {
  const snapPoints = useMemo(() => ["85%"], []);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const status = useDeviceAI((s) => s.status);
  const message = useDeviceAI((s) => s.message);
  const refreshing = useDeviceAI((s) => s.refreshing);
  const refresh = useDeviceAI((s) => s.refresh);
  const reportInferenceFailure = useDeviceAI((s) => s.reportInferenceFailure);
  const userLocation = useMapStore((s) => s.userLocation);
  const center = useMapStore((s) => s.center);

  const [question, setQuestion] = useState("");
  const [running, setRunning] = useState(false);
  const [outcome, setOutcome] = useState<AiSearchOutcome | null>(null);

  // Tọa độ tìm kiếm là vị trí thật người dùng cấp quyền (spec §3.4); chưa có fix
  // GPS thì lấy tâm bản đồ đang xem — không bao giờ dùng tọa độ model tự sinh.
  const origin = userLocation ?? center;
  const ready = status === "READY";
  const canAsk = question.trim().length > 0 && !running;
  const ignoredLabels =
    outcome?.ok && outcome.serverIgnored.length > 0
      ? describeIgnoredCriteria(outcome.serverIgnored)
      : [];

  const ask = useCallback(
    async (preset?: string) => {
      const text = (preset ?? question).trim();
      if (!text || running) return;
      if (preset != null) setQuestion(preset);
      Keyboard.dismiss();
      setRunning(true);
      const result = await runAiWcSearch(text, origin);
      setRunning(false);
      setOutcome(result);
      if (result.ok) {
        useHistory.getState().log("search", `Tìm kiếm "${text}"`);
        return;
      }
      if (result.modelIssue) {
        // Lỗi inference => model có thể không còn AVAILABLE: kiểm tra lại SDK để
        // UI tự khoá (spec §6) thay vì âm thầm thử lại bằng cloud.
        await reportInferenceFailure(result.message);
      }
    },
    [origin, question, reportInferenceFailure, running],
  );

  const openPlace = useCallback(
    (id: string) => {
      onClose();
      navigation.navigate("Detail", { id });
    },
    [navigation, onClose],
  );

  let subtitle: string;
  if (status === "CHECKING") subtitle = "Đang kiểm tra AI trên thiết bị...";
  else if (ready)
    subtitle = userLocation
      ? "Gemini Nano phân tích câu hỏi ngay trên máy bạn."
      : "Kết quả tính từ khu vực đang xem trên bản đồ.";
  else if (status === "ERROR") subtitle = "Chưa kiểm tra được AI trên thiết bị.";
  else subtitle = "AI chưa khả dụng trên thiết bị lúc này.";

  return (
    <BottomSheet
      ref={ref}
      index={-1}
      snapPoints={snapPoints}
      topInset={insets.top}
      enablePanDownToClose
      keyboardBehavior="interactive"
      android_keyboardInputMode="adjustResize"
      backgroundStyle={styles.sheetBg}
      handleIndicatorStyle={styles.sheetHandle}
      onClose={() => {
        onOpenChange?.(false);
        onClose();
      }}
      onChange={(idx) => {
        onOpenChange?.(idx >= 0);
        // Spec §6: mở AI Search là một thời điểm phải kiểm tra lại model.
        if (idx >= 0) void refresh(true);
      }}
    >
      <BottomSheetScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.pad,
          { paddingBottom: spacing.xl + Math.max(insets.bottom, 8) },
        ]}
      >
        <View style={styles.head}>
          <ArtIcon name={ready ? "star" : "lock"} size={30} />
          <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
            Tìm WC bằng AI
          </Text>
        </View>
        <Text style={styles.subtitle}>{subtitle}</Text>

        {status === "CHECKING" ? (
          <View style={styles.checking}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.bodyText}>
              Đang kiểm tra xem thiết bị đã sẵn sàng Gemini Nano chưa...
            </Text>
          </View>
        ) : !ready ? (
          <View style={styles.locked}>
            <Text style={styles.lockedTitle}>AI Search không khả dụng</Text>
            <Text style={styles.lockedBody}>
              {status === "ERROR" && message ? message : NOT_READY_MESSAGE}
            </Text>
            {status === "NOT_READY" ? (
              <Text style={styles.lockedHint}>
                Model AI có thể tự tải xong sau vài phút khi máy có Wi-Fi và đủ
                dung lượng.
              </Text>
            ) : null}
            <View style={styles.lockedActions}>
              <TouchableOpacity
                onPress={() => void refresh(true)}
                disabled={refreshing}
                style={[styles.primaryBtn, refreshing && styles.primaryBtnOff]}
                accessibilityRole="button"
                accessibilityLabel="Kiểm tra lại AI trên thiết bị"
              >
                {refreshing ? (
                  <ActivityIndicator size="small" color={colors.surface} />
                ) : (
                  <Text style={styles.primaryBtnText}>Kiểm tra lại</Text>
                )}
              </TouchableOpacity>
              {onOpenAddress ? (
                <TouchableOpacity
                  onPress={onOpenAddress}
                  style={styles.ghostBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Tìm WC theo địa chỉ"
                >
                  <Text style={styles.ghostBtnText}>Tìm theo địa chỉ</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        ) : (
          <>
            <View style={styles.inputRow}>
              <ArtIcon name="search" size={22} />
              <BottomSheetTextInput
                style={styles.input}
                placeholder="VD: WC sạch, miễn phí, đang mở gần đây"
                placeholderTextColor={colors.muted}
                value={question}
                onChangeText={setQuestion}
                returnKeyType="search"
                maxLength={AI_QUERY_MAX}
                onSubmitEditing={() => void ask()}
                accessibilityLabel="Câu hỏi tìm kiếm bằng AI"
              />
            </View>

            {/* Chưa có kết quả: gợi ý chạm-nhanh thay vì ô trống. */}
            {!outcome && !running ? (
              <View style={styles.suggest}>
                <Text style={styles.suggestTitle}>Thử ngay</Text>
                <View style={styles.suggestChips}>
                  {AI_SEARCH_EXAMPLES.map((s) => (
                    <TouchableOpacity
                      key={s}
                      style={styles.suggestChip}
                      onPress={() => void ask(s)}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={`Tìm: ${s}`}
                    >
                      <Text style={styles.suggestChipText} numberOfLines={1}>
                        {s}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : null}

            <TouchableOpacity
              onPress={() => void ask()}
              disabled={!canAsk}
              style={[styles.primaryBtn, !canAsk && styles.primaryBtnOff]}
              accessibilityRole="button"
              accessibilityLabel="Tìm WC bằng AI"
            >
              {running ? (
                <ActivityIndicator size="small" color={colors.surface} />
              ) : (
                <Text style={styles.primaryBtnText}>Tìm bằng AI</Text>
              )}
            </TouchableOpacity>

            {running ? (
              <Text style={styles.searching}>
                Gemini Nano đang phân tích câu hỏi...
              </Text>
            ) : null}

            {outcome && !running ? (
              outcome.ok ? (
                <>
                  <Text style={styles.count}>
                    {outcome.result.items.length} WC khớp ý bạn
                  </Text>
                  <View style={styles.critRow}>
                    {describeCriteria(outcome.criteria).map((label) => (
                      <View key={label} style={styles.critChip}>
                        <Text style={styles.critText}>{label}</Text>
                      </View>
                    ))}
                  </View>
                  {outcome.ignored.length > 0 ? (
                    <Text style={styles.note}>
                      Model có tự thêm tọa độ — đã bỏ, kết quả tính từ vị trí thật
                      của bạn.
                    </Text>
                  ) : null}
                  {ignoredLabels.length > 0 ? (
                    <Text style={styles.note}>
                      Một số tiêu chí đã được điều chỉnh hoặc bỏ qua:{" "}
                      {ignoredLabels.join(", ")}.
                    </Text>
                  ) : null}
                  {outcome.result.items.length === 0 ? (
                    <View style={styles.empty}>
                      <Text style={styles.emptyTitle}>
                        Không tìm thấy WC khớp
                      </Text>
                      <Text style={styles.emptyBody}>
                        Thử câu hỏi ngắn hơn hoặc bỏ bớt điều kiện nhé.
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.results}>
                      {outcome.result.items.map((t) => (
                        <PlaceRow
                          key={t.id}
                          toilet={t}
                          onOpen={() => openPlace(t.id)}
                        />
                      ))}
                    </View>
                  )}
                </>
              ) : (
                <View style={styles.errorBox}>
                  <Text style={styles.error}>
                    {outcome.stage === "location"
                      ? "Chưa có vị trí của bạn"
                      : "Chưa tìm được bằng AI"}
                  </Text>
                  <Text style={styles.errorDetail}>{outcome.message}</Text>
                  {outcome.stage === "parse" ||
                  outcome.stage === "network" ||
                  outcome.stage === "inference" ? (
                    <TouchableOpacity
                      onPress={() => void ask()}
                      style={styles.ghostBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Thử lại tìm kiếm bằng AI"
                    >
                      <Text style={styles.ghostBtnText}>Thử lại</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              )
            ) : null}
          </>
        )}
      </BottomSheetScrollView>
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
  pad: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 },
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
  subtitle: {
    includeFontPadding: false,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.muted,
    marginTop: -6,
  },
  checking: {
    gap: spacing.md,
    alignItems: "center",
    paddingVertical: spacing.xl,
  },
  bodyText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.medium,
    color: colors.body,
    textAlign: "center",
  },
  locked: {
    gap: spacing.sm,
    backgroundColor: colors.amberBg,
    borderWidth: 1,
    borderColor: colors.amberLine,
    borderRadius: 18,
    padding: spacing.lg,
  },
  lockedTitle: {
    includeFontPadding: false,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  lockedBody: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  lockedHint: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.medium,
    color: colors.amber,
  },
  lockedActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  primaryBtn: {
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: 999,
    backgroundColor: colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnOff: { backgroundColor: colors.unknown },
  primaryBtnText: {
    includeFontPadding: false,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.bold,
    color: colors.surface,
  },
  ghostBtn: {
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: 999,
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
  suggest: { gap: 8 },
  suggestTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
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
  suggestChipText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    color: colors.primaryDeep,
  },
  searching: {
    color: colors.body,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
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
  critRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  critChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.line,
  },
  critText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.medium,
    color: colors.primaryDeep,
  },
  note: {
    includeFontPadding: false,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.medium,
    color: colors.amber,
  },
  results: { gap: spacing.md },
  empty: {
    gap: 4,
    padding: spacing.lg,
    borderRadius: 16,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
  },
  emptyTitle: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    color: colors.ink,
  },
  emptyBody: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  errorBox: {
    backgroundColor: colors.roseBg,
    borderWidth: 1,
    borderColor: outline.danger45,
    borderRadius: 16,
    padding: 12,
    gap: 8,
    alignItems: "center",
  },
  error: {
    color: colors.errorText,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    textAlign: "center",
  },
  errorDetail: {
    color: colors.body,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: fonts.regular,
    textAlign: "center",
  },
});
