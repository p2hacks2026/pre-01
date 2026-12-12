import { getCards } from "../cards/getCard.ts";
import { Fish } from "../fishData/class/fish.ts";
import type { FishId } from "../fishData/interface/fishId.ts";
import type { HabitatType } from "../fishData/type/habitType.ts";

export type AddFishResult = "added" | "not-found" | "not-owned" | "already-added" | "habitat-mismatch" | "full";

export const MAX_WATER_QUALITY = 100;
const minutesToDepleteWaterQuality = 7 * 24 * 60;
const sicknessWaterQualityThreshold = 50;
const sicknessChanceAtThreshold = 0.05;
const maxSicknessChance = 0.5;

export class Aquarium {
    readonly capacity: number;
    readonly habitat: HabitatType;
    private readonly fishIds: FishId[] = [];
    // Keep decay in whole minutes so saving and restoring never accumulates rounding error.
    private cleanMinutes = minutesToDepleteWaterQuality;

    constructor(capacity: number, habitat: HabitatType) {
        if (!Number.isSafeInteger(capacity) || capacity < 0) {
            throw new RangeError("Aquarium capacity must be a non-negative integer");
        }
        this.capacity = capacity;
        this.habitat = habitat;
    }

    get count(): number {
        return this.fishIds.length;
    }

    get isFull(): boolean {
        return this.count >= this.capacity;
    }

    get waterQuality(): number {
        return MAX_WATER_QUALITY * this.cleanMinutes / minutesToDepleteWaterQuality;
    }

    get sicknessChance(): number {
        const waterQuality = this.waterQuality;
        if (waterQuality > sicknessWaterQualityThreshold) {
            const qualityDeficit = (MAX_WATER_QUALITY - waterQuality) / (MAX_WATER_QUALITY - sicknessWaterQualityThreshold);
            return sicknessChanceAtThreshold * qualityDeficit;
        }

        const qualityDeficit = (sicknessWaterQualityThreshold - waterQuality) / sicknessWaterQualityThreshold;
        return sicknessChanceAtThreshold + (maxSicknessChance - sicknessChanceAtThreshold) * qualityDeficit;
    }

    restoreWaterQuality(quality = MAX_WATER_QUALITY): void {
        if (!Number.isFinite(quality)) return;
        const clamped = Math.max(0, Math.min(MAX_WATER_QUALITY, quality));
        this.cleanMinutes = Math.round(clamped / MAX_WATER_QUALITY * minutesToDepleteWaterQuality);
    }

    degradeWaterQuality(): void {
        this.cleanMinutes = Math.max(0, this.cleanMinutes - 1);
    }

    improveWaterQuality(points: number): void {
        if (!Number.isFinite(points) || points < 0) return;
        this.restoreWaterQuality(Math.min(MAX_WATER_QUALITY, this.waterQuality + points));
    }

    has(id: FishId): boolean {
        return this.indexOf(id) !== -1;
    }

    add(id: FishId): AddFishResult {
        const fish = getCards(id.packId, id.fishId);
        if (!(fish instanceof Fish)) return "not-found";
        if (!fish.isOwned) return "not-owned";
        if (this.has(id)) return "already-added";
        if (fish.habitat !== this.habitat) return "habitat-mismatch";
        if (this.isFull) return "full";

        this.fishIds.push({ packId: id.packId, fishId: id.fishId });
        return "added";
    }

    remove(id: FishId): boolean {
        const index = this.indexOf(id);
        if (index === -1) return false;

        this.fishIds.splice(index, 1);
        return true;
    }

    getFishIds(): FishId[] {
        return this.fishIds.map((id) => ({ ...id }));
    }

    getFish(): readonly Fish[] {
        return this.fishIds.flatMap(({ packId, fishId }) => {
            const fish = getCards(packId, fishId);
            return fish?.isOwned ? [fish] : [];
        });
    }

    private indexOf({ packId, fishId }: FishId): number {
        return this.fishIds.findIndex((id) => id.packId === packId && id.fishId === fishId);
    }
}
