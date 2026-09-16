import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { clearTokens, getToken } from "../services/api";
import { userApi } from "../services/user";
import type { TabKey } from "../components/BottomNav";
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
  ) => void;
  setName: (name: string) => void;
  signOut: () => void;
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
      const userId: string | null = session?.userId ?? null;
      set({
        loaded: true,
        hasOnboarded: o === "1",
        signedIn: !!session,
        userId,
        name: session?.name ?? "",
        email: session?.email ?? "",
      });
      // Kho local (yêu thích / lịch sử) theo đúng tài khoản đã login,
      // đồng thời nạp cài đặt đã lưu (đơn vị, bán kính...).
      useFavorites.getState().switchAccount(userId);
      useHistory.getState().switchAccount(userId);
      useSettings.getState().load();
      // Tên + email chuẩn lấy từ API theo token (fail-soft khi offline).
      const token = await getToken();
      if (token) {
        try {
          const me = await userApi.me();
          if (me.email) {
            const profile = {
              name: me.name ?? "",
              email: me.email,
              userId: me.id,
            };
            set(profile);
            AsyncStorage.setItem(SESSION_KEY, JSON.stringify(profile)).catch(
              () => {},
            );
            useFavorites.getState().switchAccount(me.id);
            useHistory.getState().switchAccount(me.id);
          } else {
            // Token ẩn danh: không có tên/email -> để trống.
            set({ name: "", email: "" });
          }
        } catch {
          // Offline: giữ tên/email đã lưu local.
        }
      } else if (!session) {
        set({ name: "", email: "", userId: null });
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
    set({ signedIn: true, name, email, userId });
    // Đổi tài khoản -> đổi sang kho yêu thích / lịch sử của tài khoản đó.
    useFavorites.getState().switchAccount(userId);
    useHistory.getState().switchAccount(userId);
  },
  setName: (name) => {
    const { email, userId } = useSession.getState();
    AsyncStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ name, email, userId }),
    ).catch(() => {});
    useSession.setState({ name });
  },
  signOut: () => {
    AsyncStorage.removeItem(SESSION_KEY).catch(() => {});
    // Drop JWT + refresh trong SecureStore, nếu không call auth vẫn dùng token cũ.
    clearTokens().catch(() => {});
    set({ signedIn: false, userId: null, activeTab: "home" });
    // Về chế độ khách: kho local của guest, API sau đó dùng device token mới.
    useFavorites.getState().switchAccount(null);
    useHistory.getState().switchAccount(null);
  },
  setTab: (activeTab) => set({ activeTab }),
}));
