import type { FishId } from "../fishData/interface/fishId.ts";

export const PACK_IDS = ["pack01", "pack02", "pack03", "pack04", "pack05"] as const;
export const PACK_RARITIES = ["normal", "R", "SR", "?R"] as const;

export type PackId = (typeof PACK_IDS)[number];
export type PackRarity = (typeof PACK_RARITIES)[number];
export type PackCounts = Record<PackRarity, number>;

export interface FishProgress extends FishId {
    level: number;
    maxHp?: number;
    maxHunger?: number;
    hp?: number;
    hunger?: number;
    isSick?: boolean;
    playCount?: number;
    isEvolved?: boolean;
}

export interface AquariumSaveData {
    id: string;
    fishIds: FishId[];
    updatedAt?: number;
    waterQuality?: number;
}

export interface RewardState {
    totalCoins: number;
    packsByPackId: Partial<Record<PackId, Partial<PackCounts>>>;
    fishProgress?: FishProgress[];
    aquariums?: AquariumSaveData[];
}
