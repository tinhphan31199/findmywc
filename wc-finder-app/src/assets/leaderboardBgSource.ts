export const LEADERBOARD_BG_ART = {
  RANK_1: {
    source: require("./art/leaderboardBg/RANK_1.webp"),
    width: 1280,
    height: 300,
  },
  RANK_2: {
    source: require("./art/leaderboardBg/RANK_2.webp"),
    width: 1280,
    height: 300,
  },
  RANK_3: {
    source: require("./art/leaderboardBg/RANK_3.webp"),
    width: 1280,
    height: 300,
  },
} as const;

export type LeaderboardBgRank = keyof typeof LEADERBOARD_BG_ART;

export function leaderboardBgArt(rank: number) {
  if (rank === 1) return LEADERBOARD_BG_ART.RANK_1;
  if (rank === 2) return LEADERBOARD_BG_ART.RANK_2;
  if (rank === 3) return LEADERBOARD_BG_ART.RANK_3;
  return null;
}
