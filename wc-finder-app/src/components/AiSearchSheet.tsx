import { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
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
import { AiSparkIcon } from "./AiSparkIcon";
import { CloseGlyph, MicGlyph, VoiceStopGlyph } from "./icons";
import { PlaceRow } from "./PlaceRow";
import type { RootStackParamList } from "../navigation/types";
import { NOT_READY_MESSAGE } from "../services/DeviceAIService";
import { runAiWcSearch, type AiSearchOutcome } from "../services/aiSearch";
import {
  cancelVoiceSearch,
  isVoiceSearchAvailable,
  startVoiceSearch,
  stopVoiceSearch,
} from "../services/voiceSearch";
import { useDeviceAI } from "../stores/deviceAi";
import { logSearch } from "../stores/history";
import { useMapStore } from "../stores/mapStore";
import {
  AI_QUERY_MAX,
  AI_SEARCH_EXAMPLES,
  describeCriteria,
  describeIgnoredCriteria,
} from "../utils/aiQuery";
import { colors, fonts, outline, radius, shadow, spacing } from "../theme";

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
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const maxDynamicContentSize = useMemo(
    () => Math.round((windowHeight - insets.top) * 0.85),
    [windowHeight, insets.top],
  );
  const navigation = useNavigation<Nav>();
  const status = useDeviceAI((s) => s.status);
  const message = useDeviceAI((s) => s.message);
  const refreshing = useDeviceAI((s) => s.refreshing);
  const refresh = useDeviceAI((s) => s.refresh);
  const reportInferenceFailure = useDeviceAI((s) => s.reportInferenceFailure);
  const userLocation = useMapStore((s) => s.userLocation);
  const center = useMapStore((s) => s.center);

  const [question, setQuestion] = useState("");
  const [focused, setFocused] = useState(false);
  const [running, setRunning] = useState(false);
  const [outcome, setOutcome] = useState<AiSearchOutcome | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [originSource, setOriginSource] = useState<"device" | "map">("map");
  const inputRef = useRef<{ focus: () => void } | null>(null);
  const setInputRef = useCallback((node: unknown) => {
    inputRef.current = node as { focus: () => void } | null;
  }, []);
  const voiceSeqRef = useRef(0);
  const askSeqRef = useRef(0);
  const runningRef = useRef(false);
  const voiceAvailable = useMemo(() => isVoiceSearchAvailable(), []);

  // Tọa độ tìm kiếm là vị trí thật người dùng cấp quyền (spec §3.4); chưa có fix
  // GPS thì lấy tâm bản đồ đang xem — không bao giờ dùng tọa độ model tự sinh.
  const origin = userLocation ?? center;
  const ready = status === "READY";
  const emptyQuestion = question.trim().length === 0;
  const canAsk = !emptyQuestion && !running;
  const ignoredLabels =
    outcome?.ok && outcome.serverIgnored.length > 0
      ? describeIgnoredCriteria(outcome.serverIgnored)
      : [];

  const resetVoiceSession = useCallback(() => {
    voiceSeqRef.current += 1;
    cancelVoiceSearch();
    setListening(false);
    setVoiceError(null);
  }, []);

  // Đóng/unmount hoặc AI hết READY: dừng micro ngay, không để phiên nghe mồ côi.
  useEffect(() => {
    return () => {
      voiceSeqRef.current += 1;
      askSeqRef.current += 1;
      runningRef.current = false;
      cancelVoiceSearch();
    };
  }, []);

  useEffect(() => {
    if (ready) return;
    voiceSeqRef.current += 1;
    cancelVoiceSearch();
    setListening(false);
    setVoiceError(null);
  }, [ready]);

  const resetSession = useCallback(() => {
    askSeqRef.current += 1;
    runningRef.current = false;
    resetVoiceSession();
    setRunning(false);
    setOutcome(null);
    setQuestion("");
    setOriginSource("map");
    setFocused(false);
  }, [resetVoiceSession]);

  const closeSheet = useCallback(() => {
    askSeqRef.current += 1;
    runningRef.current = false;
    resetVoiceSession();
    onClose();
  }, [onClose, resetVoiceSession]);

  const ask = useCallback(
    async (preset?: string) => {
      const text = (preset ?? question).trim();
      if (!text || running || runningRef.current) return;
      const seq = ++askSeqRef.current;
      const originSourceSnapshot = userLocation ? "device" : "map";
      runningRef.current = true;
      resetVoiceSession();
      if (preset != null) setQuestion(preset);
      Keyboard.dismiss();
      setRunning(true);
      let result: AiSearchOutcome;
      try {
        result = await runAiWcSearch(text, origin, userLocation);
      } catch (error) {
        if (seq !== askSeqRef.current) return;
        runningRef.current = false;
        setRunning(false);
        setOriginSource(originSourceSnapshot);
        setOutcome({
          ok: false,
          stage: "network",
          message:
            error instanceof Error && error.message
              ? error.message
              : "Không tải được kết quả tìm kiếm, thử lại nhé.",
          modelIssue: false,
        });
        return;
      }
      if (seq !== askSeqRef.current) return;
      runningRef.current = false;
      setRunning(false);
      setOriginSource(originSourceSnapshot);
      setOutcome(result);
      if (result.ok) {
        logSearch("ai", { query: text });
        return;
      }
      if (result.modelIssue) {
        // Lỗi inference => model có thể không còn AVAILABLE: kiểm tra lại SDK để
        // UI tự khoá (spec §6) thay vì âm thầm thử lại bằng cloud.
        try {
          await reportInferenceFailure(result.message);
        } catch {
          // Lỗi kiểm tra lại model không được ghi đè kết quả lỗi hiện tại.
        }
      }
    },
    [origin, question, reportInferenceFailure, resetVoiceSession, running, userLocation],
  );

  const toggleVoice = useCallback(async () => {
    if (!ready || running || !voiceAvailable) return;
    if (listening) {
      // Chạm lần nữa: dừng thu và nhận câu đã nói (không hủy kết quả).
      stopVoiceSearch();
      return;
    }
    const seq = voiceSeqRef.current + 1;
    voiceSeqRef.current = seq;
    setVoiceError(null);
    setListening(true);
    Keyboard.dismiss();
    const voice = await startVoiceSearch();
    if (voiceSeqRef.current !== seq) return;
    setListening(false);
    if (!voice.ok) {
      if (voice.reason !== "cancelled") setVoiceError(voice.message);
      return;
    }
    const text = voice.text.slice(0, AI_QUERY_MAX).trim();
    if (!text) {
      setVoiceError("Không nghe rõ, bạn thử nói lại nhé.");
      return;
    }
    setQuestion(text);
    void ask(text);
  }, [ask, listening, ready, running, voiceAvailable]);

  const startOver = useCallback(() => {
    askSeqRef.current += 1;
    runningRef.current = false;
    resetVoiceSession();
    setOutcome(null);
    setQuestion("");
    setOriginSource("map");
    inputRef.current?.focus();
  }, [resetVoiceSession]);

  const openPlace = useCallback(
    (id: string) => {
      closeSheet();
      navigation.navigate("Detail", { id });
    },
    [closeSheet, navigation],
  );

  let subtitle: string;
  if (status === "CHECKING") subtitle = "Đang kiểm tra Gemini Nano…";
  else if (ready)
    subtitle = userLocation
      ? "Gemini Nano phân tích câu hỏi ngay trên máy bạn."
      : "Kết quả tính từ khu vực đang xem trên bản đồ.";
  else if (status === "ERROR") subtitle = "Chưa kiểm tra được AI trên thiết bị.";
  else subtitle = "Tìm WC bằng mô tả tự nhiên.";

  return (
    <BottomSheet
      ref={ref}
      index={-1}
      enableDynamicSizing
      maxDynamicContentSize={maxDynamicContentSize}
      topInset={insets.top}
      enablePanDownToClose
      keyboardBehavior="interactive"
      android_keyboardInputMode="adjustResize"
      backgroundStyle={styles.sheetBg}
      handleIndicatorStyle={styles.sheetHandle}
      onClose={() => {
        resetSession();
        onOpenChange?.(false);
        onClose();
      }}
      onChange={(idx) => {
        onOpenChange?.(idx >= 0);
        // Spec §6: mở AI Search là một thời điểm phải kiểm tra lại model.
        if (idx >= 0) {
          setVoiceError(null);
          void refresh(true);
        } else {
          resetSession();
        }
      }}
    >
      <BottomSheetScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.pad,
          { paddingBottom: spacing.xl + Math.max(insets.bottom, 8) },
        ]}
      >
        <View style={styles.head}>
          <View
            style={[
              styles.headBadge,
              !ready && status !== "CHECKING" && styles.headBadgeLocked,
            ]}
          >
            {ready ? (
              <AiSparkIcon size={32} />
            ) : status === "CHECKING" ? (
              <ActivityIndicator size="small" color={colors.primaryDark} />
            ) : (
              <ArtIcon name="lock" size={26} />
            )}
          </View>
          <View style={styles.headCopy}>
            <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
              Tìm WC bằng AI
            </Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>
          <TouchableOpacity
            onPress={closeSheet}
            style={styles.closeBtn}
            hitSlop={8}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Đóng tìm kiếm bằng AI"
          >
            <CloseGlyph size={20} color={colors.body} />
          </TouchableOpacity>
        </View>

        {status === "CHECKING" ? (
          <View style={styles.checking}>
            <View style={styles.checkingIcon}>
              <ActivityIndicator color={colors.primary} />
            </View>
            <Text style={styles.checkingTitle}>
              Đang kiểm tra AI trên thiết bị
            </Text>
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
              {onOpenAddress ? (
                <TouchableOpacity
                  onPress={onOpenAddress}
                  style={[styles.primaryBtn, styles.lockedBtn]}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Tìm WC theo địa chỉ"
                >
                  <Text style={styles.primaryBtnText}>Tìm theo địa chỉ</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={() => void refresh(true)}
                disabled={refreshing}
                style={[
                  onOpenAddress ? styles.ghostBtn : styles.primaryBtn,
                  styles.lockedBtn,
                  refreshing && styles.primaryBtnOff,
                ]}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Kiểm tra lại AI trên thiết bị"
                accessibilityState={{ disabled: refreshing, busy: refreshing }}
              >
                {refreshing ? (
                  <ActivityIndicator size="small" color={colors.primaryDark} />
                ) : (
                  <Text
                    style={onOpenAddress ? styles.ghostBtnText : styles.primaryBtnText}
                  >
                    Kiểm tra lại
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <>
            <View style={styles.inputBlock}>
              <Text style={styles.inputLabel}>Bạn cần tìm WC thế nào?</Text>
              <View
                style={[
                  styles.inputRow,
                  voiceAvailable && styles.inputRowVoice,
                  focused && styles.inputRowFocused,
                ]}
              >
                <ArtIcon name="search" size={22} />
                <BottomSheetTextInput
                  ref={setInputRef}
                  style={styles.input}
                  placeholder={
                    listening
                      ? "Đang nghe giọng nói..."
                      : "VD: WC sạch, miễn phí, đang mở"
                  }
                  placeholderTextColor={colors.body}
                  value={question}
                  onChangeText={(text) => {
                    setQuestion(text);
                    if (voiceError) setVoiceError(null);
                  }}
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  editable={!listening}
                  returnKeyType="search"
                  maxLength={AI_QUERY_MAX}
                  onSubmitEditing={() => void ask()}
                  accessibilityLabel="Câu hỏi tìm kiếm bằng AI"
                />
                {voiceAvailable ? (
                  <TouchableOpacity
                    style={[
                      styles.micBtn,
                      listening && styles.micBtnActive,
                      running && styles.micBtnDisabled,
                    ]}
                    onPress={() => void toggleVoice()}
                    disabled={running}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={
                      listening ? "Dừng nghe giọng nói" : "Tìm kiếm bằng giọng nói"
                    }
                    accessibilityHint={
                      listening
                        ? "Chạm để dừng và tìm câu hỏi bạn vừa nói"
                        : "Nói câu hỏi tìm WC bằng tiếng Việt"
                    }
                    accessibilityState={{ disabled: running, busy: listening }}
                  >
                    {listening ? (
                      <VoiceStopGlyph size={18} color={colors.surface} />
                    ) : (
                      <MicGlyph
                        size={22}
                        color={colors.primaryDeep}
                        fill={colors.surface}
                      />
                    )}
                  </TouchableOpacity>
                ) : null}
              </View>

              {listening ? (
                <View style={styles.voiceStatus}>
                  <View style={styles.voiceDot} />
                  <Text style={styles.voiceHint} accessibilityLiveRegion="polite">
                    Đang nghe… Chạm nút dừng để tìm câu hỏi vừa nói.
                  </Text>
                </View>
              ) : voiceError ? (
                <View style={styles.voiceErrorBox}>
                  <Text style={styles.voiceError} accessibilityLiveRegion="polite">
                    {voiceError}
                  </Text>
                </View>
              ) : null}
            </View>

            <TouchableOpacity
              onPress={() => void ask()}
              disabled={!canAsk}
              activeOpacity={0.85}
              style={[
                styles.primaryBtn,
                emptyQuestion && !running && styles.primaryBtnOff,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Tìm WC bằng AI"
              accessibilityState={{ disabled: !canAsk, busy: running }}
            >
              {running ? (
                <View style={styles.primaryBtnRow}>
                  <ActivityIndicator size="small" color={colors.surface} />
                  <Text style={styles.primaryBtnText}>Đang tìm…</Text>
                </View>
              ) : (
                <Text
                  style={[
                    styles.primaryBtnText,
                    emptyQuestion && styles.primaryBtnTextOff,
                  ]}
                >
                  Tìm bằng AI
                </Text>
              )}
            </TouchableOpacity>

            {onOpenAddress ? (
              <TouchableOpacity
                onPress={onOpenAddress}
                style={styles.ghostBtn}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Tìm theo địa chỉ"
              >
                <Text style={styles.ghostBtnText}>Tìm theo địa chỉ</Text>
              </TouchableOpacity>
            ) : null}

            {outcome && !running && outcome.reply ? (
              <View style={styles.replyBox} accessibilityLiveRegion="polite">
                <View style={styles.replyIcon}>
                  <AiSparkIcon size={22} />
                </View>
                <View style={styles.replyBody}>
                  <Text style={styles.replyLabel}>Trợ lý AI</Text>
                  <Text style={styles.replyText}>{outcome.reply}</Text>
                </View>
              </View>
            ) : null}

            {!outcome && !running && !listening ? (
              <View style={styles.suggest}>
                <Text style={styles.suggestTitle}>Gợi ý nhanh</Text>
                <View style={styles.suggestGrid}>
                  {AI_SEARCH_EXAMPLES.map((s) => (
                    <TouchableOpacity
                      key={s}
                      style={styles.suggestChip}
                      onPress={() => void ask(s)}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel={`Tìm: ${s}`}
                    >
                      <AiSparkIcon size={16} />
                      <Text style={styles.suggestChipText} numberOfLines={2}>
                        {s}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : null}

            {outcome && !running ? (
              outcome.ok ? (
                <>
                  <View style={styles.resultSummary}>
                    <View style={styles.resultHead}>
                      <Text
                        style={styles.count}
                        accessibilityLiveRegion="polite"
                      >
                        {outcome.result.items.length > 0
                          ? `${outcome.result.items.length} WC khớp ý bạn`
                          : "Không tìm thấy WC khớp"}
                      </Text>
                      <TouchableOpacity
                        onPress={startOver}
                        style={styles.newQueryBtn}
                        hitSlop={6}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel="Hỏi câu khác"
                      >
                        <Text style={styles.newQueryText}>Hỏi câu khác</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={styles.metaRow}>
                      <View style={styles.originPill}>
                        <View style={styles.originDot} />
                        <Text style={styles.originText}>
                          {originSource === "device"
                            ? "Gần vị trí của bạn"
                            : "Khu vực đang xem"}
                        </Text>
                      </View>
                      {describeCriteria(outcome.criteria).map((label) => (
                        <View key={label} style={styles.critChip}>
                          <Text style={styles.critText}>{label}</Text>
                        </View>
                      ))}
                    </View>
                    {outcome.ignored.length > 0 || ignoredLabels.length > 0 ? (
                      <View style={styles.noticeBox}>
                        {outcome.ignored.length > 0 ? (
                          <View style={styles.noticeRow}>
                            <View style={styles.noticeDot} />
                            <Text style={styles.note}>
                              Model có tự thêm tọa độ — đã bỏ, kết quả tính từ vị
                              trí thật của bạn.
                            </Text>
                          </View>
                        ) : null}
                        {ignoredLabels.length > 0 ? (
                          <View style={styles.noticeRow}>
                            <View style={styles.noticeDot} />
                            <Text style={styles.note}>
                              Một số tiêu chí đã được điều chỉnh hoặc bỏ qua:{" "}
                              {ignoredLabels.join(", ")}.
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                  {outcome.result.items.length === 0 ? (
                    <View style={styles.empty}>
                      <View style={styles.emptyIcon}>
                        <ArtIcon name="search" size={28} />
                      </View>
                      <View style={styles.emptyCopy}>
                        <Text style={styles.emptyBody}>
                          Thử mô tả ngắn hơn, bỏ bớt điều kiện hoặc chọn một gợi ý
                          mới nhé.
                        </Text>
                      </View>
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
                <View style={styles.errorBox} accessibilityLiveRegion="polite">
                  <View style={styles.errorIcon}>
                    <ArtIcon name="close" size={22} />
                  </View>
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
                      activeOpacity={0.8}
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
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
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
  headBadgeLocked: {
    backgroundColor: colors.amberBg,
    borderColor: colors.amberLine,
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
  checking: {
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.card,
  },
  checkingIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentSoft,
    marginBottom: spacing.xs,
  },
  checkingTitle: {
    includeFontPadding: false,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts.bold,
    color: colors.ink,
    textAlign: "center",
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
    borderRadius: radius.card,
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
  lockedBtn: { flexGrow: 1 },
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
  inputRowVoice: { paddingRight: spacing.xs },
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
  micBtn: {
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
  micBtnActive: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDeep,
  },
  micBtnDisabled: { opacity: 0.45 },
  voiceStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua30,
    borderRadius: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  voiceDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primaryDark,
    flexShrink: 0,
  },
  voiceHint: {
    flex: 1,
    includeFontPadding: false,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.medium,
    color: colors.primaryDeep,
  },
  voiceErrorBox: {
    backgroundColor: colors.roseBg,
    borderWidth: 1,
    borderColor: outline.danger45,
    borderRadius: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  voiceError: {
    includeFontPadding: false,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.medium,
    color: colors.errorText,
  },
  replyBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua30,
    borderRadius: radius.input,
    padding: spacing.md,
  },
  replyIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: outline.aqua20,
    flexShrink: 0,
  },
  replyBody: { flex: 1, minWidth: 0, gap: 2 },
  replyLabel: {
    includeFontPadding: false,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    color: colors.primaryDeep,
  },
  replyText: {
    includeFontPadding: false,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.medium,
    color: colors.ink,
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
  resultSummary: { gap: spacing.sm },
  resultHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  count: {
    includeFontPadding: false,
    color: colors.primaryDark,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    flexShrink: 1,
  },
  originPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: outline.aqua25,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  originDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
  },
  originText: {
    includeFontPadding: false,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.primaryDeep,
  },
  metaRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  newQueryBtn: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  newQueryText: {
    includeFontPadding: false,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.bold,
    color: colors.primaryDeep,
  },
  critChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
  },
  critText: {
    includeFontPadding: false,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.medium,
    color: colors.primaryDeep,
  },
  noticeBox: {
    gap: spacing.sm,
    backgroundColor: colors.amberBg,
    borderWidth: 1,
    borderColor: colors.amberLine,
    borderRadius: 14,
    padding: spacing.md,
  },
  noticeRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  noticeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.amber,
    marginTop: 5,
    flexShrink: 0,
  },
  note: {
    flex: 1,
    includeFontPadding: false,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.medium,
    color: colors.amber,
  },
  results: { gap: spacing.md },
  empty: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.input,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
  },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.input,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentSoft,
    flexShrink: 0,
  },
  emptyCopy: { flex: 1, minWidth: 0 },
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
  errorDetail: {
    color: colors.body,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: fonts.regular,
    textAlign: "center",
  },
});
