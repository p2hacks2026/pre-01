import type { Buff } from "../interface/buff.ts";

export interface Evolution {
    requiredLevel: number;
    requiredPlayCount: number;
    evolvedImage: string;
    evolvedBuffs: Buff[];
}