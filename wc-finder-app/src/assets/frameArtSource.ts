export const FRAME_ART = {
  starter: {
    source: require("./art/frameArtSource/frame_starter.webp"),
    width: 512,
    height: 512,
  },
  contributor: {
    source: require("./art/frameArtSource/frame_contributor.webp"),
    width: 512,
    height: 512,
  },
  guardian: {
    source: require("./art/frameArtSource/frame_guardian.webp"),
    width: 512,
    height: 512,
  },
} as const;

export type FrameId = keyof typeof FRAME_ART;
