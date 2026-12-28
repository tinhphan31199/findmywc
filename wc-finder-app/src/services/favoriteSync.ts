import { userApi } from "./user";
import { useConnectivity } from "../stores/connectivity";
import { useFavorites, type PendingOp } from "../stores/favorites";
import { useOffline } from "../stores/offline";
import { useSession } from "../stores/session";
import type { NearbyToilet } from "../types";

export interface FavoriteSyncResult {
  ok: boolean;
  skipped?: boolean;
  synced: number;
  pending: number;
  error?: string;
}

export interface SyncLocation {
  latitude: number;
  longitude: number;
}

const flights = new Map<string, Promise<FavoriteSyncResult>>();
const MAX_ROUNDS = 3;

function stillActive(accountId: string): boolean {
  const session = useSession.getState();
  if (!session.signedIn || session.userId !== accountId) return false;
  const fav = useFavorites.getState();
  return fav.loaded && fav.accountId === accountId;
}

function isNotFound(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  return (error as { status?: unknown }).status === 404;
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

function toMap(items: NearbyToilet[]): Map<string, NearbyToilet> {
  const map = new Map<string, NearbyToilet>();
  for (const item of items) {
    if (item && typeof item.id === "string") map.set(item.id, item);
  }
  return map;
}

function reconcile(
  remote: NearbyToilet[],
  local: NearbyToilet[],
  pending: Record<string, PendingOp>,
  initialized: boolean,
): { items: NearbyToilet[]; pending: Record<string, PendingOp> } {
  const remoteById = toMap(remote);
  const localById = toMap(local);
  const nextPending: Record<string, PendingOp> = { ...pending };
  if (!initialized) {
    // Lần đầu đồng bộ trên thiết bị: gộp yêu thích local cũ lên server,
    // trừ mục người dùng đã chủ động bỏ.
    for (const toilet of localById.values()) {
      if (nextPending[toilet.id] === "remove") continue;
      if (!remoteById.has(toilet.id)) {
        nextPending[toilet.id] = nextPending[toilet.id] ?? "add";
      }
    }
  }
  const merged = new Map<string, NearbyToilet>();
  for (const toilet of remote) {
    if (nextPending[toilet.id] === "remove") continue;
    merged.set(toilet.id, toilet);
  }
  for (const toilet of localById.values()) {
    if (nextPending[toilet.id] === "remove") continue;
    if (!initialized) {
      if (!merged.has(toilet.id)) merged.set(toilet.id, toilet);
    } else if (nextPending[toilet.id] === "add" && !merged.has(toilet.id)) {
      merged.set(toilet.id, toilet);
    }
  }
  return { items: [...merged.values()], pending: nextPending };
}

async function runSync(
  accountId: string,
  location?: SyncLocation | null,
): Promise<FavoriteSyncResult> {
  let fav = useFavorites.getState();
  if (!fav.loaded || fav.accountId !== accountId) {
    await fav.switchAccount(accountId);
    fav = useFavorites.getState();
  }
  if (fav.accountId !== accountId) {
    return {
      ok: false,
      skipped: true,
      synced: 0,
      pending: 0,
      error: "Tài khoản yêu thích chưa sẵn sàng.",
    };
  }
  if (!stillActive(accountId)) {
    return {
      ok: true,
      skipped: true,
      synced: 0,
      pending: Object.keys(fav.pending).length,
    };
  }
  if (!useConnectivity.getState().online) {
    return {
      ok: false,
      skipped: true,
      synced: 0,
      pending: Object.keys(fav.pending).length,
      error: "Chưa có mạng. Thay đổi sẽ đồng bộ khi có kết nối.",
    };
  }
  fav.markSyncStart();
  let synced = 0;
  try {
    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      if (!stillActive(accountId)) {
        return {
          ok: false,
          skipped: true,
          synced,
          pending: Object.keys(useFavorites.getState().pending).length,
        };
      }
      const local = useFavorites.getState();
      const remoteRes = await userApi.favorites(
        location?.latitude,
        location?.longitude,
      );
      if (!stillActive(accountId)) {
        return {
          ok: false,
          skipped: true,
          synced,
          pending: Object.keys(useFavorites.getState().pending).length,
        };
      }
      const remote = Array.isArray(remoteRes?.items) ? remoteRes.items : [];
      const merged = reconcile(
        remote,
        local.items,
        local.pending,
        local.initialized,
      );
      const pendingOps = Object.entries(merged.pending);
      useFavorites
        .getState()
        .applySyncSnapshot(merged.items, merged.pending, true);
      if (merged.items.length) {
        useOffline.getState().cacheNearbyItems(merged.items);
      }
      if (!pendingOps.length) {
        useFavorites.getState().markSynced();
        if (merged.items.length) {
          await useOffline.getState().persistNow();
        }
        return { ok: true, synced, pending: 0 };
      }
      for (const [id, op] of pendingOps) {
        if (!stillActive(accountId)) {
          return {
            ok: false,
            skipped: true,
            synced,
            pending: Object.keys(useFavorites.getState().pending).length,
          };
        }
        if (!useConnectivity.getState().online) {
          throw new Error(
            "Chưa có mạng. Thay đổi sẽ đồng bộ khi có kết nối.",
          );
        }
        try {
          if (op === "add") await userApi.setFavorite(id);
          else await userApi.removeFavorite(id);
        } catch (error) {
          if (!isNotFound(error)) throw error;
          // WC đã bị xoá/ẩn trên server: bỏ thao tác để hàng đợi không kẹt.
          useFavorites.getState().markPendingDone(id, op);
          if (op === "add") {
            const current = useFavorites.getState();
            useFavorites
              .getState()
              .applySyncSnapshot(
                current.items.filter((t) => t.id !== id),
                current.pending,
                current.initialized,
              );
          }
          continue;
        }
        if (!stillActive(accountId)) {
          return {
            ok: false,
            skipped: true,
            synced,
            pending: Object.keys(useFavorites.getState().pending).length,
          };
        }
        useFavorites.getState().markPendingDone(id, op);
        synced += 1;
      }
      const remaining = Object.keys(useFavorites.getState().pending).length;
      if (remaining === 0) {
        useFavorites.getState().markSynced();
        await useOffline.getState().persistNow();
        return { ok: true, synced, pending: 0 };
      }
    }
    const message = "Chưa đồng bộ hết thay đổi. Vui lòng thử lại.";
    if (stillActive(accountId)) {
      useFavorites.getState().markSyncError(message);
    }
    return {
      ok: false,
      synced,
      pending: Object.keys(useFavorites.getState().pending).length,
      error: message,
    };
  } catch (error) {
    const offline = !useConnectivity.getState().online;
    const message = offline
      ? "Chưa có mạng. Thay đổi sẽ đồng bộ khi có kết nối."
      : errorMessage(error, "Không thể đồng bộ yêu thích.");
    if (stillActive(accountId)) {
      useFavorites.getState().markSyncError(message);
    }
    return {
      ok: false,
      synced,
      pending: Object.keys(useFavorites.getState().pending).length,
      error: message,
    };
  }
}

export function syncFavorites(
  accountId: string | null,
  location?: SyncLocation | null,
): Promise<FavoriteSyncResult> {
  if (!accountId) {
    return Promise.resolve({ ok: true, skipped: true, synced: 0, pending: 0 });
  }
  const existing = flights.get(accountId);
  if (existing) {
    return existing.then((result) => {
      const fav = useFavorites.getState();
      const hasPending =
        fav.loaded &&
        fav.accountId === accountId &&
        Object.keys(fav.pending).length > 0;
      if (
        result.ok &&
        hasPending &&
        useConnectivity.getState().online &&
        stillActive(accountId)
      ) {
        return syncFavorites(accountId, location);
      }
      return result;
    });
  }
  const promise = runSync(accountId, location).finally(() => {
    flights.delete(accountId);
  });
  flights.set(accountId, promise);
  return promise;
}
