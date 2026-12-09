import { aquarium } from "./Aquarium.ts";
import type { Fish } from "../fishData/class/fish.ts";
import { SuperFish } from "../fishData/class/superFish.ts";
import type { Buff } from "../fishData/interface/buff.ts";
import type { BuffType } from "../fishData/type/buffType.ts";

// Amount subtracted from each buff's base value when the fish is sick.
export const SICKNESS_BUFF_PENALTY = 2;

export type ActiveBuffSummary = Record<BuffType, number> & {
    stockedFishCount: number;
    evolvedCount: number;
};

export function getFishBuffValue(fish: Fish, buff: Buff): number {
    const baseValue = buff.baseValue - (fish.isSick ? SICKNESS_BUFF_PENALTY : 0);
    return baseValue + buff.levelBonus * Math.max(0, fish.level - 1);
}

/**
 * Aggregates active buffs from fish currently placed in the shared aquarium.
 * Uses each fish's `currentBuff` (which automatically flips ?R debuffs to !R buffs when evolved).
 */
export function computeActiveFishBuffs(): ActiveBuffSummary {
    const totals: ActiveBuffSummary = {
        coinAmount: 0,
        coinChance: 0,
        packChance: 0,
        rarePackChance: 0,
        habitatHp: 0,
        habitatDefense: 0,
        habitatRegeneration: 0,
        missCancel: 0,
        stockedFishCount: 0,
        evolvedCount: 0,
    };

    for (const fish of aquarium.getFish()) {
        totals.stockedFishCount++;
        if (fish instanceof SuperFish && fish.isEvolved) {
            totals.evolvedCount++;
        }
        for (const buff of fish.currentBuff) {
            totals[buff.type] += getFishBuffValue(fish, buff);
        }
    }

    return totals;
}

/**
 * Advances stocked SuperFish when the caller's play completion condition is met.
 * Returns names of SuperFish that became eligible to evolve on this play.
 */
export function advanceSuperFishPlayCounts(): string[] {
    const newlyReady: string[] = [];
    for (const fish of aquarium.getFish()) {
        if (fish instanceof SuperFish) {
            const wasReady = fish.isEvolved || fish.canEvolve;
            fish.playCount += 1;
            if (!wasReady && fish.canEvolve) {
                newlyReady.push(fish.name);
            }
        }
    }
    return newlyReady;
}
