import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import {
  DEFAULT_AVATAR_ID,
  DEFAULT_FRAME_ID,
  isAvatarId,
  isFrameId,
  isFrameUnlocked,
  normalizePoints,
  type AvatarId,
  type FrameId,
} from "../utils/avatar";

// Lựa chọn avatar / khung lưu theo tài khoản, cùng kiểu kho local với
// yêu thích và lịch sử; khách có kho riêng.
const keyFor = (accountId: string | null) =>
  `wc_avatar_${accountId ?? "guest"}`;

interface AvatarState {
  accountId: string | null;
  loaded: boolean;
  avatarId: AvatarId;
  frameId: FrameId;
  // Mốc điểm cao nhất từng đạt để khung đã mở khóa không bị khóa lại
  // khi offline hoặc lúc số liệu điểm chưa tải xong.
  bestPoints: number;
  load: () => Promise<void>;
  switchAccount: (accountId: string | null) => Promise<void>;
  setAvatar: (avatarId: AvatarId) => void;
  setFrame: (frameId: FrameId, points?: number) => boolean;
  syncPoints: (points: number) => void;
  reset: () => void;
}

interface StoredAvatar {
  avatarId: AvatarId;
  frameId: FrameId;
  bestPoints: number;
}

let switchSeq = 0;

function defaults(): StoredAvatar {
  return {
    avatarId: DEFAULT_AVATAR_ID,
    frameId: DEFAULT_FRAME_ID,
    bestPoints: 0,
  };
}

function parseStored(raw: string | null): StoredAvatar {
  if (!raw) return defaults();
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object") return defaults();
    const avatarId = isAvatarId(parsed.avatarId)
      ? parsed.avatarId
      : DEFAULT_AVATAR_ID;
    const bestPoints = normalizePoints(parsed.bestPoints);
    const candidate = isFrameId(parsed.frameId)
      ? parsed.frameId
      : DEFAULT_FRAME_ID;
    const frameId = isFrameUnlocked(candidate, bestPoints)
      ? candidate
      : DEFAULT_FRAME_ID;
    return { avatarId, frameId, bestPoints };
  } catch {
    return defaults();
  }
}

function persist(
  state: Pick<AvatarState, "accountId" | "avatarId" | "frameId" | "bestPoints">,
) {
  AsyncStorage.setItem(
    keyFor(state.accountId),
    JSON.stringify({
      avatarId: state.avatarId,
      frameId: state.frameId,
      bestPoints: state.bestPoints,
    }),
  ).catch(() => {});
}

export const useAvatar = create<AvatarState>((set, get) => ({
  accountId: null,
  loaded: false,
  ...defaults(),
  load: async () => {
    if (get().loaded) return;
    await get().switchAccount(get().accountId);
  },
  switchAccount: async (accountId) => {
    if (get().loaded && get().accountId === accountId) return;
    const seq = ++switchSeq;
    let raw: string | null = null;
    try {
      raw = await AsyncStorage.getItem(keyFor(accountId));
    } catch {
      raw = null;
    }
    if (seq !== switchSeq) return;
    set({ ...parseStored(raw), accountId, loaded: true });
  },
  setAvatar: (avatarId) => {
    if (!isAvatarId(avatarId)) return;
    set({ avatarId });
    persist(get());
  },
  setFrame: (frameId, points) => {
    if (!isFrameId(frameId)) return false;
    const state = get();
    const available = Math.max(state.bestPoints, normalizePoints(points));
    if (!isFrameUnlocked(frameId, available)) return false;
    set({ frameId, bestPoints: available });
    persist(get());
    return true;
  },
  syncPoints: (points) => {
    const score = normalizePoints(points);
    if (score <= get().bestPoints) return;
    set({ bestPoints: score });
    persist(get());
  },
  reset: () => {
    switchSeq++;
    set({ ...defaults(), accountId: null, loaded: true });
  },
}));
