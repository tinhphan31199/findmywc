export const HOME_ART = {
  pinWc: {
    source: require("./art/homeArtSource/pinWc.webp"),
    width: 174,
    height: 200,
  },
  youChip: {
    source: require("./art/homeArtSource/youChip.webp"),
    width: 242,
    height: 128,
  },
  nearbyFlushy: {
    source: require("./art/homeArtSource/nearbyFlushy.webp"),
    width: 203,
    height: 200,
  },
};

export type HomeArtName = keyof typeof HOME_ART;
