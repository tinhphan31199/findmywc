import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import {
  ApiError,
  clearTokens,
  clearTokensAndRevokeSession,
  getToken,
  refreshAccessToken,
  setAnonymousReauth,
  setSessionExpiredListener,
} from "../services/api";
import { mintAnonymousToken } from "../services/session";
import { kickToLoginExpired } from "../navigation/ref";
import { userApi } from "../services/user";
import type { TabKey } from "../components/BottomNav";
import { useNotiDialog } from "./dialog";
import { useAvatar } from "./avatar";
import { useFavorites } from "./favorites";
import { useHistory } from "./history";
import { useSettings } from "./settings";


const ONBOARDED_KEY = "wc_onboarded";
const SESSION_KEY = "wc_session";

interface SessionState {
  loaded: boolean;
  hasOnboarded: boolean;
  signedIn: boolean;
  userId: string | null;
  name: string;
  email: string;
  activeTab: TabKey;
  load: () => Promise<void>;
  completeOnboarding: () => void;
  signIn: (
    name: string,
    email: string,
    userId?: string | null,
    remember?: boolean,
  ) => Promise<void>;
  setName: (name: string) => void;
  signOut: (notifyServer?: boolean) => void;
  setTab: (tab: TabKey) => void;
}

export const useSession = create<SessionState>((set) => ({
  loaded: false,
  hasOnboarded: false,
  signedIn: false,
  userId: null,
  // Không có thông tin trong token thì để trống, không dùng tên/email giả.
  name: "",
  email: "",
  activeTab: "home",
  load: async () => {
    try {
      const [o, s] = await Promise.all([
        AsyncStorage.getItem(ONBOARDED_KEY),
        AsyncStorage.getItem(SESSION_KEY),
      ]);
      const session = s ? JSON.parse(s) : null;
      // Chỉ tài khoản có email mới là đã đăng nhập; wc_session cũ từng
      // lưu token ẩn danh (không email) -> coi như khách.
      const account = session?.email ? session : null;
      const userId: string | null = account?.userId ?? null;
      set({
        loaded: true,
        hasOnboarded: o === "1",
        signedIn: !!account,
        userId,
        name: account?.name ?? "",
        email: account?.email ?? "",
      });
      if (session && !account) {
        AsyncStorage.removeItem(SESSION_KEY).catch(() => {});
      }
      // Kho local (yêu thích / lịch sử) theo đúng tài khoản đã login,
      // đồng thời nạp cài đặt đã lưu (đơn vị, bán kính...).
      useFavorites.getState().switchAccount(userId);
      useHistory.getState().switchAccount(userId);
      useAvatar.getState().switchAccount(userId);
      useSettings.getState().load();
      // Tên + email chuẩn lấy từ API theo token (fail-soft khi offline).
      // Mất access token nhưng còn refresh token thì đổi access mới trước.
      let token = await getToken();
      if (!token && account) token = await refreshAccessToken();
      if (token) {
        try {
          const me = await userApi.me();
          if (me.email) {
            const profile = {
              name: me.name ?? "",
              email: me.email,
              userId: me.id,
            };
            set({ ...profile, signedIn: true });
            AsyncStorage.setItem(SESSION_KEY, JSON.stringify(profile)).catch(
              () => {},
            );
            useFavorites.getState().switchAccount(me.id);
            useHistory.getState().switchAccount(me.id);
            useAvatar.getState().switchAccount(me.id);
          } else if (account) {
            // Token ẩn danh (không email) nhưng còn wc_session cũ -> về khách.
            set({ signedIn: false, name: "", email: "", userId: null });
            AsyncStorage.removeItem(SESSION_KEY).catch(() => {});
            useFavorites.getState().switchAccount(null);
            useHistory.getState().switchAccount(null);
            useAvatar.getState().switchAccount(null);
          }
        } catch (e) {
          if (e instanceof ApiError && e.status === 401) {
            // Server từ chối dứt khoát -> phiên hết hạn, đá về Login.
            // Nếu /auth/refresh vừa 401 thì listener đã xử lý (no-op).
            handleSessionExpired();
          }
          // Offline / lỗi tạm thời: giữ tên/email đã lưu local.
        }
      } else if (account) {
        // Còn tài khoản đã lưu nhưng không còn token nào dùng được.
        handleSessionExpired();
      }
    } catch {
      set({ loaded: true });
    }
  },
  completeOnboarding: () => {
    AsyncStorage.setItem(ONBOARDED_KEY, "1").catch(() => {});
    set({ hasOnboarded: true });
  },
  signIn: (name, email, userId = null, remember = true) => {
    // remember=false: phiên chỉ sống trong RAM, restart app là về khách.
    if (remember) {
      AsyncStorage.setItem(
        SESSION_KEY,
        JSON.stringify({ name, email, userId }),
      ).catch(() => {});
    }
    set({ signedIn: !!email, name, email, userId });
    // Đổi tài khoản -> đổi sang kho yêu thích / lịch sử của tài khoản đó.
    // Trả Promise để auth chờ chuyển kho xong mới phát lại hành động đang chờ.
    const switching = Promise.all([
      useFavorites.getState().switchAccount(userId),
      useHistory.getState().switchAccount(userId),
      useAvatar.getState().switchAccount(userId),
    ]);
    return switching.then(() => undefined);
  },
  setName: (name) => {
    const { email, userId } = useSession.getState();
    AsyncStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ name, email, userId }),
    ).catch(() => {});
    useSession.setState({ name });
  },
  signOut: (notifyServer = true) => {
    AsyncStorage.removeItem(SESSION_KEY).catch(() => {});
    // Drop JWT + refresh trong SecureStore, nếu không call auth vẫn dùng token cũ.
    // Chủ động đăng xuất thì thu hồi thêm phiên trên server (best-effort).
    if (notifyServer) {
      clearTokensAndRevokeSession().catch(() => {
        clearTokens().catch(() => {});
      });
    } else {
      clearTokens().catch(() => {});
    }
    set({ signedIn: false, userId: null, name: "", email: "", activeTab: "home" });
    // Về chế độ khách: kho local của guest, API sau đó dùng device token mới.
    useFavorites.getState().switchAccount(null);
    useHistory.getState().switchAccount(null);
    useAvatar.getState().switchAccount(null);
  },
  setTab: (activeTab) => set({ activeTab }),
}));

// Phiên đăng nhập hết hạn dứt khoát (refresh token bị từ chối / bị admin đá /
// mất token): xoá tài khoản local, về kho khách, báo modal hết phiên và đưa
// user ra màn Login. Bỏ qua token ẩn danh của khách (signedIn=false).
function handleSessionExpired(): void {
  const state = useSession.getState();
  if (!state.signedIn) return;
  const email = state.email || undefined;
  // Không gọi /auth/logout: phiên đã bị thu hồi/hết hạn phía server.
  state.signOut(false);
  useNotiDialog.getState().show({
    title: "Hết phiên đăng nhập",
    body: "Vui lòng đăng nhập lại để tiếp tục.",
    icon: "clock",
    actions: [
      {
        label: "Đăng nhập",
        onPress: () => kickToLoginExpired(email),
      },
    ],
  });
  kickToLoginExpired(email);
}

// Đăng ký listener để mọi request 401 (kể cả upload ảnh) đều được đá về
// Login khi refresh thất bại dứt khoát.
setSessionExpiredListener(handleSessionExpired);

// Khách gặp 401 (token ẩn danh cũ/hết hạn): cấp lại token ẩn danh rồi retry.
setAnonymousReauth(mintAnonymousToken, () => useSession.getState().signedIn);
