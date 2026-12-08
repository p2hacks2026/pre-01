import { getCards } from "../cards/getCard.ts";
import { Fish } from "../fishData/class/fish.ts";
import type { FishId } from "../fishData/interface/fishId.ts";

type AddFishResult = "added" | "not-found" | "not-owned" | "already-added" | "full";

export class Aquarium {
    readonly capacity: number;
    private readonly fishIds: FishId[] = [];

    constructor(capacity: number) {
        if (!Number.isSafeInteger(capacity) || capacity < 0) {
            throw new RangeError("Aquarium capacity must be a non-negative integer");
        }
        this.capacity = capacity;
    }

    get count(): number {
        return this.fishIds.length;
    }

    get isFull(): boolean {
        return this.count >= this.capacity;
    }

    has(id: FishId): boolean {
        return this.indexOf(id) !== -1;
    }

    add(id: FishId): AddFishResult {
        const fish = getCards(id.packId, id.fishId);
        if (!(fish instanceof Fish)) return "not-found";
        if (!fish.isOwned) return "not-owned";
        if (this.has(id)) return "already-added";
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

// MVPの暫定上限。シーン遷移をまたいで同じ水槽を使う。
export const aquarium = new Aquarium(5);
