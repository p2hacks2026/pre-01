export const HABITAT_TYPES = ["river", "sea", "deepSea", "extra"] as const;

export type HabitatType = (typeof HABITAT_TYPES)[number];
