import { cards } from "../../cards/cards.ts";
import { SuperFish } from "../../fishData/class/superFish.ts";
import type { BuffType } from "../../fishData/type/buffType.ts";

export type ActiveBuffSummary = Record<BuffType, number> & {
    ownedFishCount: number;
    evolvedCount: number;
};

/**
 * Aggregates all active buffs from owned Fish / SuperFish in the shared `cards` registry.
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
        ownedFishCount: 0,
        evolvedCount: 0,
    };

    for (const pack of Object.values(cards)) {
        if (!pack) continue;
        for (const fish of Object.values(pack)) {
            if (!fish || !fish.isOwned) continue;
            totals.ownedFishCount++;
            if (fish instanceof SuperFish && fish.isEvolved) {
                totals.evolvedCount++;
            }
            const lvlExtra = Math.max(0, fish.level - 1);
            for (const buff of fish.currentBuff) {
                const value = buff.baseValue + buff.levelBonus * lvlExtra;
                totals[buff.type] += value;
            }
        }
    }

    return totals;
}

/**
 * Increments `playCount` on every owned SuperFish so `?R -> !R` evolution conditions progress
 * whenever the player completes a rhythm game stage.
 * Returns names of any SuperFish that evolved on this play!
 */
export function advanceSuperFishPlayCounts(): string[] {
    const newlyEvolved: string[] = [];
    for (const pack of Object.values(cards)) {
        if (!pack) continue;
        for (const fish of Object.values(pack)) {
            if (!fish || !fish.isOwned) continue;
            if (fish instanceof SuperFish) {
                const wasEvolved = fish.isEvolved;
                fish.playCount += 1;
                if (!wasEvolved && fish.isEvolved) {
                    newlyEvolved.push(fish.name);
                }
            }
        }
    }
    return newlyEvolved;
}
