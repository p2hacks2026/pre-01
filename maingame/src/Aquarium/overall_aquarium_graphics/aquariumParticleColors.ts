import type { HabitatType } from "../../fishData/type/habitType.ts";

export const AQUARIUM_PARTICLE_COLORS = {
    river: { entryBubble: "#d4fff1", swimRipple: "#94eacb" },
    sea: { entryBubble: "#d4fcff", swimRipple: "#b6f1ff" },
    deepSea: { entryBubble: "#c9e7ff", swimRipple: "#88bfff" },
    extra: { entryBubble: "#ffffff", swimRipple: "#e6e6e6" },
} satisfies Record<HabitatType, { entryBubble: string; swimRipple: string }>;
