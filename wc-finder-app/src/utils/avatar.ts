import { AVATAR_ART, type AvatarId } from "../assets/avatarArtSource";
import { FRAME_ART, type FrameId } from "../assets/frameArtSource";
import { colors } from "../theme";

export type { AvatarId, FrameId };

export interface AvatarOption {
  id: AvatarId;
  name: string;
  personality: string;
  tint: string;
  art: (typeof AVATAR_ART)[AvatarId];
}

export interface FrameOption {
  id: FrameId;
  name: string;
  description: string;
  minPoints: number;
  levelLabel: string;
  art: (typeof FRAME_ART)[FrameId];
}

export const AVATARS: readonly AvatarOption[] = [
  {
    id: "explorer",
    name: "Nhà khám phá",
    personality: "Mê khám phá những cung đường mới.",
    tint: colors.aqua,
    art: AVATAR_ART.explorer,
  },
  {
    id: "cheerful",
    name: "Cổ động viên",
    personality: "Luôn bật mood tích cực, cổ vũ mọi người.",
    tint: colors.sunny,
    art: AVATAR_ART.cheerful,
  },
  {
    id: "foodie",
    name: "Tín đồ ẩm thực",
    personality: "Sành ăn và luôn tìm quán ngon quanh đây.",
    tint: colors.peach,
    art: AVATAR_ART.foodie,
  },
  {
    id: "bookworm",
    name: "Mọt sách",
    personality: "Điềm tĩnh, ham học và ghi nhớ mọi chỉ dẫn.",
    tint: colors.lilac,
    art: AVATAR_ART.bookworm,
  },
  {
    id: "athlete",
    name: "Ngôi sao thể thao",
    personality: "Tràn đầy năng lượng, sẵn sàng bứt phá.",
    tint: colors.skySoft,
    art: AVATAR_ART.athlete,
  },
  {
    id: "artist",
    name: "Họa sĩ nhí",
    personality: "Sáng tạo, thích tô vẽ góc nhìn riêng.",
    tint: colors.blush,
    art: AVATAR_ART.artist,
  },
  {
    id: "musician",
    name: "Nghệ sĩ âm nhạc",
    personality: "Lúc nào cũng ngân nga và lan tỏa niềm vui.",
    tint: colors.mintBg,
    art: AVATAR_ART.musician,
  },
  {
    id: "gardener",
    name: "Người bạn thiên nhiên",
    personality: "Yêu cây cối, chăm chút từng mầm xanh.",
    tint: colors.mint,
    art: AVATAR_ART.gardener,
  },
  {
    id: "guardian",
    name: "Anh hùng vệ sinh",
    personality: "Dũng cảm bảo vệ không gian sạch đẹp.",
    tint: colors.sky,
    art: AVATAR_ART.guardian,
  },
  {
    id: "cozy",
    name: "Người bạn ấm áp",
    personality: "Thư thái, dịu dàng và thích điều ấm cúng.",
    tint: colors.accentSoft,
    art: AVATAR_ART.cozy,
  },
];

// Mốc điểm khớp với gamification: Explorer 0, Contributor 100, Guardian 300.
export const FRAMES: readonly FrameOption[] = [
  {
    id: "starter",
    name: "Mầm Xanh",
    description: "Bong bóng nước cùng mầm xanh dịu mát, dành cho mọi thành viên.",
    minPoints: 0,
    levelLabel: "Khởi đầu",
    art: FRAME_ART.starter,
  },
  {
    id: "contributor",
    name: "Sóng Nước",
    description: "Sóng nước uốn lượn, sao vàng lấp lánh và huy hiệu ngôi sao.",
    minPoints: 100,
    levelLabel: "Contributor",
    art: FRAME_ART.contributor,
  },
  {
    id: "guardian",
    name: "Vương Miện",
    description: "Vòng nguyệt quế, vương miện và ngọc giọt nước đầy uy nghi.",
    minPoints: 300,
    levelLabel: "Guardian",
    art: FRAME_ART.guardian,
  },
];

export const DEFAULT_AVATAR_ID: AvatarId = "explorer";
export const DEFAULT_FRAME_ID: FrameId = "starter";

const AVATAR_BY_ID = new Map<string, AvatarOption>(
  AVATARS.map((item) => [item.id, item]),
);
const FRAME_BY_ID = new Map<string, FrameOption>(
  FRAMES.map((item) => [item.id, item]),
);

export function isAvatarId(value: unknown): value is AvatarId {
  return typeof value === "string" && AVATAR_BY_ID.has(value);
}

export function isFrameId(value: unknown): value is FrameId {
  return typeof value === "string" && FRAME_BY_ID.has(value);
}

export function avatarById(id: AvatarId): AvatarOption {
  return AVATAR_BY_ID.get(id) ?? AVATAR_BY_ID.get(DEFAULT_AVATAR_ID)!;
}

export function frameById(id: FrameId): FrameOption {
  return FRAME_BY_ID.get(id) ?? FRAME_BY_ID.get(DEFAULT_FRAME_ID)!;
}

export function normalizePoints(points: unknown): number {
  if (typeof points !== "number" || !Number.isFinite(points)) return 0;
  return Math.max(0, Math.floor(points));
}

export function isFrameUnlocked(frameId: string, points: number): boolean {
  const frame = FRAME_BY_ID.get(frameId);
  if (!frame) return false;
  return normalizePoints(points) >= frame.minPoints;
}

export function unlockedFrameIds(points: number): FrameId[] {
  const score = normalizePoints(points);
  return FRAMES.filter((frame) => score >= frame.minPoints).map(
    (frame) => frame.id,
  );
}

export function nextFrameForPoints(points: number): FrameOption | null {
  const score = normalizePoints(points);
  return FRAMES.find((frame) => frame.minPoints > score) ?? null;
}

// Avatar pastel theo tên: humanize + rhythm, thay vì một màu đơn điệu.
export function avatarTile(name: string): string {
  const tiles = [
    colors.accentSoft,
    colors.mintBg,
    colors.skySoft,
    colors.peach,
    colors.blush,
    colors.lilac,
  ];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 997;
  return tiles[h % tiles.length];
}
