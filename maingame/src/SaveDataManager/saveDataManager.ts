import { AquariumManager, INITIAL_AQUARIUM_ID, LEGACY_AQUARIUM_ID, MAX_WATER_QUALITY } from "../Aquarium/AquariumManager.ts";
import type { AquariumPlacementResult } from "../Aquarium/AquariumManager.ts";
import { addCoins, consumeCoins, getCoins, setCoins } from "../coin/coin.ts";
import { cards } from "../cards/cards.ts";
import { acquireFish, getCards } from "../cards/getCard.ts";
import { SuperFish } from "../fishData/class/superFish.ts";
import type { Fish } from "../fishData/class/fish.ts";
import type { FishId } from "../fishData/interface/fishId.ts";
import { PACK_RARITIES } from "../SaveData/rewards.ts";
import type { PackCounts, PackId, PackRarity, RewardState } from "../SaveData/rewards.ts";
import { loadRewardState, removeLegacyRewardState, saveRewardState } from "./rewardStorage.ts";

let initialized = false;
let packsByPackId: RewardState["packsByPackId"] = {};
const aquariumManager = new AquariumManager();

export const aquariumView = Object.freeze({
    getAquariums: aquariumManager.getAquariums.bind(aquariumManager),
    getAquariumInfo: aquariumManager.getAquariumInfo.bind(aquariumManager),
    getFishInAquarium: aquariumManager.getFishInAquarium.bind(aquariumManager),
    getAllStockedFish: aquariumManager.getAllStockedFish.bind(aquariumManager),
    getFishAquarium: aquariumManager.getFishAquarium.bind(aquariumManager),
    getWaterQuality: aquariumManager.getWaterQuality.bind(aquariumManager),
    computeActiveFishBuffs: aquariumManager.computeActiveFishBuffs.bind(aquariumManager),
});

const coinsPerFishLevel = 100;
const filterWaterQualityPoints = 30;
export type FishCareTool = "feed" | "medicine";
export type AquariumTool = FishCareTool | "filter";
export const aquariumFishEvents = new EventTarget();

type FishLevelUpResult = "leveled-up" | "not-owned" | "insufficient-coins" | "level-limit";
type AquariumToolResult = "used" | "aquarium-not-found" | "fish-not-in-tank" | "fish-sick" | "fish-already-full"
    | "fish-already-healthy" | "water-already-clean" | "insufficient-coins";

export function initSaveData(): void {
    if (initialized) return;

    const saved = loadRewardState();
    setCoins(saved.totalCoins);
    packsByPackId = saved.packsByPackId;
    for (const progress of saved.fishProgress ?? []) {
        const fish = getCards(progress.packId, progress.fishId);
        if (!fish) continue;
        fish.level = progress.level;
        fish.restoreVitals(progress);
        fish.isSick = fish.isOwned && progress.isSick === true;
        if (fish instanceof SuperFish) {
            fish.playCount = fish.isOwned ? (progress.playCount ?? 0) : 0;
            fish.restoreEvolution(progress.isEvolved);
        }
    }
    aquariumManager.restoreSaveData(saved.aquariums ?? []);
    initialized = true;
    advanceAquariumVitals(Date.now());
    if (saved.aquariums?.some(({ id }) => id === LEGACY_AQUARIUM_ID)) saveRewards();
}

export function resetSaveData(): void {
    // Reset replaces all saved state, so skip loading and advancing old aquarium data.
    initialized = true;
    setCoins(0);
    packsByPackId = {};
    aquariumManager.restoreSaveData([]);

    for (const pack of Object.values(cards)) {
        for (const fish of Object.values(pack ?? {})) {
            if (!fish) continue;
            fish.level = 0;
            fish.restoreVitals({});
            if (fish instanceof SuperFish) {
                fish.playCount = 0;
                fish.restoreEvolution(false);
            }
        }
    }

    saveRewards();
    removeLegacyRewardState();
}

/** Persists the current coin balance, unopened pack inventory, fish progress and aquarium. */
export function saveRewards(): void {
    initSaveData();
    const fishProgress = Object.entries(cards).flatMap(([packId, pack]) =>
        Object.entries(pack ?? {}).flatMap(([fishId, fish]) =>
            fish?.isOwned ? [{
                packId,
                fishId,
                level: fish.level,
                maxHp: fish.maxHp,
                maxHunger: fish.maxHunger,
                hp: fish.hp,
                hunger: fish.hunger,
                isSick: fish.isSick,
                playCount: fish instanceof SuperFish ? fish.playCount : undefined,
                isEvolved: fish instanceof SuperFish ? fish.isEvolved : undefined,
            }] : []));
    saveRewardState({
        totalCoins: getCoins(),
        packsByPackId,
        fishProgress,
        aquariums: aquariumManager.getSaveData(),
    });
}

export function tickAquariumVitals(): void {
    initSaveData();
    advanceAquariumVitals(Date.now());
}

function advanceAquariumVitals(now: number): void {
    const { changed, fishDied, careUpdated } = aquariumManager.advanceVitals(now);
    if (changed) saveRewards();
    if (fishDied) aquariumFishEvents.dispatchEvent(new Event("fish-died"));
    if (careUpdated) aquariumFishEvents.dispatchEvent(new Event("care-updated"));
}

export function addFishToAquarium(id: FishId, aquariumId?: string): AquariumPlacementResult {
    initSaveData();
    const now = Date.now();
    advanceAquariumVitals(now);
    const result = aquariumManager.addFish(aquariumId, id, now);
    if (result === "added") saveRewards();
    return result;
}

export function removeFishFromAquarium(id: FishId): boolean {
    initSaveData();
    advanceAquariumVitals(Date.now());
    if (!aquariumManager.removeFish(id)) return false;
    saveRewards();
    return true;
}

export function moveFishBetweenAquariums(id: FishId, destinationId: string): AquariumPlacementResult {
    initSaveData();
    const now = Date.now();
    advanceAquariumVitals(now);
    const result = aquariumManager.moveFish(id, destinationId, now);
    if (result === "added") {
        saveRewards();
        aquariumFishEvents.dispatchEvent(new Event("stocking-updated"));
    }
    return result;
}

export function wipeAllAquariums(): void {
    initSaveData();
    const { changed, fishDied, careUpdated } = aquariumManager.advanceVitals(Date.now());
    const removed = aquariumManager.clearAllStockedFish();
    if (changed || removed) saveRewards();
    if (fishDied) aquariumFishEvents.dispatchEvent(new Event("fish-died"));
    if (careUpdated) aquariumFishEvents.dispatchEvent(new Event("care-updated"));
    if (removed) aquariumFishEvents.dispatchEvent(new Event("stocking-updated"));
}

export function spendCoins(amount: number): boolean {
    initSaveData();
    if (!consumeCoins(amount)) return false;
    saveRewards();
    return true;
}

export function setAquariumWaterQuality(quality: number, aquariumId: string = INITIAL_AQUARIUM_ID): number | undefined {
    if (!Number.isFinite(quality) || quality < 0 || quality > MAX_WATER_QUALITY) {
        throw new RangeError(`水質は 0〜${MAX_WATER_QUALITY} の数値で指定してください。`);
    }
    initSaveData();
    if (aquariumManager.getWaterQuality(aquariumId) === undefined) return;
    advanceAquariumVitals(Date.now());
    aquariumManager.setWaterQuality(aquariumId, quality);
    saveRewards();
    aquariumFishEvents.dispatchEvent(new Event("care-updated"));
    return aquariumManager.getWaterQuality(aquariumId);
}

export function getFishCareCost(tool: FishCareTool, fish: Fish): number {
    if (tool === "feed") {
        const missingFullness = (fish.maxHunger - fish.hunger) / fish.maxHunger;
        return Math.round(10 + (2500 - 10) * missingFullness);
    }

    const missingHealth = (fish.maxHp - Math.max(1, fish.hp)) / Math.max(1, fish.maxHp - 1);
    const recoveryCost = Math.round(10 + (2000 - 10) * missingHealth);
    return recoveryCost + (fish.isSick ? 100 : 0);
}

export function getWaterFilterCost(waterQuality: number): number {
    const missingQuality = (MAX_WATER_QUALITY - waterQuality) / MAX_WATER_QUALITY;
    return Math.round(100 + (5000 - 100) * missingQuality);
}

export function getFishCareBlockReason(tool: FishCareTool, fish: Fish):
    "fish-sick" | "fish-already-full" | "fish-already-healthy" | undefined {
    if (tool === "feed") {
        if (fish.isSick) return "fish-sick";
        if (fish.hunger === fish.maxHunger) return "fish-already-full";
    } else if (!fish.isSick && fish.hp === fish.maxHp) {
        return "fish-already-healthy";
    }
}

export function useAquariumTool(tool: AquariumTool, target?: FishId, aquariumId: string = INITIAL_AQUARIUM_ID): AquariumToolResult {
    initSaveData();
    advanceAquariumVitals(Date.now());

    const waterQuality = aquariumManager.getWaterQuality(aquariumId);
    if (waterQuality === undefined) return "aquarium-not-found";

    if (tool === "filter") {
        if (waterQuality === MAX_WATER_QUALITY) return "water-already-clean";
        if (!consumeCoins(getWaterFilterCost(waterQuality))) return "insufficient-coins";
        aquariumManager.improveWaterQuality(aquariumId, filterWaterQualityPoints);
    } else {
        const fish = target && aquariumManager.getStockedFish(aquariumId, target);
        if (!fish) return "fish-not-in-tank";

        const reason = getFishCareBlockReason(tool, fish);
        if (reason) return reason;
        if (!consumeCoins(getFishCareCost(tool, fish))) return "insufficient-coins";

        if (tool === "feed") {
            fish.hunger = fish.maxHunger;
        } else {
            fish.hp = fish.maxHp;
            fish.isSick = false;
        }
    }
    saveRewards();
    aquariumFishEvents.dispatchEvent(new Event("care-updated"));
    return "used";
}

export function grantFish(id: FishId): Fish | undefined {
    initSaveData();
    const fish = acquireFish(id);
    if (fish) saveRewards();
    return fish;
}

function calculateFishLevelUpCost(level: number): number | undefined {
    const cost = level * coinsPerFishLevel;
    return Number.isSafeInteger(level) && Number.isSafeInteger(cost) ? cost : undefined;
}

export function getFishLevelUpCost(id: FishId): number | undefined {
    initSaveData();
    const fish = getCards(id.packId, id.fishId);
    return fish?.isOwned ? calculateFishLevelUpCost(fish.level) : undefined;
}

export function levelUpFish(id: FishId): FishLevelUpResult {
    initSaveData();
    const fish = getCards(id.packId, id.fishId);
    if (!fish?.isOwned) return "not-owned";

    const cost = calculateFishLevelUpCost(fish.level);
    if (cost === undefined) return "level-limit";
    if (!consumeCoins(cost)) return "insufficient-coins";

    acquireFish(id);
    saveRewards();
    return "leveled-up";
}

export function evolveFish(id: FishId): boolean {
    initSaveData();
    const fish = getCards(id.packId, id.fishId);
    if (!(fish instanceof SuperFish) || !fish.evolve()) return false;

    saveRewards();
    return true;
}

export function getUnopenedPackCount(packId: PackId, rarity: PackRarity): number {
    initSaveData();
    return packsByPackId[packId]?.[rarity] ?? 0;
}

export function getTotalUnopenedPacks(): number {
    initSaveData();
    let count = 0;
    for (const pack of Object.values(packsByPackId)) {
        for (const rarity of PACK_RARITIES) {
            count += pack[rarity] ?? 0;
        }
    }
    return count;
}

export function addUnopenedPacks(packId: PackId, packs: Readonly<PackCounts>): void {
    initSaveData();
    grantRewards(0, packId, packs);
}

export function consumeUnopenedPacks(packId: PackId, rarity: PackRarity, amount = 1): boolean {
    initSaveData();
    if (!Number.isSafeInteger(amount) || amount < 0) {
        throw new RangeError("Invalid pack consumption");
    }
    const count = getUnopenedPackCount(packId, rarity);
    if (amount > count) return false;
    if (amount === 0) return true;

    packsByPackId[packId] = { ...packsByPackId[packId], [rarity]: count - amount };
    saveRewards();
    return true;
}

/** Validates the entire opening before consuming packs or acquiring any fish. */
export function openPackRewards(
    packId: PackId,
    consumption: Readonly<Partial<PackCounts>>,
    fishIds: readonly FishId[],
) {
    initSaveData();
    const updatedPacks = {} as PackCounts;
    let packCount = 0;
    for (const rarity of PACK_RARITIES) {
        const amount = consumption[rarity] ?? 0;
        const available = getUnopenedPackCount(packId, rarity);
        if (!Number.isSafeInteger(amount) || amount < 0 || amount > available) return undefined;
        updatedPacks[rarity] = available - amount;
        packCount += amount;
    }
    if (packCount === 0 || fishIds.length === 0) return undefined;
    for (const id of fishIds) {
        if (id.packId !== packId || !getCards(id.packId, id.fishId)) return undefined;
    }

    packsByPackId[packId] = updatedPacks;
    const drawn = fishIds.map((id) => {
        const fish = acquireFish(id)!; // All IDs were validated above.
        return { id, fish, rarity: fish.currentRarity, isNew: fish.level === 1, newLevel: fish.level };
    });
    saveRewards();
    return drawn;
}

/** Call once when the activity that earned these rewards is finalized. */
export function grantRewards(
    coins: number,
    packId: PackId,
    packs: Readonly<PackCounts>,
    caughtFishIds: readonly FishId[] = [],
    rhythmPlay?: { cleared: boolean },
): string[] {
    initSaveData();
    const updatedPacks = {} as PackCounts;
    for (const rarity of PACK_RARITIES) {
        const count = packs[rarity];
        const updatedCount = getUnopenedPackCount(packId, rarity) + count;
        if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(updatedCount)) {
            throw new RangeError("Invalid pack reward");
        }
        updatedPacks[rarity] = updatedCount;
    }

    const previouslyReady = rhythmPlay && new Set(aquariumManager.getEvolutionReadyFish());
    addCoins(coins);
    packsByPackId[packId] = updatedPacks;
    for (const id of caughtFishIds) acquireFish(id);
    if (rhythmPlay?.cleared) aquariumManager.advanceSuperFishPlayCounts();
    saveRewards();
    return previouslyReady ? aquariumManager.getEvolutionReadyFish()
        .filter((fish) => !previouslyReady.has(fish))
        .map((fish) => fish.name) : [];
}
