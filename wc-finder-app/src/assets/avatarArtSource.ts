export const AVATAR_ART = {
  explorer: {
    source: require("./art/avatarArtSource/explorer.webp"),
    width: 512,
    height: 512,
  },
  cheerful: {
    source: require("./art/avatarArtSource/cheerful.webp"),
    width: 512,
    height: 512,
  },
  foodie: {
    source: require("./art/avatarArtSource/foodie.webp"),
    width: 512,
    height: 512,
  },
  bookworm: {
    source: require("./art/avatarArtSource/bookworm.webp"),
    width: 512,
    height: 512,
  },
  athlete: {
    source: require("./art/avatarArtSource/athlete.webp"),
    width: 512,
    height: 512,
  },
  artist: {
    source: require("./art/avatarArtSource/artist.webp"),
    width: 512,
    height: 512,
  },
  musician: {
    source: require("./art/avatarArtSource/musician.webp"),
    width: 512,
    height: 512,
  },
  gardener: {
    source: require("./art/avatarArtSource/gardener.webp"),
    width: 512,
    height: 512,
  },
  guardian: {
    source: require("./art/avatarArtSource/guardian.webp"),
    width: 512,
    height: 512,
  },
  cozy: {
    source: require("./art/avatarArtSource/cozy.webp"),
    width: 512,
    height: 512,
  },
} as const;

export type AvatarId = keyof typeof AVATAR_ART;
