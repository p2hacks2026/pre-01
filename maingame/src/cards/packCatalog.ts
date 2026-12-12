import type { HabitatType } from "../fishData/type/habitType.ts";
import { PACK_IDS } from "../SaveData/rewards.ts";
import type { PackId } from "../SaveData/rewards.ts";

const packCoverUrls = import.meta.glob<string>("../image/pack*/pack_cover.png", {
    eager: true,
    import: "default",
    query: "?url",
});

export function getPackCoverUrl(packId: PackId): string | undefined {
    return packCoverUrls[`../image/${packId}/pack_cover.png`];
}

export interface PackMeta {
    packId: PackId;
    packName: string;
    habitat: HabitatType;
    bg: string;
    glow: string;
    accent: string;
    accent2: string;
}

export const PACK_META: Readonly<Record<PackId, Omit<PackMeta, "packId">>> = {
    pack01: {
        packName: "深海の秘宝",
        habitat: "sea",
        bg: "linear-gradient(155deg, #38bdf8 0%, #0284c7 46%, #1e3a8a 100%)",
        glow: "rgba(56, 189, 248, 0.5)",
        accent: "#7cf3ff",
        accent2: "#fef08a",
    },
    pack02: {
        packName: "RIVER LEGENDS",
        habitat: "river",
        bg: "linear-gradient(155deg, #34d399 0%, #0d9488 50%, #064e3b 100%)",
        glow: "rgba(52, 211, 153, 0.48)",
        accent: "#6ee7b7",
        accent2: "#bef264",
    },
    pack03: {
        packName: "水墨水獣伝",
        habitat: "deepSea",
        bg: "linear-gradient(155deg, #6366f1 0%, #312e81 52%, #090d26 100%)",
        glow: "rgba(129, 140, 248, 0.52)",
        accent: "#c4b5fd",
        accent2: "#38bdf8",
    },
    pack04: {
        packName: "食卓の島",
        habitat: "sea",
        bg: "linear-gradient(155deg, #fb7185 0%, #0ea5e9 54%, #075985 100%)",
        glow: "rgba(251, 113, 133, 0.5)",
        accent: "#fda4af",
        accent2: "#fde047",
    },
    pack05: {
        packName: "FISH PACK",
        habitat: "extra",
        bg: "linear-gradient(155deg, #f97316 0%, #b91c1c 50%, #1e293b 100%)",
        glow: "rgba(249, 115, 22, 0.5)",
        accent: "#fdba74",
        accent2: "#fef08a",
    },
};

export const PACK_DEFS: readonly PackMeta[] = PACK_IDS.map((packId) => ({
    packId,
    ...PACK_META[packId],
}));
