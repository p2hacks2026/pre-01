import { PACK_IDS, PACK_RARITIES } from "../SaveData/rewards.ts";
import type { AquariumSaveData, PackCounts, RewardState } from "../SaveData/rewards.ts";
import { INITIAL_AQUARIUM_ID, MAX_WATER_QUALITY } from "../Aquarium/AquariumManager.ts";
import type { FishId } from "../fishData/interface/fishId.ts";

const STORAGE_KEY = "game_rewards_v1";
const LEGACY_STORAGE_KEY = "rhythmFishing_rewards_v1";
// Historical display keys for saves written before pack IDs were introduced.
const LEGACY_PACK_NAMES = {
    pack01: "通常海パック",
    pack02: "清流・川パック",
    pack03: "深海パック",
    pack04: "サンゴ礁パック",
    pack05: "海洋防衛パック",
} as const;

type StoredRewards = RewardState & {
    packsBySong?: Record<string, Partial<PackCounts>>;
    aquariumFishIds?: FishId[];
    aquariumUpdatedAt?: number;
    aquariumWaterQuality?: number;
};

function readCount(value: unknown): number {
    return readOptionalCount(value) ?? 0;
}

function readOptionalCount(value: unknown): number | undefined {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function readAquarium(id: string, fishIds: unknown, updatedAt: unknown, waterQuality: unknown): AquariumSaveData {
    return {
        id,
        fishIds: Array.isArray(fishIds) ? fishIds.flatMap((fish) =>
            typeof fish?.packId === "string" && typeof fish?.fishId === "string"
                ? [{ packId: fish.packId, fishId: fish.fishId }] : []) : [],
        updatedAt: readOptionalCount(updatedAt),
        waterQuality: typeof waterQuality === "number" && waterQuality >= 0 && waterQuality <= MAX_WATER_QUALITY
            ? waterQuality : undefined,
    };
}

export function loadRewardState(): RewardState {
    const state: RewardState = { totalCoins: 0, packsByPackId: {} };
    try {
        const current = localStorage.getItem(STORAGE_KEY);
        const raw = current ?? localStorage.getItem(LEGACY_STORAGE_KEY);
        if (!raw) return state;

        const saved = JSON.parse(raw) as StoredRewards | null;
        state.totalCoins = readCount(saved?.totalCoins);
        state.aquariums = Array.isArray(saved?.aquariums)
            ? saved.aquariums.flatMap((tank) => typeof tank?.id === "string"
                ? [readAquarium(tank.id, tank.fishIds, tank.updatedAt, tank.waterQuality)] : [])
            : [readAquarium(INITIAL_AQUARIUM_ID, saved?.aquariumFishIds, saved?.aquariumUpdatedAt, saved?.aquariumWaterQuality)];
        if (Array.isArray(saved?.fishProgress)) {
            state.fishProgress = saved.fishProgress.flatMap((fish) =>
                typeof fish?.packId === "string" && typeof fish?.fishId === "string"
                    ? [{
                        packId: fish.packId,
                        fishId: fish.fishId,
                        level: readCount(fish.level),
                        maxHp: readOptionalCount(fish.maxHp),
                        maxHunger: readOptionalCount(fish.maxHunger),
                        hp: readOptionalCount(fish.hp),
                        hunger: readOptionalCount(fish.hunger),
                        isSick: fish.isSick === true,
                        playCount: readCount(fish.playCount),
                        isEvolved: typeof fish.isEvolved === "boolean" ? fish.isEvolved : undefined,
                    }]
                    : []);
        }
        for (const packId of PACK_IDS) {
            const savedPack = saved?.packsByPackId?.[packId];
            const legacyPack = current === null ? saved?.packsBySong?.[LEGACY_PACK_NAMES[packId]] : undefined;
            if (!savedPack && !legacyPack) continue;
            const pack: Partial<PackCounts> = {};
            for (const rarity of PACK_RARITIES) {
                // Both legacy counters track the same drops; the name counter can include earlier drops.
                pack[rarity] = Math.max(readCount(savedPack?.[rarity]), readCount(legacyPack?.[rarity]));
            }
            state.packsByPackId[packId] = pack;
        }
    } catch {
        // Storage may be unavailable or contain invalid JSON.
    }
    return state;
}

export function saveRewardState(state: RewardState): void {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
        // Keep the in-memory state available for the current session.
    }
}

export function removeLegacyRewardState(): void {
    try {
        localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
        // Storage may be unavailable.
    }
}
