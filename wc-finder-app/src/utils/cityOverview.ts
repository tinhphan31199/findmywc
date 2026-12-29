export interface OverviewStats {
  total_toilets: number;
}

export interface TrailHistoryEntry {
  id?: string;
  type: string;
  title?: string | null;
  createdAt: number;
}

export interface TrailStop {
  id: string;
  label: string;
  timeLabel: string;
  tone: "pink" | "mint" | "sunny";
  icon: "heart" | "check" | "star";
}

export interface JourneyLevelLike {
  code?: string | null;
  name?: string | null;
  min_points?: number | null;
  icon?: string | null;
}

export interface JourneyStatsLike {
  points?: number | null;
  contributions?: number | null;
  level?: JourneyLevelLike | null;
  next_level?: JourneyLevelLike | null;
  points_to_next?: number | null;
  progress?: number | null;
}

export interface JourneyModel {
  levelNumber: number;
  levelName: string;
  levelIcon: string;
  points: number;
  xpLabel: string;
  xpRemainingLabel: string;
  progress: number;
  streak: number;
  streakLabel: string;
  contributions: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const COORD_SUFFIX_RE =
  /\s*\(\s*-?\d{1,3}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?\s*\)\s*$/;

const LEVEL_META: Record<string, { number: number; name: string }> = {
  EXPLORER: { number: 1, name: "Nhà thám hiểm" },
  CONTRIBUTOR: { number: 2, name: "Người đóng góp" },
  GUARDIAN: { number: 3, name: "Người gìn giữ" },
};

function cleanPlaceName(value: string | null | undefined): string {
  return (value ?? "").replace(COORD_SUFFIX_RE, "").trim();
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function nonNegInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

export function parseOverviewStats(value: unknown): OverviewStats | null {
  if (!value || typeof value !== "object") return null;
  const total = (value as { total_toilets?: unknown }).total_toilets;
  if (
    typeof total !== "number" ||
    !Number.isFinite(total) ||
    !Number.isInteger(total) ||
    total < 0
  ) {
    return null;
  }
  return { total_toilets: total };
}

export function formatOverviewCount(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return "—";
  }
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function formatRadius(meters: number | null | undefined): string {
  if (typeof meters !== "number" || !Number.isFinite(meters) || meters <= 0) {
    return "";
  }
  const roundedMeters = Math.round(meters);
  if (roundedMeters < 1000) return `${roundedMeters} m`;
  const km = Math.round((meters / 1000) * 10) / 10;
  if (Number.isInteger(km)) return `${km} km`;
  return `${km.toFixed(1).replace(".", ",")} km`;
}

export function formatClock(value: number | Date | null | undefined): string {
  if (value == null) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function formatUpdatedLine(
  updatedAt: number | null | undefined,
  radiusMeters: number,
): string {
  const clock = formatClock(updatedAt);
  const radiusPart = formatRadius(radiusMeters);
  const head = clock ? `Cập nhật ${clock}` : "Đang cập nhật";
  return radiusPart ? `${head} · bán kính ${radiusPart}` : head;
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function computeStreak(
  items: ReadonlyArray<{ type: string; createdAt: number }>,
  now: Date = new Date(),
): number {
  const days = new Set<string>();
  for (const item of items) {
    if (item.type !== "review" && item.type !== "checkin") continue;
    if (!Number.isFinite(item.createdAt)) continue;
    days.add(dayKey(new Date(item.createdAt)));
  }
  if (days.size === 0) return 0;
  const keyAt = (offset: number) => {
    const d = new Date(now.getTime());
    d.setDate(d.getDate() - offset);
    return dayKey(d);
  };
  let streak = 0;
  let offset = days.has(keyAt(0)) ? 0 : 1;
  while (days.has(keyAt(offset))) {
    streak += 1;
    offset += 1;
  }
  return streak;
}

function trailTimeLabel(createdAt: number, now: number): string {
  const diff = Math.max(0, now - createdAt);
  if (diff < 60_000) return "vừa xong";
  const startNow = new Date(now);
  startNow.setHours(0, 0, 0, 0);
  const startThen = new Date(createdAt);
  startThen.setHours(0, 0, 0, 0);
  const days = Math.round((startNow.getTime() - startThen.getTime()) / DAY_MS);
  if (days <= 0) {
    const minutes = Math.max(1, Math.floor(diff / 60_000));
    if (minutes < 60) return `${minutes} phút trước`;
    return `${Math.floor(minutes / 60)} giờ trước`;
  }
  if (days === 1) return "Hôm qua";
  return `${days} ngày trước`;
}

function trailStopFor(
  item: TrailHistoryEntry,
  id: string,
  now: number,
): TrailStop | null {
  const timeLabel = trailTimeLabel(item.createdAt, now);
  if (item.type === "favorite") {
    const cleaned = cleanPlaceName(item.title);
    const label = !cleaned
      ? "Đã lưu địa điểm"
      : /^đã lưu\s/i.test(cleaned)
        ? cleaned
        : `Đã lưu ${cleaned}`;
    return { id, label, timeLabel, tone: "pink", icon: "heart" };
  }
  if (item.type === "checkin") {
    const cleaned = cleanPlaceName(item.title);
    const label = !cleaned
      ? "Check-in"
      : /^check-in\b/i.test(cleaned)
        ? cleaned
        : `Check-in ${cleaned}`;
    return { id, label, timeLabel, tone: "mint", icon: "check" };
  }
  if (item.type === "review") {
    const raw = (item.title ?? "").trim();
    const stars = raw.match(/^Đánh giá\s+(\d+)/i)?.[1];
    const label = stars ? `Đánh giá ${stars} sao` : "Đánh giá";
    return { id, label, timeLabel, tone: "sunny", icon: "star" };
  }
  return null;
}

export function buildActivityTrail(
  items: ReadonlyArray<TrailHistoryEntry>,
  now: number = Date.now(),
  max: number = 3,
): TrailStop[] {
  const limit = Number.isFinite(max) ? Math.max(0, Math.floor(max)) : 3;
  if (limit === 0) return [];
  const cutoff = now - 7 * DAY_MS;
  const stops = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) =>
      Number.isFinite(item.createdAt) &&
      item.createdAt <= now &&
      item.createdAt > cutoff &&
      (item.type === "favorite" || item.type === "checkin" || item.type === "review"),
    )
    .sort((a, b) => b.item.createdAt - a.item.createdAt)
    .map(({ item, index }) =>
      trailStopFor(item, item.id || `${item.type}-${item.createdAt}-${index}`, now),
    )
    .filter((stop): stop is TrailStop => stop !== null);
  return stops.slice(0, limit);
}

export function buildJourney(
  gamification: JourneyStatsLike | null | undefined,
  streak: number,
): JourneyModel {
  const safeStreak = nonNegInt(streak);
  const streakLabel =
    safeStreak > 0 ? `Chuỗi ${safeStreak} ngày` : "Chưa có chuỗi";
  if (!gamification) {
    return {
      levelNumber: 1,
      levelName: "Nhà thám hiểm",
      levelIcon: "sprout",
      points: 0,
      xpLabel: "0 XP",
      xpRemainingLabel: "Bắt đầu hành trình",
      progress: 0,
      streak: safeStreak,
      streakLabel,
      contributions: 0,
    };
  }

  const points = nonNegInt(gamification.points);
  const contributions = nonNegInt(gamification.contributions);
  const code = (gamification.level?.code ?? "EXPLORER").toUpperCase();
  const meta = LEVEL_META[code] ?? { number: 1, name: "Nhà thám hiểm" };
  const levelName =
    LEVEL_META[code]?.name ||
    (gamification.level?.name ?? "").trim() ||
    meta.name;
  const levelIcon = (gamification.level?.icon ?? "").trim() || "sprout";
  const next = gamification.next_level ?? null;

  if (!next) {
    return {
      levelNumber: meta.number,
      levelName,
      levelIcon,
      points,
      xpLabel: `${points} XP`,
      xpRemainingLabel: "Đã đạt cấp tối đa",
      progress: 1,
      streak: safeStreak,
      streakLabel,
      contributions,
    };
  }

  const nextMin = nonNegInt(next.min_points);
  const inferredToNext = nextMin > points ? nextMin - points : 0;
  const toNext =
    typeof gamification.points_to_next === "number" &&
    Number.isFinite(gamification.points_to_next) &&
    gamification.points_to_next >= 0
      ? Math.floor(gamification.points_to_next)
      : inferredToNext;
  const target = points + toNext > 0 ? points + toNext : nextMin;
  const rawProgress =
    typeof gamification.progress === "number" &&
    Number.isFinite(gamification.progress)
      ? gamification.progress
      : target > 0
        ? points / target
        : 0;

  return {
    levelNumber: meta.number,
    levelName,
    levelIcon,
    points,
    xpLabel: `${points}/${target} XP`,
    xpRemainingLabel: `còn ${toNext} XP`,
    progress: clamp01(rawProgress),
    streak: safeStreak,
    streakLabel,
    contributions,
  };
}

export interface OfflineMeterInput {
  savedCount?: number | null;
  downloading?: boolean;
  downloadProgress?: { loaded?: number | null; total?: number | null } | null;
  lastDownloadCount?: number | null;
}

export function offlineMeter(input: OfflineMeterInput): {
  ratio: number;
  percent: number;
} {
  const savedCount = nonNegInt(input.savedCount);
  let ratio = 0;
  if (input.downloading) {
    const total = nonNegInt(input.downloadProgress?.total);
    const loaded = nonNegInt(input.downloadProgress?.loaded);
    ratio = total > 0 ? clamp01(loaded / total) : 0;
  } else if (savedCount <= 0) {
    ratio = 0;
  } else {
    const lastCount = nonNegInt(input.lastDownloadCount);
    ratio = lastCount > 0 ? clamp01(savedCount / lastCount) : 1;
  }
  const rounded = Math.round(ratio * 10000) / 10000;
  return { ratio: rounded, percent: Math.round(rounded * 100) };
}

function normalizePlaceKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .trim()
    .toLowerCase();
}

export function formatCitySticker(
  value: string | null | undefined,
  fallback: string = "TP.HCM",
): string {
  const parts = (value ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => {
      if (!part) return false;
      const key = normalizePlaceKey(part);
      return key !== "viet nam" && key !== "vietnam" && key !== "vn";
    });
  const raw = (parts[parts.length - 1] ?? "")
    .replace(/^(thành phố|tp\.?|tỉnh)\s*/i, "")
    .trim();
  if (!raw) return fallback;
  const key = normalizePlaceKey(raw);
  const known: Record<string, string> = {
    "ho chi minh": "TP.HCM",
    hcm: "TP.HCM",
    "sai gon": "TP.HCM",
    saigon: "TP.HCM",
    "ha noi": "HÀ NỘI",
    "da nang": "ĐÀ NẴNG",
    "hai phong": "HẢI PHÒNG",
    "can tho": "CẦN THƠ",
  };
  if (known[key]) return known[key];
  const upper = raw.toLocaleUpperCase("vi-VN");
  if (upper.length > 12) return `${upper.slice(0, 11).trimEnd()}…`;
  return upper;
}

export function favoritePostcards(
  items: ReadonlyArray<{ name?: string | null }>,
  max: number = 3,
): string[] {
  const limit = Number.isFinite(max) ? Math.max(0, Math.floor(max)) : 3;
  const names: string[] = [];
  for (const item of items) {
    if (names.length >= limit) break;
    const name = cleanPlaceName(item.name);
    if (name) names.push(name);
  }
  return names;
}
