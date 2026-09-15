import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import type { TabKey } from "../components/BottomNav";


const ONBOARDED_KEY = "wc_onboarded";
const SESSION_KEY = "wc_session";

interface SessionState {
  loaded: boolean;
  hasOnboarded: boolean;
  signedIn: boolean;
  name: string;
  email: string;
  activeTab: TabKey;
  load: () => Promise<void>;
  completeOnboarding: () => void;
  signIn: (name: string, email: string) => void;
  signOut: () => void;
  setTab: (tab: TabKey) => void;
}

export const useSession = create<SessionState>((set) => ({
  loaded: false,
  hasOnboarded: false,
  signedIn: false,
  name: "Nguyễn Minh Anh",
  email: "minhanh@email.com",
  activeTab: "home",
  load: async () => {
    try {
      const [o, s] = await Promise.all([
        AsyncStorage.getItem(ONBOARDED_KEY),
        AsyncStorage.getItem(SESSION_KEY),
      ]);
      const session = s ? JSON.parse(s) : null;
      set({
        loaded: true,
        hasOnboarded: o === "1",
        signedIn: !!session,
        name: session?.name ?? "Nguyễn Minh Anh",
        email: session?.email ?? "minhanh@email.com",
      });
    } catch {
      set({ loaded: true });
    }
  },
  completeOnboarding: () => {
    AsyncStorage.setItem(ONBOARDED_KEY, "1").catch(() => {});
    set({ hasOnboarded: true });
  },
  signIn: (name, email) => {
    AsyncStorage.setItem(SESSION_KEY, JSON.stringify({ name, email })).catch(
      () => {},
    );
    set({ signedIn: true, name, email });
  },
  signOut: () => {
    AsyncStorage.removeItem(SESSION_KEY).catch(() => {});
    // Drop the JWT too, otherwise authed calls keep using the old token.
    AsyncStorage.removeItem("wc_token").catch(() => {});
    set({ signedIn: false, activeTab: "home" });
  },
  setTab: (activeTab) => set({ activeTab }),
}));
