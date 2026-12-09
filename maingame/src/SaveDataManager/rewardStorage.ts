import { PACK_IDS, PACK_RARITIES } from "../SaveData/rewards.ts";
import type { PackCounts, RewardState } from "../SaveData/rewards.ts";
import { MAX_WATER_QUALITY } from "../Aquarium/Aquarium.ts";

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

type StoredRewards = RewardState & { packsBySong?: Record<string, Partial<PackCounts>> };

function readCount(value: unknown): number {
    return readOptionalCount(value) ?? 0;
}

function readOptionalCount(value: unknown): number | undefined {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

export function loadRewardState(): RewardState {
    const state: RewardState = { totalCoins: 0, packsByPackId: {} };
    try {
        const current = localStorage.getItem(STORAGE_KEY);
        const raw = current ?? localStorage.getItem(LEGACY_STORAGE_KEY);
        if (!raw) return state;

        const saved = JSON.parse(raw) as StoredRewards | null;
        state.totalCoins = readCount(saved?.totalCoins);
        state.aquariumUpdatedAt = readOptionalCount(saved?.aquariumUpdatedAt);
        const waterQuality = saved?.aquariumWaterQuality;
        if (typeof waterQuality === "number" && waterQuality >= 0 && waterQuality <= MAX_WATER_QUALITY) {
            state.aquariumWaterQuality = waterQuality;
        }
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
        if (Array.isArray(saved?.aquariumFishIds)) {
            state.aquariumFishIds = saved.aquariumFishIds.flatMap((id) =>
                typeof id?.packId === "string" && typeof id?.fishId === "string"
                    ? [{ packId: id.packId, fishId: id.fishId }]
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
