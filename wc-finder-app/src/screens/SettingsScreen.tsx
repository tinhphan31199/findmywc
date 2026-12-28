import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as Application from "expo-application";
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
import { syncFavorites } from "../services/favoriteSync";
import { downloadOfflineArea } from "../services/offlineSync";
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
import { useConnectivity } from "../stores/connectivity";
import { useFavorites } from "../stores/favorites";
import { useMapStore } from "../stores/mapStore";
import { useOffline } from "../stores/offline";
import { useSession } from "../stores/session";
import { useSettings, type DistanceUnit } from "../stores/settings";
import { timeAgo } from "../utils/format";
import { clearLocalData } from "../utils/localData";
import { colors, fonts, spacing } from "../theme";
import { ArtButton } from "../components/ArtButton";
import { BackButton, Chevron } from "../components/icons";
import { ArtIcon } from "../components/ArtIcon";
import { HeroBanner } from "../components/HeroBanner";
import { SETTINGS_HERO } from "../assets/heroArtSource";
import { noti } from "../utils/noti";
import { useNotiDialog } from "../stores/dialog";

type Props = NativeStackScreenProps<RootStackParamList, "Settings">;

const RADII = [500, 1000, 2000, 5000];
// Số phiên bản thật từ native build (app.json version / versionName).
const APP_VERSION = Application.nativeApplicationVersion ?? "0.1.0";
const UNITS: { value: DistanceUnit; label: string }[] = [
  { value: "auto", label: "Tự động" },
  { value: "m", label: "Mét" },
  { value: "km", label: "Kilômét" },
];

function radiusLabel(radius: number): string {
  const r = Math.max(100, Math.min(10000, Math.round(radius)));
  if (r < 1000) return `${r} m`;
  return r % 1000 === 0 ? `${r / 1000} km` : `${(r / 1000).toFixed(1)} km`;
}

// Màn Cài đặt: mọi mục đều có hiệu lực thật (lưu local hoặc gọi API).
export function SettingsScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);

  const name = useSession((s) => s.name);
  const email = useSession((s) => s.email);
  const signedIn = useSession((s) => s.signedIn);
  const userId = useSession((s) => s.userId);
  const setName = useSession((s) => s.setName);

  const distanceUnit = useSettings((s) => s.distanceUnit);
  const setDistanceUnit = useSettings((s) => s.setDistanceUnit);
  const defaultRadius = useSettings((s) => s.defaultRadius);
  const setDefaultRadius = useSettings((s) => s.setDefaultRadius);

  const online = useConnectivity((s) => s.online);
  const center = useMapStore((s) => s.center);
  const userLocation = useMapStore((s) => s.userLocation);
  const filterRadius = useMapStore((s) => s.filters.radius);
  const savedCount = useOffline((s) => Object.keys(s.toilets).length);
  const lastSavedAt = useOffline((s) => s.lastSavedAt);
  const lastDownload = useOffline((s) => s.lastDownload);
  const downloading = useOffline((s) => s.downloading);
  const downloadProgress = useOffline((s) => s.downloadProgress);
  const syncState = useFavorites((s) => s.syncState);
  const pendingCount = useFavorites((s) => Object.keys(s.pending).length);
  const lastSyncedAt = useFavorites((s) => s.lastSyncedAt);
  const syncError = useFavorites((s) => s.syncError);
  const [favBusy, setFavBusy] = useState(false);
  const favSyncing = syncState === "syncing" || favBusy;
  const downloadRadius = filterRadius || defaultRadius || 2000;
  const hasCenter = Boolean(center ?? userLocation);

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

  const downloadCurrentArea = async () => {
    if (useOffline.getState().downloading) return;
    if (!useConnectivity.getState().online) {
      noti(
        "Đang ngoại tuyến",
        "Cần kết nối mạng để tải WC quanh khu vực này.",
      );
      return;
    }
    const map = useMapStore.getState();
    const target = map.center ?? map.userLocation;
    if (!target) {
      noti("Chưa có vị trí", "Mở bản đồ để xác định khu vực cần lưu trước.");
      return;
    }
    const radius =
      map.filters.radius || useSettings.getState().defaultRadius || 2000;
    try {
      const res = await downloadOfflineArea(target, radius);
      if (res.count === 0) {
        noti(
          "Không có WC nào",
          `Không tìm thấy WC nào trong bán kính ${radiusLabel(res.radius)} để lưu.`,
        );
      } else {
        noti(
          "Đã lưu khu vực",
          `Đã lưu ${res.count} WC trong bán kính ${radiusLabel(res.radius)} để xem khi mất mạng.`,
        );
      }
    } catch (e) {
      noti(
        "Chưa lưu được",
        e instanceof Error && e.message
          ? e.message
          : "Kiểm tra kết nối mạng rồi thử lại.",
      );
    }
  };

  const syncFavoritesNow = async () => {
    if (favBusy || useFavorites.getState().syncState === "syncing") return;
    if (!signedIn || !userId) {
      noti("Cần đăng nhập", "Đăng nhập để đồng bộ yêu thích giữa các thiết bị.");
      navigation.navigate("Login");
      return;
    }
    if (!useConnectivity.getState().online) {
      noti(
        "Đang ngoại tuyến",
        "Thay đổi yêu thích sẽ tự đồng bộ khi có mạng.",
      );
      return;
    }
    setFavBusy(true);
    try {
      const map = useMapStore.getState();
      const res = await syncFavorites(userId, map.userLocation ?? map.center);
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
      setFavBusy(false);
    }
  };

  const confirmClearOffline = () => {
    useNotiDialog.getState().show({
      title: "Xóa WC đã lưu ngoại tuyến",
      body: "Xoá toàn bộ WC và chi tiết đã tải trên máy để dùng ngoại tuyến? Yêu thích và tài khoản vẫn giữ nguyên.",
      actions: [
        { label: "Hủy", style: "cancel" },
        {
          label: "Xóa",
          style: "danger",
          onPress: async () => {
            try {
              await useOffline.getState().clearOffline();
              qc.removeQueries({ queryKey: ["nearby"] });
              qc.removeQueries({ queryKey: ["toilet"] });
              noti(
                "Đã xóa",
                "Dữ liệu WC dùng ngoại tuyến đã được xoá khỏi máy.",
              );
            } catch {
              noti(
                "Lỗi",
                "Không xoá được dữ liệu ngoại tuyến, thử lại sau.",
              );
            }
          },
        },
      ],
    });
  };

  const favSyncHint = !signedIn
    ? "Đăng nhập để đồng bộ yêu thích giữa các thiết bị."
    : !online
      ? pendingCount > 0
        ? `Ngoại tuyến · ${pendingCount} thay đổi chờ đồng bộ khi có mạng.`
        : "Ngoại tuyến · yêu thích đã lưu trên máy vẫn dùng được."
      : favSyncing
        ? "Đang đồng bộ yêu thích..."
        : syncState === "error"
          ? `Lỗi đồng bộ: ${syncError ?? "thử lại sau."}`
          : pendingCount > 0
            ? `${pendingCount} thay đổi chờ đồng bộ · chạm để đồng bộ ngay.`
            : lastSyncedAt
              ? `Đã đồng bộ ${timeAgo(new Date(lastSyncedAt).toISOString())} · chạm để làm mới.`
              : "Chạm để đồng bộ danh sách yêu thích với tài khoản.";

  const downloadHint = downloading
    ? downloadProgress && downloadProgress.total > 0
      ? `Đang lưu ${downloadProgress.loaded}/${downloadProgress.total} WC trong bán kính ${radiusLabel(downloadRadius)}...`
      : `Đang lưu WC trong bán kính ${radiusLabel(downloadRadius)}...`
    : !online
      ? `Cần kết nối mạng · bán kính ${radiusLabel(downloadRadius)}`
      : !hasCenter
        ? "Chưa xác định được tâm bản đồ"
        : `Bán kính ${radiusLabel(downloadRadius)} · tối đa 1.000 WC, dùng được khi mất mạng`;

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
              // Xoá tài khoản đã xoá luôn phiên trên server.
              useSession.getState().signOut(false);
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
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <HeroBanner source={SETTINGS_HERO.source} height={148} />
        <View style={styles.groupBox}>
          <Text style={styles.group}>Tài khoản</Text>

          {!signedIn ? (
            <TouchableOpacity
              onPress={() => navigation.navigate("Login")}
              activeOpacity={0.7}
              style={styles.row}
              accessibilityRole="button"
              accessibilityLabel="Đăng nhập tài khoản"
            >
              <View style={styles.rowIcon}>
                <ArtIcon name="user" size={24} />
              </View>
              <Text style={styles.rowLabel}>Đăng nhập / Tạo tài khoản</Text>
              <Chevron direction="right" size={13} color={colors.primary} />
            </TouchableOpacity>
          ) : (
            <>
              <TouchableOpacity onPress={() => { setDraftName(name); toggle("profile"); }} activeOpacity={0.7} style={styles.row} accessibilityRole="button" accessibilityState={{ expanded: open === "profile" }}>
                <View style={styles.rowIcon}>
                  <ArtIcon name="user" size={24} />
                </View>
                <Text style={styles.rowLabel}>Thông tin cá nhân</Text>
                <Text style={styles.rowValue} numberOfLines={1}>{name}</Text>
                <Chevron direction={open === "profile" ? "down" : "right"} size={13} color={colors.primary} />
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
                  <ArtButton
                    art="setSaveName"
                    onPress={saveName}
                    accessibilityLabel="Lưu tên"
                  />
                </View>
              ) : null}

              <TouchableOpacity onPress={() => toggle("password")} activeOpacity={0.7} style={styles.row} accessibilityRole="button" accessibilityState={{ expanded: open === "password" }}>
                <View style={styles.rowIcon}>
                  <ArtIcon name="lock" size={24} />
                </View>
                <Text style={styles.rowLabel}>Đổi mật khẩu</Text>
                <Chevron direction={open === "password" ? "down" : "right"} size={13} color={colors.primary} />
              </TouchableOpacity>
              {open === "password" ? (
                <View style={styles.panel}>
                  {!codeSent ? (
                    <>
                      <Text style={styles.hint}>
                        {`Mã xác nhận sẽ gửi tới ${email}.`}
                      </Text>
                      <ArtButton
                        art={passBusy ? "setSendCodeBusy" : "setSendCode"}
                        onPress={sendCode}
                        disabled={passBusy}
                        accessibilityLabel="Gửi mã xác nhận"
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
                      <Text style={styles.fieldLabel}>Mật khẩu mới (từ 8 ký tự)</Text>
                      <TextInput
                        style={styles.input}
                        value={newPass}
                        onChangeText={setNewPass}
                        secureTextEntry
                        maxLength={PASSWORD_MAX}
                        placeholder="••••••"
                        placeholderTextColor={colors.muted}
                      />
                      <ArtButton
                        art={passBusy ? "setChangePassBusy" : "setChangePass"}
                        onPress={submitNewPass}
                        disabled={passBusy}
                        accessibilityLabel="Đổi mật khẩu"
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
                <View style={[styles.rowIcon, styles.rowIconDanger]}>
                  <ArtIcon name="trash" size={24} />
                </View>
                <Text style={[styles.rowLabel, styles.danger]}>Xóa tài khoản</Text>
                <Chevron direction="right" size={13} color={colors.primary} />
              </TouchableOpacity>
            </>
          )}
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
            <View style={styles.rowIcon}>
              <ArtIcon name="broom" size={24} />
            </View>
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
            <View style={[styles.rowIcon, styles.rowIconDanger]}>
              <ArtIcon name="trash" size={24} />
            </View>
            <Text style={[styles.rowLabel, styles.danger]}>
              Xóa dữ liệu lưu trên máy
            </Text>
            <Chevron direction="right" size={13} color={colors.primary} />
          </TouchableOpacity>
        </View>

        <View style={styles.groupBox}>
          <Text style={styles.group}>Ngoại tuyến</Text>
          <View style={styles.offlineStatusRow}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: online ? colors.ok : colors.amber },
              ]}
            />
            <Text style={styles.offlineStatusText}>
              {online
                ? "Đang có mạng · WC xem trên bản đồ được tự động lưu vào máy."
                : "Đang ngoại tuyến · đang dùng dữ liệu WC đã lưu trên máy."}
            </Text>
          </View>
          <View style={styles.offlineStats}>
            <View style={styles.offlineStat}>
              <Text style={styles.offlineStatValue}>{savedCount}</Text>
              <Text style={styles.offlineStatLabel}>WC đã lưu trên máy</Text>
            </View>
            <View style={styles.offlineStat}>
              <Text style={styles.offlineStatValue} numberOfLines={1}>
                {lastSavedAt
                  ? timeAgo(new Date(lastSavedAt).toISOString())
                  : "Chưa có"}
              </Text>
              <Text style={styles.offlineStatLabel}>Cập nhật gần nhất</Text>
            </View>
          </View>
          <Text style={styles.hint}>
            {lastDownload
              ? `Khu vực đã tải: ${lastDownload.count} WC, bán kính ${radiusLabel(lastDownload.radius)} · ${timeAgo(new Date(lastDownload.savedAt).toISOString())}.`
              : "Chưa lưu khu vực nào theo bán kính. Bấm bên dưới hoặc “Lưu khu vực” ở Trang chủ."}
          </Text>
          <TouchableOpacity
            onPress={downloadCurrentArea}
            activeOpacity={0.7}
            disabled={downloading}
            style={styles.row}
            accessibilityRole="button"
            accessibilityLabel="Lưu WC quanh khu vực bản đồ hiện tại"
            accessibilityState={{ disabled: downloading, busy: downloading }}
          >
            <View style={styles.rowIcon}>
              <ArtIcon name="pin" size={24} />
            </View>
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle}>
                Lưu WC quanh khu vực hiện tại
              </Text>
              <Text style={styles.rowHint} numberOfLines={2}>
                {downloadHint}
              </Text>
            </View>
            {downloading ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Chevron direction="right" size={13} color={colors.primary} />
            )}
          </TouchableOpacity>
          <TouchableOpacity
            onPress={syncFavoritesNow}
            activeOpacity={0.7}
            disabled={favSyncing}
            style={styles.row}
            accessibilityRole="button"
            accessibilityLabel="Đồng bộ yêu thích ngay"
            accessibilityState={{ disabled: favSyncing, busy: favSyncing }}
          >
            <View style={styles.rowIcon}>
              <ArtIcon name="heart" size={24} />
            </View>
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle}>Đồng bộ yêu thích ngay</Text>
              <Text style={styles.rowHint} numberOfLines={2}>
                {favSyncHint}
              </Text>
            </View>
            {favSyncing ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Chevron direction="right" size={13} color={colors.primary} />
            )}
          </TouchableOpacity>
          {savedCount > 0 ? (
            <TouchableOpacity
              onPress={confirmClearOffline}
              activeOpacity={0.7}
              style={styles.row}
              accessibilityRole="button"
              accessibilityLabel="Xóa WC đã lưu ngoại tuyến"
            >
              <View style={[styles.rowIcon, styles.rowIconDanger]}>
                <ArtIcon name="trash" size={24} />
              </View>
              <Text style={[styles.rowLabel, styles.danger]}>
                Xóa WC đã lưu ngoại tuyến
              </Text>
              <Chevron direction="right" size={13} color={colors.primary} />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.groupBox}>
          <Text style={styles.group}>Khác</Text>
          <TouchableOpacity onPress={() => navigation.navigate("Legal", { doc: "terms" })} activeOpacity={0.7} style={styles.row} accessibilityRole="button">
            <View style={styles.rowIcon}>
              <ArtIcon name="document" size={24} />
            </View>
            <Text style={styles.rowLabel}>Điều khoản sử dụng</Text>
            <Chevron direction="right" size={13} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigation.navigate("Legal", { doc: "privacy" })} activeOpacity={0.7} style={styles.row} accessibilityRole="button">
            <View style={styles.rowIcon}>
              <ArtIcon name="shield" size={24} />
            </View>
            <Text style={styles.rowLabel}>Chính sách bảo mật</Text>
            <Chevron direction="right" size={13} color={colors.primary} />
          </TouchableOpacity>
          <View style={styles.row}>
            <View style={styles.rowIcon}>
              <ArtIcon name="gear" size={24} />
            </View>
            <Text style={styles.rowLabel}>Phiên bản</Text>
            <Text style={styles.rowValue}>{APP_VERSION}</Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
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
  list: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xl, flexGrow: 1, minWidth: 0 },
  groupBox: { gap: spacing.sm, minWidth: 0, backgroundColor: colors.surface, borderRadius: 20, borderWidth: 1, borderColor: colors.line, padding: spacing.lg },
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
    minHeight: 52,
    minWidth: 0,
    gap: 10,
  },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  rowIconDanger: { backgroundColor: colors.roseBg },
  rowLabel: { flex: 1, minWidth: 0, flexShrink: 1, fontSize: 14, lineHeight: 20, fontFamily: fonts.regular, color: colors.ink },
  rowBody: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontSize: 14, lineHeight: 20, fontFamily: fonts.regular, color: colors.ink },
  rowHint: { fontSize: 11, lineHeight: 15, fontFamily: fonts.regular, color: colors.muted },
  rowValue: { fontSize: 12, color: colors.body, maxWidth: 140, fontFamily: fonts.regular },
  offlineStatusRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
  offlineStatusText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fonts.medium,
    color: colors.body,
  },
  offlineStats: {
    flexDirection: "row",
    gap: spacing.sm,
    backgroundColor: colors.surfaceTint,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
  },
  offlineStat: { flex: 1, minWidth: 0, gap: 2 },
  offlineStatValue: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fonts.extraBold,
    fontWeight: "800",
    color: colors.ink,
  },
  offlineStatLabel: {
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.regular,
    color: colors.body,
  },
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
});
