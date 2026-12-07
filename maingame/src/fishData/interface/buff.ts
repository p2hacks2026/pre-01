import type { BuffType } from "../type/buffType.ts";
export interface Buff {
    readonly type: BuffType;
    readonly baseValue: number;
    readonly levelBonus: number;
}