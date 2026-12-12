import type { Fish } from "../fishData/class/fish.ts";
import { SuperFish } from "../fishData/class/superFish.ts";
import type { Buff } from "../fishData/interface/buff.ts";
import type { BuffType } from "../fishData/type/buffType.ts";

// Amount subtracted from each buff's base value when the fish is sick.
export const SICKNESS_BUFF_PENALTY = 0.5;
const BUFF_PENALTY_PER_MISSING_HP = 0.02;

export type ActiveBuffSummary = Record<BuffType, number> & {
    stockedFishCount: number;
    evolvedCount: number;
};

export function getFishBuffValue(fish: Fish, buff: Buff): number {
    const missingHp = fish.maxHp - fish.hp;
    const hpPenalty = missingHp * BUFF_PENALTY_PER_MISSING_HP;
    const sicknessPenalty = fish.isSick ? SICKNESS_BUFF_PENALTY : 0;
    const baseValue = buff.baseValue - hpPenalty - sicknessPenalty;
    return baseValue + buff.levelBonus * Math.max(0, fish.level - 1);
}

export function sumFishBuffs(fishList: readonly Fish[]): ActiveBuffSummary {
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

    for (const fish of fishList) {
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
