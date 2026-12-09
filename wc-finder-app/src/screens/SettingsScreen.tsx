import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import {
  authErrorMessage,
  requestPasswordReset,
  resetPassword,
} from "../services/auth";
import { ApiError } from "../services/api";
import { userApi } from "../services/user";
import {
  DISPLAY_NAME_MAX,
  PASSWORD_MAX,
  sanitizeDigits,
  sanitizeText,
  validateDisplayName,
  validateOtp,
  validatePassword,
} from "../utils/validation";
import { useSession } from "../stores/session";
import { useSettings, type DistanceUnit } from "../stores/settings";
import { clearLocalData } from "../utils/localData";
import { colors, fonts, spacing } from "../theme";
import { PillButton } from "../components/ui";
import { BackButton, Chevron } from "../components/icons";
import { noti } from "../utils/noti";
import { useNotiDialog } from "../stores/dialog";

type Props = NativeStackScreenProps<RootStackParamList, "Settings">;

const RADII = [500, 1000, 2000, 5000];
const UNITS: { value: DistanceUnit; label: string }[] = [
  { value: "auto", label: "Tự động" },
  { value: "m", label: "Mét" },
  { value: "km", label: "Kilômét" },
];

const TERMS = `1. Flushy giúp bạn tìm nhà vệ sinh công cộng gần nhất dựa trên vị trí GPS và dữ liệu cộng đồng đóng góp.\n\n2. Thông tin địa điểm do cộng đồng cung cấp, có thể chưa chính xác tuyệt đối. Hãy kiểm tra thực tế và báo lỗi khi phát hiện sai lệch.\n\n3. Không sử dụng app khi đang lái xe. Nhà phát triển không chịu trách nhiệm với thiệt hại phát sinh từ việc dùng thông tin trong app.`;

const PRIVACY = `1. Vị trí GPS chỉ dùng để tìm WC quanh bạn, không lưu lịch sử di chuyển lên máy chủ.\n\n2. Khi đăng nhập, đánh giá / check-in / ảnh của bạn gắn với tài khoản để đồng bộ giữa các thiết bị.\n\n3. Yêu thích và lịch sử hoạt động lưu trên máy của bạn, tách riêng theo từng tài khoản. Bạn có thể xóa lịch sử bất cứ lúc nào.\n\n4. Bạn có thể xoá tài khoản (kèm đánh giá, ảnh, báo cáo đã gửi) và toàn bộ dữ liệu lưu trên máy bất cứ lúc nào trong Cài đặt.\n\n5. Chúng tôi không bán dữ liệu cá nhân cho bên thứ ba.`;

// Màn Cài đặt: mọi mục đều có hiệu lực thật (lưu local hoặc gọi API).
export function SettingsScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);

  const name = useSession((s) => s.name);
  const email = useSession((s) => s.email);
  const signedIn = useSession((s) => s.signedIn);
  const setName = useSession((s) => s.setName);

  const push = useSettings((s) => s.push);
  const suggest = useSettings((s) => s.suggest);
  const setPush = useSettings((s) => s.setPush);
  const setSuggest = useSettings((s) => s.setSuggest);
  const distanceUnit = useSettings((s) => s.distanceUnit);
  const setDistanceUnit = useSettings((s) => s.setDistanceUnit);
  const defaultRadius = useSettings((s) => s.defaultRadius);
  const setDefaultRadius = useSettings((s) => s.setDefaultRadius);

  const [draftName, setDraftName] = useState(name);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [newPass, setNewPass] = useState("");
  const [passBusy, setPassBusy] = useState(false);
  const [delBusy, setDelBusy] = useState(false);

  const toggle = (key: string) => setOpen(open === key ? null : key);

  const saveName = async () => {
    const v = sanitizeText(draftName, DISPLAY_NAME_MAX);
    const nameError = validateDisplayName(v);
    if (nameError) {
      noti("Tên chưa hợp lệ", nameError);
      return;
    }
    // Lưu tên lên server theo token (cần login); khách chỉ lưu trên máy.
    if (signedIn) {
      try {
        await userApi.updateName(v);
      } catch (e) {
        noti("Lỗi", authErrorMessage(e));
        return;
      }
    }
    setName(v);
    noti("Đã lưu", "Tên hiển thị của bạn đã được cập nhật.");
  };

  const sendCode = async () => {
    if (!signedIn) {
      noti("Cần đăng nhập", "Đăng nhập để đổi mật khẩu tài khoản.");
      return;
    }
    setPassBusy(true);
    try {
      await requestPasswordReset(email);
      setCodeSent(true);
      noti("Đã gửi mã", `Mã xác nhận đã gửi tới ${email} (hiệu lực 10 phút).`);
    } catch (e) {
      noti("Lỗi", authErrorMessage(e));
    } finally {
      setPassBusy(false);
    }
  };

  const submitNewPass = async () => {
    const otpError = validateOtp(code);
    const passError = validatePassword(newPass);
    if (otpError || passError) {
      noti(
        "Chưa hợp lệ",
        otpError ?? passError ?? "Thông tin chưa hợp lệ.",
      );
      return;
    }
    setPassBusy(true);
    try {
      await resetPassword(email, code, newPass);
      setCode("");
      setNewPass("");
      setCodeSent(false);
      setOpen(null);
      noti("Xong", "Mật khẩu của bạn đã được đổi.");
    } catch (e) {
      noti("Lỗi", authErrorMessage(e, "Mã xác nhận chưa đúng hoặc đã hết hạn."));
    } finally {
      setPassBusy(false);
    }
  };

  const clearCache = () => {
    useNotiDialog.getState().show({
      title: "Xóa bộ nhớ đệm",
      body: "Tải lại toàn bộ dữ liệu từ máy chủ?",
      actions: [
        { label: "Hủy", style: "cancel" },
        {
          label: "Xóa",
          style: "danger",
          onPress: () => {
            qc.clear();
            noti("Đã xóa", "Dữ liệu sẽ được tải mới khi bạn mở lại các màn hình.");
          },
        },
      ],
    });
  };

  const confirmWipeData = () => {
    useNotiDialog.getState().show({
      title: "Xóa dữ liệu lưu trên máy",
      body: "Xoá yêu thích, lịch sử hoạt động, cài đặt và bộ nhớ đệm trên thiết bị này? Tài khoản đăng nhập vẫn giữ nguyên.",
      actions: [
        { label: "Hủy", style: "cancel" },
        {
          label: "Xóa",
          style: "danger",
          onPress: async () => {
            try {
              await clearLocalData();
              qc.clear();
              setOpen(null);
              noti("Đã xóa", "Dữ liệu lưu trên máy đã được xoá.");
            } catch {
              noti("Lỗi", "Không xoá được toàn bộ dữ liệu, thử lại sau.");
            }
          },
        },
      ],
    });
  };

  const confirmDeleteAccount = () => {
    if (!signedIn) {
      noti("Cần đăng nhập", "Đăng nhập để xoá tài khoản của bạn.");
      return;
    }
    useNotiDialog.getState().show({
      title: "Xóa tài khoản",
      body: "Tài khoản cùng đánh giá, ảnh và báo cáo của bạn trên máy chủ sẽ bị xoá vĩnh viễn. Dữ liệu lưu trên máy cũng được xoá. Không thể hoàn tác.",
      actions: [
        { label: "Hủy", style: "cancel" },
        {
          label: "Xóa tài khoản",
          style: "danger",
          onPress: async () => {
            if (delBusy) return;
            setDelBusy(true);
            try {
              await userApi.deleteAccount();
              await clearLocalData();
              qc.clear();
              useSession.getState().signOut();
              useSession.setState({ name: "", email: "" });
              noti("Đã xóa", "Tài khoản của bạn đã được xoá.");
              navigation.goBack();
            } catch (e) {
              const notDeployed =
                e instanceof ApiError && (e.status === 404 || e.status === 405);
              noti(
                "Lỗi",
                notDeployed
                  ? "Máy chủ chưa hỗ trợ xoá tài khoản — thử lại sau khi máy chủ được cập nhật."
                  : authErrorMessage(e, "Phiên đăng nhập không hợp lệ, đăng nhập lại rồi thử."),
              );
            } finally {
              setDelBusy(false);
            }
          },
        },
      ],
    });
  };

  return (
    <KeyboardAvoidingView
      style={[
        styles.root,
        {
          paddingTop: insets.top + spacing.sm,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: insets.bottom,
        },
      ]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title}>Cài đặt</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.list,
          { paddingBottom: spacing.xl + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.groupBox}>
          <Text style={styles.group}>Tài khoản</Text>

          <TouchableOpacity onPress={() => { setDraftName(name); toggle("profile"); }} activeOpacity={0.7} style={styles.row} accessibilityRole="button" accessibilityState={{ expanded: open === "profile" }}>
            <Text style={styles.rowLabel}>Thông tin cá nhân</Text>
            <Text style={styles.rowValue} numberOfLines={1}>{name}</Text>
            <Chevron direction="right" size={13} color={colors.primary} />
          </TouchableOpacity>
          {open === "profile" ? (
            <View style={styles.panel}>
              <Text style={styles.fieldLabel}>Tên hiển thị</Text>
              <TextInput
                style={styles.input}
                value={draftName}
                onChangeText={setDraftName}
                maxLength={DISPLAY_NAME_MAX}
                placeholder="Tên của bạn"
                placeholderTextColor={colors.muted}
              />
              <Text style={styles.fieldLabel}>Email (gắn với tài khoản)</Text>
              <Text style={styles.email}>{email}</Text>
              <PillButton title="Lưu tên" onPress={saveName} />
            </View>
          ) : null}

          <TouchableOpacity onPress={() => toggle("password")} activeOpacity={0.7} style={styles.row} accessibilityRole="button" accessibilityState={{ expanded: open === "password" }}>
            <Text style={styles.rowLabel}>Đổi mật khẩu</Text>
            <Chevron direction="right" size={13} color={colors.primary} />
          </TouchableOpacity>
          {open === "password" ? (
            <View style={styles.panel}>
              {!codeSent ? (
                <>
                  <Text style={styles.hint}>
                    {signedIn
                      ? `Mã xác nhận sẽ gửi tới ${email}.`
                      : "Đăng nhập để đổi mật khẩu tài khoản."}
                  </Text>
                  <PillButton
                    title={passBusy ? "Đang gửi..." : "Gửi mã xác nhận"}
                    onPress={sendCode}
                    disabled={passBusy}
                    style={passBusy && styles.btnDisabled}
                  />
                </>
              ) : (
                <>
                  <Text style={styles.fieldLabel}>Mã 6 số trong email</Text>
                  <TextInput
                    style={styles.input}
                    value={code}
                    onChangeText={(v) => setCode(sanitizeDigits(v))}
                    keyboardType="number-pad"
                    maxLength={6}
                    placeholder="123456"
                    placeholderTextColor={colors.muted}
                  />
                  <Text style={styles.fieldLabel}>Mật khẩu mới (từ 6 ký tự)</Text>
                  <TextInput
                    style={styles.input}
                    value={newPass}
                    onChangeText={setNewPass}
                    secureTextEntry
                    maxLength={PASSWORD_MAX}
                    placeholder="••••••"
                    placeholderTextColor={colors.muted}
                  />
                  <PillButton
                    title={passBusy ? "Đang đổi..." : "Đổi mật khẩu"}
                    onPress={submitNewPass}
                    disabled={passBusy}
                    style={passBusy && styles.btnDisabled}
                  />
                </>
              )}
            </View>
          ) : null}

          <TouchableOpacity
            onPress={confirmDeleteAccount}
            activeOpacity={0.7}
            style={styles.row}
            accessibilityRole="button"
            accessibilityLabel="Xóa tài khoản"
          >
            <Text style={[styles.rowLabel, styles.danger]}>Xóa tài khoản</Text>
            <Chevron direction="right" size={13} color={colors.primary} />
          </TouchableOpacity>
        </View>

        <View style={styles.groupBox}>
          <Text style={styles.group}>Thông báo</Text>
          <ToggleRow label="Thông báo đẩy" value={push} onChange={setPush} />
          <ToggleRow label="Gợi ý địa điểm" value={suggest} onChange={setSuggest} />
        </View>

        <View style={styles.groupBox}>
          <Text style={styles.group}>Ứng dụng</Text>
          <Text style={styles.subLabel}>Đơn vị khoảng cách</Text>
          <Text style={styles.subHint}>
            Tự động: hiện mét khi dưới 1km, kilômét khi xa hơn.
          </Text>
          <View style={styles.chips}>
            {UNITS.map((u) => (
              <TouchableOpacity
                key={u.value}
                onPress={() => setDistanceUnit(u.value)}
                activeOpacity={0.8}
                accessibilityRole="radio"
                accessibilityState={{ selected: distanceUnit === u.value }}
                accessibilityLabel={u.label}
                style={[styles.chip, distanceUnit === u.value && styles.chipOn]}
              >
                <Text style={[styles.chipText, distanceUnit === u.value && styles.chipTextOn]}>
                  {u.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.subLabel}>Bán kính tìm kiếm mặc định</Text>
          <Text style={styles.subHint}>
            Áp dụng mỗi lần mở app và khi bấm “Xóa bộ lọc”.
          </Text>
          <View style={styles.chips}>
            {RADII.map((r) => (
              <TouchableOpacity
                key={r}
                onPress={() => setDefaultRadius(r)}
                activeOpacity={0.8}
                accessibilityRole="radio"
                accessibilityState={{ selected: defaultRadius === r }}
                accessibilityLabel={r >= 1000 ? `${r / 1000} km` : `${r} mét`}
                style={[styles.chip, defaultRadius === r && styles.chipOn]}
              >
                <Text style={[styles.chipText, defaultRadius === r && styles.chipTextOn]}>
                  {r >= 1000 ? `${r / 1000}km` : `${r}m`}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity onPress={clearCache} activeOpacity={0.7} style={styles.row} accessibilityRole="button">
            <Text style={styles.rowLabel}>Xóa bộ nhớ đệm</Text>
            <Chevron direction="right" size={13} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={confirmWipeData}
            activeOpacity={0.7}
            style={styles.row}
            accessibilityRole="button"
            accessibilityLabel="Xóa dữ liệu lưu trên máy"
          >
            <Text style={[styles.rowLabel, styles.danger]}>
              Xóa dữ liệu lưu trên máy
            </Text>
            <Chevron direction="right" size={13} color={colors.primary} />
          </TouchableOpacity>
        </View>

        <View style={styles.groupBox}>
          <Text style={styles.group}>Khác</Text>
          <TouchableOpacity onPress={() => toggle("terms")} activeOpacity={0.7} style={styles.row} accessibilityRole="button" accessibilityState={{ expanded: open === "terms" }}>
            <Text style={styles.rowLabel}>Điều khoản sử dụng</Text>
            <Chevron direction="right" size={13} color={colors.primary} />
          </TouchableOpacity>
          {open === "terms" ? (
            <View style={styles.panel}>
              <Text style={styles.longText}>{TERMS}</Text>
            </View>
          ) : null}
          <TouchableOpacity onPress={() => toggle("privacy")} activeOpacity={0.7} style={styles.row} accessibilityRole="button" accessibilityState={{ expanded: open === "privacy" }}>
            <Text style={styles.rowLabel}>Chính sách bảo mật</Text>
            <Chevron direction="right" size={13} color={colors.primary} />
          </TouchableOpacity>
          {open === "privacy" ? (
            <View style={styles.panel}>
              <Text style={styles.longText}>{PRIVACY}</Text>
            </View>
          ) : null}
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Phiên bản</Text>
            <Text style={styles.rowValue}>0.1.0</Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ToggleRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.primary, false: colors.line }}
        style={styles.toggle}
      />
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
  title: { flex: 1, fontSize: 18, lineHeight: 24, fontWeight: "800", fontFamily: fonts.extraBold, color: colors.ink, textAlign: "center" },
  list: { padding: 16, gap: 16, paddingBottom: spacing.xl, flexGrow: 1, minWidth: 0 },
  groupBox: { gap: 8, minWidth: 0, backgroundColor: colors.surface, borderRadius: 20, borderWidth: 1, borderColor: colors.line, padding: 16 },
  group: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800", fontFamily: fonts.extraBold,
    color: colors.primaryDark,
    flexShrink: 1,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    minWidth: 0,
    gap: 8,
  },
  rowLabel: { flex: 1, minWidth: 0, flexShrink: 1, fontSize: 14, lineHeight: 20, fontFamily: fonts.regular, color: colors.ink },
  rowValue: { fontSize: 12, color: colors.body, maxWidth: 140, fontFamily: fonts.regular },
  danger: { color: colors.closed, fontFamily: fonts.semiBold },
  toggle: { transform: [{ scaleX: 0.8 }, { scaleY: 0.8 }] },
  panel: {
    backgroundColor: colors.surfaceTint,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    padding: spacing.md,
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  fieldLabel: { fontSize: 14, lineHeight: 20, fontWeight: "700", fontFamily: fonts.bold, color: colors.ink },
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
    color: colors.ink,
    fontFamily: fonts.regular,
  },
  email: { fontSize: 14, color: colors.body, fontFamily: fonts.regular },
  hint: { fontSize: 12, color: colors.body, fontFamily: fonts.regular },
  btnDisabled: { opacity: 0.6 },
  subLabel: { fontSize: 14, lineHeight: 20, color: colors.ink, fontFamily: fonts.semiBold, marginTop: spacing.sm },
  subHint: { fontSize: 12, lineHeight: 16, color: colors.muted, fontFamily: fonts.regular, marginTop: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 16,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  chipOn: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  chipText: { fontSize: 14, lineHeight: 20, color: colors.body, fontFamily: fonts.semiBold },
  chipTextOn: { color: colors.surface, fontWeight: "700", fontFamily: fonts.bold },
  longText: { fontSize: 14, color: colors.body, fontFamily: fonts.regular, lineHeight: 20 },
});
