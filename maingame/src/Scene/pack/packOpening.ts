import { getFishIdsByPack, getFishIdsByRarity } from "../../cards/getCard.ts";
import type { Fish } from "../../fishData/class/fish.ts";
import type { FishId } from "../../fishData/interface/fishId.ts";
import type { PackMeta } from "../../cards/packCatalog.ts";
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
    const guaranteedSlot = CARDS_PER_PACK - 1;

    if (Math.random() < godChance) {
        for (let slot = 0; slot < CARDS_PER_PACK; slot++) {
            const guaranteedMystery = grade === "?R" && slot === guaranteedSlot;
            const id = pickFishIdFromPack(packId, guaranteedMystery || Math.random() < 0.35 ? "?R" : "SR");
            if (id) pickedIds.push(id);
        }
        return pickedIds;
    }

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
