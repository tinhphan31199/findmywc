import { useEffect, useRef, useState } from "react";
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import {
  authErrorMessage,
  requestPasswordReset,
  resetPassword,
} from "../services/auth";
import {
  EMAIL_MAX,
  PASSWORD_MAX,
  sanitizeDigits,
  validateEmail,
  validateOtp,
  validatePassword,
  validatePasswordConfirm,
} from "../utils/validation";
import { colors, fonts, outline, spacing } from "../theme";
import { ArtButton } from "./ArtButton";
import type { ButtonArtName } from "../assets/buttonArtSource";

export type PasswordResetStep = "email" | "code";

export type PasswordResetFieldErrors = Partial<
  Record<"email" | "code" | "password" | "confirm", string>
>;

export interface PasswordResetFlowController {
  step: PasswordResetStep;
  email: string;
  code: string;
  password: string;
  confirm: string;
  showPw: boolean;
  busy: boolean;
  cooldown: number;
  error: string | null;
  notice: string | null;
  fieldErrors: PasswordResetFieldErrors;
  setEmail: (value: string) => void;
  setCode: (value: string) => void;
  setPassword: (value: string) => void;
  setConfirm: (value: string) => void;
  toggleShowPw: () => void;
  sendCode: () => Promise<void>;
  resendCode: () => Promise<void>;
  submitReset: () => Promise<void>;
  backToEmail: () => void;
  reset: () => void;
}

export const PASSWORD_RESET_COOLDOWN = 60;

export function usePasswordResetFlow({
  initialEmail,
  beforeSend,
  onSuccess,
  onStepChange,
  resetOnSuccess = false,
}: {
  initialEmail?: string;
  beforeSend?: () => string | null;
  onSuccess?: (info: {
    email: string;
    code: string;
    password: string;
  }) => void | Promise<void>;
  onStepChange?: (step: PasswordResetStep) => void;
  resetOnSuccess?: boolean;
} = {}): PasswordResetFlowController {
  const [step, setStep] = useState<PasswordResetStep>("email");
  const [email, setEmailState] = useState(initialEmail ?? "");
  const [code, setCodeState] = useState("");
  const [password, setPasswordState] = useState("");
  const [confirm, setConfirmState] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<PasswordResetFieldErrors>(
    {},
  );
  const runSeq = useRef(0);
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
      runSeq.current += 1;
    };
  }, []);

  useEffect(() => {
    if (initialEmail !== undefined) setEmailState(initialEmail);
  }, [initialEmail]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const clearFeedback = () => {
    setError(null);
    setNotice(null);
  };

  const clearFieldError = (field: keyof PasswordResetFieldErrors) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const reset = () => {
    runSeq.current += 1;
    setBusy(false);
    setStep("email");
    setEmailState(initialEmail ?? "");
    setCodeState("");
    setPasswordState("");
    setConfirmState("");
    setShowPw(false);
    setCooldown(0);
    setError(null);
    setNotice(null);
    setFieldErrors({});
  };

  const runSendCode = async (isResend: boolean) => {
    const seq = ++runSeq.current;
    clearFeedback();
    clearFieldError("email");
    const guard = beforeSend?.();
    if (guard) {
      setError(guard);
      return;
    }
    const mail = (initialEmail ?? email).trim();
    const mailError = validateEmail(mail);
    if (mailError) {
      setFieldErrors((prev) => ({ ...prev, email: mailError }));
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(mail);
      if (!activeRef.current || runSeq.current !== seq) return;
      if (!isResend) {
        setStep("code");
        setCodeState("");
        setPasswordState("");
        setConfirmState("");
        setShowPw(false);
        setFieldErrors({});
        onStepChange?.("code");
      } else {
        setNotice("Đã gửi lại mã xác nhận.");
      }
      setCooldown(PASSWORD_RESET_COOLDOWN);
    } catch (e) {
      if (!activeRef.current || runSeq.current !== seq) return;
      setError(authErrorMessage(e));
    } finally {
      if (activeRef.current && runSeq.current === seq) setBusy(false);
    }
  };

  const submitReset = async () => {
    const seq = ++runSeq.current;
    clearFeedback();
    const otpError = validateOtp(code);
    const passError = validatePassword(password);
    const confirmError = validatePasswordConfirm(password, confirm);
    const nextErrors: PasswordResetFieldErrors = {};
    if (otpError) nextErrors.code = otpError;
    if (passError) nextErrors.password = passError;
    if (confirmError) nextErrors.confirm = confirmError;
    setFieldErrors(nextErrors);
    if (otpError || passError || confirmError) return;
    setBusy(true);
    try {
      const mail = (initialEmail ?? email).trim();
      const cleanCode = code.trim();
      await resetPassword(mail, cleanCode, password);
      if (!activeRef.current || runSeq.current !== seq) return;
      await onSuccess?.({ email: mail, code: cleanCode, password });
      if (!activeRef.current || runSeq.current !== seq) return;
      if (resetOnSuccess) reset();
    } catch (e) {
      if (!activeRef.current || runSeq.current !== seq) return;
      setError(
        authErrorMessage(e, "Mã xác nhận chưa đúng hoặc đã hết hạn."),
      );
    } finally {
      if (activeRef.current && runSeq.current === seq) setBusy(false);
    }
  };

  const backToEmail = () => {
    if (busy) return;
    runSeq.current += 1;
    setStep("email");
    setCodeState("");
    setPasswordState("");
    setConfirmState("");
    setShowPw(false);
    setCooldown(0);
    setError(null);
    setNotice(null);
    setFieldErrors({});
    onStepChange?.("email");
  };

  return {
    step,
    email: initialEmail ?? email,
    code,
    password,
    confirm,
    showPw,
    busy,
    cooldown,
    error,
    notice,
    fieldErrors,
    setEmail: (value: string) => {
      setEmailState(value);
      clearFeedback();
      clearFieldError("email");
    },
    setCode: (value: string) => {
      setCodeState(sanitizeDigits(value));
      clearFeedback();
      clearFieldError("code");
    },
    setPassword: (value: string) => {
      setPasswordState(value);
      clearFeedback();
      clearFieldError("password");
    },
    setConfirm: (value: string) => {
      setConfirmState(value);
      clearFeedback();
      clearFieldError("confirm");
    },
    toggleShowPw: () => setShowPw((s) => !s),
    sendCode: () => runSendCode(false),
    resendCode: () => runSendCode(true),
    submitReset,
    backToEmail,
    reset,
  };
}

export function PasswordResetSteps({ step }: { step: PasswordResetStep }) {
  return (
    <View
      style={styles.steps}
      accessible
      accessibilityLabel={
        step === "code"
          ? "Bước 2 trên 2: Mật khẩu mới"
          : "Bước 1 trên 2: Email"
      }
    >
      <View
        style={[
          styles.stepPill,
          step === "code" ? styles.stepDone : styles.stepActive,
        ]}
      >
        <Text style={[styles.stepText, styles.stepTextActive]}>
          {step === "code" ? "✓ Email" : "1 · Email"}
        </Text>
      </View>
      <View style={styles.stepLine} />
      <View style={[styles.stepPill, step === "code" && styles.stepActive]}>
        <Text
          style={[styles.stepText, step === "code" && styles.stepTextActive]}
        >
          2 · Mật khẩu mới
        </Text>
      </View>
    </View>
  );
}

export function PasswordResetFlow({
  flow,
  art,
  showEmailField = true,
  emailLabel = "Email đăng ký",
  emailPlaceholder = "ban@example.com",
  emailHint,
  sendLabel = "Gửi mã xác nhận",
  resetLabel = "Lưu mật khẩu mới",
  fluid = false,
  backLink,
}: {
  flow: PasswordResetFlowController;
  art: {
    send: ButtonArtName;
    sendBusy: ButtonArtName;
    reset: ButtonArtName;
    resetBusy: ButtonArtName;
  };
  showEmailField?: boolean;
  emailLabel?: string;
  emailPlaceholder?: string;
  emailHint?: string;
  sendLabel?: string;
  resetLabel?: string;
  fluid?: boolean;
  backLink?: { label: string; onPress: () => void };
}) {
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);
  const isEmailStep = flow.step === "email";
  const errors = flow.fieldErrors;

  return (
    <View style={styles.container}>
      {emailHint ? <Text style={styles.hint}>{emailHint}</Text> : null}
      {isEmailStep ? (
        showEmailField ? (
          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.label}>{emailLabel}</Text>
              <TextInput
                style={[styles.input, errors.email && styles.inputError]}
                placeholder={emailPlaceholder}
                placeholderTextColor={colors.muted}
                value={flow.email}
                onChangeText={flow.setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="emailAddress"
                autoComplete="email"
                maxLength={EMAIL_MAX}
                returnKeyType="send"
                onSubmitEditing={() => {
                  void flow.sendCode();
                }}
              />
              {errors.email ? (
                <Text
                  style={styles.fieldError}
                  accessibilityLiveRegion="polite"
                >
                  {errors.email}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null
      ) : (
        <View style={styles.form}>
          <View style={styles.field}>
            <Text style={styles.label}>Mã xác nhận 6 số</Text>
            <TextInput
              style={[styles.input, styles.code, errors.code && styles.inputError]}
              placeholder="• • • • • •"
              placeholderTextColor={colors.muted}
              value={flow.code}
              onChangeText={flow.setCode}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              maxLength={6}
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
            {errors.code ? (
              <Text
                style={styles.fieldError}
                accessibilityLiveRegion="polite"
              >
                {errors.code}
              </Text>
            ) : null}
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Mật khẩu mới</Text>
            <View
              style={[
                styles.pwWrap,
                errors.password && styles.inputError,
              ]}
            >
              <TextInput
                ref={passwordRef}
                style={styles.pwInput}
                placeholder="Từ 8 ký tự"
                placeholderTextColor={colors.muted}
                value={flow.password}
                onChangeText={flow.setPassword}
                secureTextEntry={!flow.showPw}
                textContentType="newPassword"
                autoComplete="password-new"
                maxLength={PASSWORD_MAX}
                returnKeyType="next"
                blurOnSubmit={false}
                onSubmitEditing={() => confirmRef.current?.focus()}
              />
              <TouchableOpacity
                onPress={flow.toggleShowPw}
                hitSlop={8}
                style={styles.peek}
                accessibilityRole="button"
                accessibilityLabel={
                  flow.showPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"
                }
              >
                <Text style={styles.peekText}>
                  {flow.showPw ? "Ẩn" : "Hiện"}
                </Text>
              </TouchableOpacity>
            </View>
            {errors.password ? (
              <Text
                style={styles.fieldError}
                accessibilityLiveRegion="polite"
              >
                {errors.password}
              </Text>
            ) : null}
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Nhập lại mật khẩu mới</Text>
            <TextInput
              ref={confirmRef}
              style={[styles.input, errors.confirm && styles.inputError]}
              placeholder="Giống hệt ô trên"
              placeholderTextColor={colors.muted}
              value={flow.confirm}
              onChangeText={flow.setConfirm}
              secureTextEntry={!flow.showPw}
              textContentType="newPassword"
              autoComplete="password-new"
              maxLength={PASSWORD_MAX}
              returnKeyType="go"
              onSubmitEditing={() => {
                void flow.submitReset();
              }}
            />
            {errors.confirm ? (
              <Text
                style={styles.fieldError}
                accessibilityLiveRegion="polite"
              >
                {errors.confirm}
              </Text>
            ) : null}
          </View>
        </View>
      )}

      {flow.error ? (
        <View style={styles.errorBox} accessibilityRole="alert">
          <Text style={styles.error}>{flow.error}</Text>
        </View>
      ) : null}

      {flow.notice ? (
        <Text style={styles.notice} accessibilityLiveRegion="polite">
          {flow.notice}
        </Text>
      ) : null}

      <ArtButton
        art={
          isEmailStep
            ? flow.busy
              ? art.sendBusy
              : art.send
            : flow.busy
              ? art.resetBusy
              : art.reset
        }
        onPress={() => {
          if (isEmailStep) void flow.sendCode();
          else void flow.submitReset();
        }}
        disabled={flow.busy}
        accessibilityLabel={isEmailStep ? sendLabel : resetLabel}
        fluid={fluid}
      />

      {!isEmailStep ? (
        <TouchableOpacity
          onPress={() => {
            void flow.resendCode();
          }}
          disabled={flow.busy || flow.cooldown > 0}
          style={styles.resendWrap}
          accessibilityRole="button"
          accessibilityLabel={
            flow.cooldown > 0
              ? `Gửi lại mã sau ${flow.cooldown} giây`
              : "Gửi lại mã xác nhận"
          }
        >
          <Text
            style={[styles.resend, flow.cooldown > 0 && styles.resendOff]}
          >
            {flow.cooldown > 0
              ? `Gửi lại mã sau ${flow.cooldown}s`
              : "Chưa nhận mã? Gửi lại"}
          </Text>
        </TouchableOpacity>
      ) : null}

      {backLink ? (
        <TouchableOpacity
          onPress={backLink.onPress}
          disabled={flow.busy}
          style={styles.backLink}
          accessibilityRole="button"
          accessibilityLabel={backLink.label}
        >
          <Text style={styles.backText}>{backLink.label}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, minWidth: 0 },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.body,
    fontFamily: fonts.regular,
  },
  steps: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepPill: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingVertical: 8,
    alignItems: "center",
  },
  stepActive: { backgroundColor: colors.accentSoft, borderColor: outline.aqua30 },
  stepDone: { backgroundColor: colors.mintBg, borderColor: colors.mint },
  stepLine: { width: 16, height: 2, borderRadius: 1, backgroundColor: colors.aqua },
  stepText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.body,
  },
  stepTextActive: {
    color: colors.primaryDark,
    fontWeight: "700",
    fontFamily: fonts.bold,
  },
  form: { gap: 12, minWidth: 0 },
  field: { gap: 8, minWidth: 0 },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.primaryDark,
    marginLeft: 4,
  },
  input: {
    includeFontPadding: false,
    textAlignVertical: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    paddingHorizontal: spacing.lg,
    height: 52,
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.ink,
  },
  inputError: { borderColor: colors.error },
  code: {
    textAlign: "center",
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "800",
    fontFamily: fonts.extraBold,
    letterSpacing: 8,
    paddingLeft: 8 + spacing.lg,
  },
  pwWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    height: 52,
    paddingLeft: spacing.lg,
    paddingRight: 8,
  },
  pwInput: {
    includeFontPadding: false,
    textAlignVertical: "center",
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.ink,
    height: 50,
  },
  peek: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  peekText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
  fieldError: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semiBold,
    color: colors.errorText,
    marginLeft: 4,
  },
  errorBox: {
    backgroundColor: colors.roseBg,
    borderWidth: 1,
    borderColor: outline.danger45,
    borderRadius: 16,
    padding: 12,
  },
  error: {
    color: colors.errorText,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semiBold,
    textAlign: "center",
  },
  notice: {
    color: colors.primaryDark,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.semiBold,
    textAlign: "center",
  },
  resendWrap: { minHeight: 44, justifyContent: "center" },
  resend: {
    color: colors.primaryDark,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fonts.bold,
    textAlign: "center",
  },
  resendOff: { color: colors.body, fontWeight: "400", fontFamily: fonts.regular },
  backLink: { minHeight: 44, justifyContent: "center" },
  backText: {
    color: colors.body,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    textAlign: "center",
  },
});
