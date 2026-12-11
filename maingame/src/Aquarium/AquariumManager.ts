import { Aquarium, MAX_WATER_QUALITY } from "./Aquarium.ts";
import type { AddFishResult } from "./Aquarium.ts";
import { sumFishBuffs } from "./fishEffects.ts";
import type { ActiveBuffSummary } from "./fishEffects.ts";
import { getCards } from "../cards/getCard.ts";
import type { Fish } from "../fishData/class/fish.ts";
import { SuperFish } from "../fishData/class/superFish.ts";
import type { FishId } from "../fishData/interface/fishId.ts";
import { HABITAT_TYPES } from "../fishData/type/habitType.ts";
import type { HabitatType } from "../fishData/type/habitType.ts";
import type { AquariumSaveData } from "../SaveData/rewards.ts";

export { MAX_WATER_QUALITY };
export const INITIAL_AQUARIUM_ID = HABITAT_TYPES[0];
export const LEGACY_AQUARIUM_ID = "initial";
const millisecondsPerMinute = 60_000;

interface ManagedAquarium {
    aquarium: Aquarium;
    updatedAt?: number;
}

export type AquariumPlacementResult = AddFishResult | "aquarium-not-found";

function isTimestamp(value: number | undefined): value is number {
    return value !== undefined && Number.isSafeInteger(value) && value >= 0;
}

/** Manages in-memory state. SaveDataManager owns the shared instance and persists its changes. */
export class AquariumManager {
    private readonly aquariums = new Map<string, ManagedAquarium>();

    constructor(capacities: Readonly<Partial<Record<HabitatType, number>>> = {}) {
        for (const habitat of HABITAT_TYPES) {
            this.aquariums.set(habitat, { aquarium: new Aquarium(capacities[habitat] ?? 10, habitat) });
        }
    }

    getAquariums() {
        return [...this.aquariums.keys()].map((id) => this.getAquariumInfo(id)!);
    }

    getAquariumInfo(id: string) {
        const tank = this.aquariums.get(id);
        if (!tank) return;
        const { habitat, count, capacity, waterQuality, isFull } = tank.aquarium;
        return { id, habitat, count, capacity, waterQuality, isFull };
    }

    getFishInAquarium(id: string): readonly Fish[] {
        return this.aquariums.get(id)?.aquarium.getFish() ?? [];
    }

    getAllStockedFish(): readonly Fish[] {
        return [...this.aquariums.values()].flatMap(({ aquarium }) => aquarium.getFish());
    }

    getFishAquarium(id: FishId): string | undefined {
        for (const [aquariumId, { aquarium }] of this.aquariums) {
            if (aquarium.has(id)) return aquariumId;
        }
    }

    addFish(aquariumId: string | undefined, id: FishId, now: number): AquariumPlacementResult {
        aquariumId ??= getCards(id.packId, id.fishId)?.habitat;
        if (aquariumId === undefined) return "not-found";
        const tank = this.aquariums.get(aquariumId);
        if (!tank) return "aquarium-not-found";
        if (this.getFishAquarium(id) !== undefined) return "already-added";

        const wasEmpty = tank.aquarium.count === 0;
        const result = tank.aquarium.add(id);
        if (wasEmpty && result === "added") tank.updatedAt = now;
        return result;
    }

    removeFish(id: FishId): boolean {
        for (const tank of this.aquariums.values()) {
            if (tank.aquarium.remove(id)) {
                if (tank.aquarium.count === 0) tank.updatedAt = undefined;
                return true;
            }
        }
        return false;
    }

    moveFish(id: FishId, destinationId: string, now: number): AquariumPlacementResult {
        const sourceId = this.getFishAquarium(id);
        if (sourceId === undefined) return "not-found";
        if (sourceId === destinationId) return "already-added";
        const destination = this.aquariums.get(destinationId);
        if (!destination) return "aquarium-not-found";

        const wasEmpty = destination.aquarium.count === 0;
        const result = destination.aquarium.add(id);
        if (result === "added") {
            const source = this.aquariums.get(sourceId)!;
            source.aquarium.remove(id);
            if (source.aquarium.count === 0) source.updatedAt = undefined;
            if (wasEmpty) destination.updatedAt = now;
        }
        return result;
    }

    clearAllStockedFish(): boolean {
        let removed = false;
        for (const tank of this.aquariums.values()) {
            for (const id of tank.aquarium.getFishIds()) {
                tank.aquarium.remove(id);
                removed = true;
            }
            tank.updatedAt = undefined;
        }
        return removed;
    }

    computeActiveFishBuffs(): ActiveBuffSummary {
        return sumFishBuffs(this.getAllStockedFish());
    }

    getEvolutionReadyFish(): readonly SuperFish[] {
        return this.getAllStockedFish().filter((fish): fish is SuperFish => fish instanceof SuperFish && fish.canEvolve);
    }

    advanceSuperFishPlayCounts(): void {
        for (const fish of this.getAllStockedFish()) {
            if (fish instanceof SuperFish) fish.playCount += 1;
        }
    }

    getWaterQuality(aquariumId: string): number | undefined {
        return this.aquariums.get(aquariumId)?.aquarium.waterQuality;
    }

    setWaterQuality(aquariumId: string, quality: number): void {
        this.aquariums.get(aquariumId)?.aquarium.restoreWaterQuality(quality);
    }

    improveWaterQuality(aquariumId: string, points: number): void {
        this.aquariums.get(aquariumId)?.aquarium.improveWaterQuality(points);
    }

    getStockedFish(aquariumId: string, id: FishId): Fish | undefined {
        if (!this.aquariums.get(aquariumId)?.aquarium.has(id)) return;
        const fish = getCards(id.packId, id.fishId);
        return fish?.isOwned ? fish : undefined;
    }

    advanceVitals(now: number): { changed: boolean; fishDied: boolean; careUpdated: boolean } {
        if (!isTimestamp(now)) return { changed: false, fishDied: false, careUpdated: false };
        let changed = false;
        let fishDied = false;
        let careUpdated = false;
        for (const tank of this.aquariums.values()) {
            const { aquarium } = tank;
            if (aquarium.count === 0) continue;
            if (!isTimestamp(tank.updatedAt) || tank.updatedAt > now) {
                tank.updatedAt = now;
                changed = true;
                continue;
            }

            const elapsedMinutes = Math.floor((now - tank.updatedAt) / millisecondsPerMinute);
            if (elapsedMinutes === 0) continue;
            tank.updatedAt += elapsedMinutes * millisecondsPerMinute;
            changed = true;
            careUpdated = true;

            for (let minute = 0; minute < elapsedMinutes && aquarium.count > 0; minute++) {
                aquarium.degradeWaterQuality();
                const sicknessChance = aquarium.sicknessChance;
                for (const id of aquarium.getFishIds()) {
                    const fish = getCards(id.packId, id.fishId);
                    if (fish?.isOwned) {
                        const starvationDamage = fish.hunger > 0 ? 0 : 1;
                        const sicknessDamage = fish.isSick ? 1 : 0;
                        fish.hunger -= 1;
                        fish.hp -= starvationDamage + sicknessDamage;
                        if (fish.isOwned && !fish.isSick && Math.random() < sicknessChance) fish.isSick = true;
                    }
                    if (!fish?.isOwned) {
                        aquarium.remove(id);
                        fishDied = true;
                    }
                }
            }
            if (aquarium.count === 0) tank.updatedAt = undefined;
        }
        return { changed, fishDied, careUpdated };
    }

    getSaveData(): AquariumSaveData[] {
        return [...this.aquariums].map(([id, { aquarium, updatedAt }]) => ({
            id,
            fishIds: aquarium.getFishIds(),
            waterQuality: aquarium.waterQuality,
            updatedAt: aquarium.count > 0 ? updatedAt : undefined,
        }));
    }

    restoreSaveData(savedAquariums: readonly AquariumSaveData[]): void {
        this.clearAllStockedFish();
        for (const { aquarium } of this.aquariums.values()) aquarium.restoreWaterQuality();
        const restored = new Set<string>();
        for (const { id, waterQuality, updatedAt, fishIds } of savedAquariums) {
            const tank = this.aquariums.get(id);
            if (!tank || restored.has(id)) continue;
            restored.add(id);
            tank.aquarium.restoreWaterQuality(waterQuality);
            for (const fishId of fishIds) {
                if (this.getFishAquarium(fishId) === undefined) tank.aquarium.add(fishId);
            }
            tank.updatedAt = tank.aquarium.count > 0 && isTimestamp(updatedAt) ? updatedAt : undefined;
        }

        const legacy = savedAquariums.find(({ id }) => id === LEGACY_AQUARIUM_ID);
        if (!legacy) return;
        const migrated = new Set<HabitatType>();
        for (const fishId of legacy.fishIds) {
            const habitat = getCards(fishId.packId, fishId.fishId)?.habitat;
            if (habitat === undefined || this.getFishAquarium(fishId) !== undefined) continue;
            const tank = this.aquariums.get(habitat)!;
            if (tank.aquarium.add(fishId) === "added") migrated.add(habitat);
        }

        // The old shared water quality and clock apply to each tank receiving its fish.
        if (migrated.size === 0) migrated.add(INITIAL_AQUARIUM_ID);
        for (const habitat of migrated) {
            if (restored.has(habitat)) continue;
            const tank = this.aquariums.get(habitat)!;
            tank.aquarium.restoreWaterQuality(legacy.waterQuality);
            tank.updatedAt = tank.aquarium.count > 0 && isTimestamp(legacy.updatedAt) ? legacy.updatedAt : undefined;
        }
    }
}

