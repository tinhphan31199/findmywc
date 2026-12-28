import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import type { NearbyToilet } from "../types";
import { useHistory } from "./history";
import { useOffline } from "./offline";
import { useToast } from "./toast";

// Kho yêu thích tách theo tài khoản: mỗi login thấy đúng list của mình,
// khách (chưa login) dùng kho guest riêng.
const keyFor = (accountId: string | null) =>
  `wc_favorites_${accountId ?? "guest"}`;
const pendingKeyFor = (accountId: string) =>
  `wc_favorites_pending_${accountId}`;
const metaKeyFor = (accountId: string) => `wc_favorites_meta_${accountId}`;

export type PendingOp = "add" | "remove";
export type FavoritesSyncState = "idle" | "syncing" | "synced" | "error";

interface FavoritesMeta {
  initialized?: boolean;
  lastSyncedAt?: number | null;
}

interface FavoritesState {
  items: NearbyToilet[];
  ids: ReadonlySet<string>;
  accountId: string | null;
  loaded: boolean;
  pending: Record<string, PendingOp>;
  initialized: boolean;
  syncState: FavoritesSyncState;
  lastSyncedAt: number | null;
  syncError: string | null;
  load: () => Promise<void>;
  switchAccount: (accountId: string | null) => Promise<void>;
  toggle: (toilet: NearbyToilet) => void;
  has: (id: string) => boolean;
  markSyncStart: () => void;
  markSyncError: (message: string) => void;
  markSynced: () => void;
  markPendingDone: (toiletId: string, op: PendingOp) => void;
  applySyncSnapshot: (
    items: NearbyToilet[],
    pending: Record<string, PendingOp>,
    initialized: boolean,
  ) => void;
}

let switchSeq = 0;

function parseItems(raw: string | null): NearbyToilet[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (t): t is NearbyToilet => !!t && typeof t.id === "string",
    );
  } catch {
    return [];
  }
}

function parsePending(raw: string | null): Record<string, PendingOp> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, PendingOp> = {};
    for (const [id, op] of Object.entries(parsed)) {
      if (op === "add" || op === "remove") out[id] = op;
    }
    return out;
  } catch {
    return {};
  }
}

function parseMeta(raw: string | null): FavoritesMeta {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    return {
      initialized: parsed.initialized === true,
      lastSyncedAt:
        typeof parsed.lastSyncedAt === "number"
          ? parsed.lastSyncedAt
          : null,
    };
  } catch {
    return {};
  }
}

export const useFavorites = create<FavoritesState>((set, get) => ({
  items: [],
  ids: new Set<string>(),
  accountId: null,
  loaded: false,
  pending: {},
  initialized: false,
  syncState: "idle",
  lastSyncedAt: null,
  syncError: null,
  load: async () => {
    if (get().loaded) return;
    await get().switchAccount(get().accountId);
  },
  switchAccount: async (accountId) => {
    const seq = ++switchSeq;
    try {
      let raw = await AsyncStorage.getItem(keyFor(accountId));
      if (!raw && accountId === null) {
        // Nhận dữ liệu guest cũ (key chung trước đây) sang kho guest mới.
        raw = await AsyncStorage.getItem("wc_favorites");
        if (raw) {
          await AsyncStorage.setItem(keyFor(null), raw).catch(() => {});
          await AsyncStorage.removeItem("wc_favorites").catch(() => {});
        }
      }
      const [pendingRaw, metaRaw] = await Promise.all([
        accountId === null
          ? Promise.resolve(null)
          : AsyncStorage.getItem(pendingKeyFor(accountId)),
        accountId === null
          ? Promise.resolve(null)
          : AsyncStorage.getItem(metaKeyFor(accountId)),
      ]);
      if (seq !== switchSeq) return;
      const items = parseItems(raw);
      const pending = parsePending(pendingRaw);
      const meta = parseMeta(metaRaw);
      set({
        items,
        ids: new Set(items.map((t) => t.id)),
        accountId,
        loaded: true,
        pending,
        initialized: accountId !== null && meta.initialized === true,
        lastSyncedAt:
          accountId !== null ? (meta.lastSyncedAt ?? null) : null,
        syncState: "idle",
        syncError: null,
      });
    } catch {
      if (seq !== switchSeq) return;
      set({
        items: [],
        ids: new Set<string>(),
        accountId,
        loaded: true,
        pending: {},
        initialized: false,
        lastSyncedAt: null,
        syncState: "idle",
        syncError: null,
      });
    }
  },
  toggle: (toilet) => {
    const state = get();
    const exists = state.ids.has(toilet.id);
    const items = exists
      ? state.items.filter((t) => t.id !== toilet.id)
      : [...state.items, toilet];
    const ids = new Set(state.ids);
    if (exists) ids.delete(toilet.id);
    else ids.add(toilet.id);
    if (!exists) {
      // Cache ngay để xem chi tiết/yêu thích khi mất mạng.
      useOffline.getState().cacheNearbyItems([toilet]);
    }
    let pending = state.pending;
    if (state.accountId !== null) {
      pending = {
        ...state.pending,
        [toilet.id]: exists ? "remove" : "add",
      };
      AsyncStorage.setItem(
        pendingKeyFor(state.accountId),
        JSON.stringify(pending),
      ).catch(() => {});
    }
    const hasPending =
      state.accountId !== null && Object.keys(pending).length > 0;
    set({
      items,
      ids,
      pending,
      syncError: null,
      syncState:
        state.syncState === "syncing"
          ? "syncing"
          : hasPending
            ? "idle"
            : state.syncState,
    });
    AsyncStorage.setItem(
      keyFor(state.accountId),
      JSON.stringify(items),
    ).catch(() => {});
    // Bấm tim -> toast trên tab bar + ghi lịch sử. Bỏ yêu thích thì
    // kèm Hoàn tác 5s (bấm là thêm lại).
    const title = toilet.name ?? "Nhà vệ sinh công cộng";
    useToast
      .getState()
      .show(
        exists ? `Đã bỏ yêu thích ${title}` : `Đã yêu thích ${title}`,
        exists
          ? { label: "Hoàn tác", onPress: () => get().toggle(toilet) }
          : undefined,
      );
    useHistory
      .getState()
      .log(exists ? "unfavorite" : "favorite", title, null, toilet.id);
  },
  has: (id) => get().ids.has(id),
  markSyncStart: () => set({ syncState: "syncing", syncError: null }),
  markSyncError: (message) => {
    if (!get().loaded || get().accountId === null) return;
    set({ syncState: "error", syncError: message });
  },
  markSynced: () => {
    const state = get();
    const now = Date.now();
    set({
      syncState: "synced",
      syncError: null,
      lastSyncedAt: now,
      initialized: true,
    });
    if (state.accountId !== null) {
      AsyncStorage.setItem(
        metaKeyFor(state.accountId),
        JSON.stringify({ initialized: true, lastSyncedAt: now }),
      ).catch(() => {});
    }
  },
  markPendingDone: (toiletId, op) => {
    const state = get();
    if (state.pending[toiletId] !== op) return;
    const pending = { ...state.pending };
    delete pending[toiletId];
    set({ pending });
    if (state.accountId !== null) {
      AsyncStorage.setItem(
        pendingKeyFor(state.accountId),
        JSON.stringify(pending),
      ).catch(() => {});
    }
  },
  applySyncSnapshot: (items, pending, initialized) => {
    const state = get();
    set({
      items,
      ids: new Set(items.map((t) => t.id)),
      pending,
      initialized,
      loaded: true,
      syncError: null,
    });
    if (state.accountId === null) return;
    AsyncStorage.setItem(
      keyFor(state.accountId),
      JSON.stringify(items),
    ).catch(() => {});
    AsyncStorage.setItem(
      pendingKeyFor(state.accountId),
      JSON.stringify(pending),
    ).catch(() => {});
    AsyncStorage.setItem(
      metaKeyFor(state.accountId),
      JSON.stringify({
        initialized,
        lastSyncedAt: state.lastSyncedAt,
      }),
    ).catch(() => {});
  },
}));
