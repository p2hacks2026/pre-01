import { aquarium } from "./Aquarium.ts";
import { SuperFish } from "../fishData/class/superFish.ts";
import type { BuffType } from "../fishData/type/buffType.ts";

const probabilityPenaltyPerSickFish = 0.1;

export type ActiveBuffSummary = Record<BuffType, number> & {
    stockedFishCount: number;
    evolvedCount: number;
    sicknessProbabilityMultiplier: number;
};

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
        sicknessProbabilityMultiplier: 1,
    };
    let sickFishCount = 0;

    for (const fish of aquarium.getFish()) {
        totals.stockedFishCount++;
        if (fish instanceof SuperFish && fish.isEvolved) {
            totals.evolvedCount++;
        }
        const lvlExtra = Math.max(0, fish.level - 1);
        for (const buff of fish.currentBuff) {
            const value = buff.baseValue + buff.levelBonus * lvlExtra;
            totals[buff.type] += value;
        }
        if (fish.isSick) sickFishCount++;
    }

    totals.sicknessProbabilityMultiplier = Math.max(0, 1 - sickFishCount * probabilityPenaltyPerSickFish);
    return totals;
}

/**
 * Advances stocked SuperFish when the caller's play completion condition is met.
 * Returns names of any SuperFish that evolved on this play!
 */
export function advanceSuperFishPlayCounts(): string[] {
    const newlyEvolved: string[] = [];
    for (const fish of aquarium.getFish()) {
        if (fish instanceof SuperFish) {
            const wasEvolved = fish.isEvolved;
            fish.playCount += 1;
            if (!wasEvolved && fish.isEvolved) {
                newlyEvolved.push(fish.name);
            }
        }
    }
    return newlyEvolved;
}
