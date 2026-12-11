import { getFishIdsByPack, getFishIdsByRarity } from "../../cards/getCard.ts";
import type { Fish } from "../../fishData/class/fish.ts";
import type { FishId } from "../../fishData/interface/fishId.ts";
import type { HabitatType } from "../../fishData/type/habitType.ts";
import type { Rarity } from "../../fishData/type/rarity.ts";
import type { PackCounts, PackId, PackRarity } from "../../SaveData/rewards.ts";
import { getUnopenedPackCount } from "../../SaveDataManager/saveDataManager.ts";

export type OpenMode = "single" | "ten";
export type ResultFilter = "all" | "rare" | "high" | "new";

export const CARDS_PER_PACK = 3;
export const TEN_PULL_PACK_COUNT = 10;
export const TEN_PULL_CARD_COUNT = CARDS_PER_PACK * TEN_PULL_PACK_COUNT;
export const PACK_EDGE_TEETH = 24;
export const PACK_EDGE_DEPTH_RATIO = 0.015;

const packCoverUrls = import.meta.glob<string>("../../image/pack*/pack_cover.png", {
    eager: true,
    import: "default",
    query: "?url",
});

export function getPackCoverUrl(packId: PackId): string | undefined {
    return packCoverUrls[`../../image/${packId}/pack_cover.png`];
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

export interface DrawnCard {
    id: FishId;
    fish: Fish;
    rarity: Rarity;
    isNew: boolean;
    newLevel: number;
}

export interface OpeningSession {
    pack: PackMeta;
    mode: OpenMode;
    gradeLabel: string;
    /** 20% chance when ?R is guaranteed in this pull to show rainbow bubbles right after cutting */
    hasRainbowCutBubbles: boolean;
    cards: DrawnCard[];
    revealCards: DrawnCard[];
    revealIdx: number;
    maxRank: number;
}

export const GRADE_META: Record<PackRarity, { label: string; full: string; desc: string }> = {
    normal: { label: "通常", full: "通常パック", desc: `${CARDS_PER_PACK}枚入り・${CARDS_PER_PACK}枚目はR以上確定` },
    R: { label: "R確定", full: "R確定パック", desc: `${CARDS_PER_PACK}枚入り・R以上が必ず1枚以上出現` },
    SR: { label: "SR確定", full: "SR確定パック", desc: `${CARDS_PER_PACK}枚入り・SR以上が必ず1枚以上出現` },
    "?R": { label: "?R確定", full: "?R確定パック", desc: `${CARDS_PER_PACK}枚入り・激レア?Rが必ず出現` },
};

export const PACK_DEFS: readonly PackMeta[] = [
    {
        packId: "pack01",
        packName: "通常海パック",
        habitat: "sea",
        bg: "linear-gradient(155deg, #38bdf8 0%, #0284c7 46%, #1e3a8a 100%)",
        glow: "rgba(56, 189, 248, 0.5)",
        accent: "#7cf3ff",
        accent2: "#fef08a",
    },
    {
        packId: "pack02",
        packName: "清流・川パック",
        habitat: "river",
        bg: "linear-gradient(155deg, #34d399 0%, #0d9488 50%, #064e3b 100%)",
        glow: "rgba(52, 211, 153, 0.48)",
        accent: "#6ee7b7",
        accent2: "#bef264",
    },
    {
        packId: "pack03",
        packName: "深海パック",
        habitat: "deepSea",
        bg: "linear-gradient(155deg, #6366f1 0%, #312e81 52%, #090d26 100%)",
        glow: "rgba(129, 140, 248, 0.52)",
        accent: "#c4b5fd",
        accent2: "#38bdf8",
    },
    {
        packId: "pack04",
        packName: "サンゴ礁パック",
        habitat: "sea",
        bg: "linear-gradient(155deg, #fb7185 0%, #0ea5e9 54%, #075985 100%)",
        glow: "rgba(251, 113, 133, 0.5)",
        accent: "#fda4af",
        accent2: "#fde047",
    },
    {
        packId: "pack05",
        packName: "Symbol",
        habitat: "extra",
        bg: "linear-gradient(155deg, #f97316 0%, #b91c1c 50%, #1e293b 100%)",
        glow: "rgba(249, 115, 22, 0.5)",
        accent: "#fdba74",
        accent2: "#fef08a",
    },
];

export const RARITY_COLOR: Record<Rarity, string> = {
    C: "#38bdf8",
    R: "#34d399",
    SR: "#fbbf24",
    "?R": "#c084fc",
    "!R": "#f472b6",
};

export const RARITY_RANK: Record<Rarity, number> = {
    C: 1,
    R: 2,
    SR: 3,
    "?R": 4,
    "!R": 5,
};

export function getPackCounts(packId: PackId): PackCounts {
    return {
        normal: getUnopenedPackCount(packId, "normal"),
        R: getUnopenedPackCount(packId, "R"),
        SR: getUnopenedPackCount(packId, "SR"),
        "?R": getUnopenedPackCount(packId, "?R"),
    };
}

export function getPackTotal(packId: PackId): number {
    const counts = getPackCounts(packId);
    return counts.normal + counts.R + counts.SR + counts["?R"];
}

function rollRarity(weights: readonly [Rarity, number][]): Rarity {
    const r = Math.random();
    let acc = 0;
    for (const [rar, weight] of weights) {
        acc += weight;
        if (r < acc) return rar;
    }
    return weights[weights.length - 1][0];
}

function pickFishIdFromPack(packId: PackId, rarity: Rarity): FishId | undefined {
    const matching = getFishIdsByRarity(packId, rarity);
    const pool = matching.length > 0 ? matching : getFishIdsByPack(packId);
    if (pool.length === 0) return undefined;
    return pool[Math.floor(Math.random() * pool.length)];
}

export function rollPackFishIds(packId: PackId, grade: PackRarity): FishId[] {
    const godChance = grade === "normal" ? 0.008 : 0.02;
    const pickedIds: FishId[] = [];

    if (Math.random() < godChance) {
        for (let slot = 0; slot < CARDS_PER_PACK; slot++) {
            const id = pickFishIdFromPack(packId, Math.random() < 0.35 ? "?R" : "SR");
            if (id) pickedIds.push(id);
        }
        return pickedIds;
    }

    const guaranteedSlot = CARDS_PER_PACK - 1;
    for (let slot = 0; slot < CARDS_PER_PACK; slot++) {
        let rarity: Rarity = "C";
        if (grade === "normal") {
            if (slot === 0) rarity = rollRarity([["C", 0.80], ["R", 0.16], ["SR", 0.032], ["?R", 0.008]]);
            else if (slot < guaranteedSlot) rarity = rollRarity([["C", 0.48], ["R", 0.40], ["SR", 0.10], ["?R", 0.02]]);
            else rarity = rollRarity([["R", 0.72], ["SR", 0.22], ["?R", 0.06]]);
        } else if (grade === "R") {
            if (slot < guaranteedSlot) rarity = rollRarity([["C", 0.45], ["R", 0.42], ["SR", 0.10], ["?R", 0.03]]);
            else rarity = rollRarity([["R", 0.65], ["SR", 0.27], ["?R", 0.08]]);
        } else if (grade === "SR") {
            if (slot < guaranteedSlot) rarity = rollRarity([["C", 0.30], ["R", 0.45], ["SR", 0.20], ["?R", 0.05]]);
            else rarity = rollRarity([["SR", 0.82], ["?R", 0.18]]);
        } else {
            if (slot < guaranteedSlot) rarity = rollRarity([["R", 0.55], ["SR", 0.35], ["?R", 0.10]]);
            else rarity = "?R";
        }
        const id = pickFishIdFromPack(packId, rarity);
        if (id) pickedIds.push(id);
    }
    return pickedIds;
}
