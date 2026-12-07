import type { BuffType } from "../type/buffType.ts";
export interface Buff {
    type: BuffType;
    baseValue: number;
    levelBonus: number;
}