import { create } from "zustand";

interface ConnectivityState {
  online: boolean;
  checked: boolean;
  lastOnlineAt: number | null;
  lastOfflineAt: number | null;
  reconnectSeq: number;
  setOnline: () => void;
  setOffline: () => void;
}

export const useConnectivity = create<ConnectivityState>((set) => ({
  online: true,
  checked: false,
  lastOnlineAt: null,
  lastOfflineAt: null,
  reconnectSeq: 0,
  setOnline: () =>
    set((s) => {
      const wasOffline = !s.online;
      return {
        online: true,
        checked: true,
        lastOnlineAt: Date.now(),
        reconnectSeq: wasOffline ? s.reconnectSeq + 1 : s.reconnectSeq,
      };
    }),
  setOffline: () =>
    set((s) => ({
      online: false,
      checked: true,
      lastOfflineAt: s.lastOfflineAt ?? Date.now(),
    })),
}));

export function reportNetworkSuccess(): void {
  useConnectivity.getState().setOnline();
}

export function reportNetworkFailure(): void {
  useConnectivity.getState().setOffline();
}
