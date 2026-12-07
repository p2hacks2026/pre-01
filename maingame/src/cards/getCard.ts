import { Fish } from "../fishData/class/fish.ts";
import type { FishId } from "../fishData/interface/fishId.ts";
import type { Rarity } from "../fishData/type/rarity.ts";
import { cards } from "./cards.ts";
export function getCards(packId:string,fishId:string): Fish | undefined{
    const fish = cards[packId]?.[fishId];
    return fish instanceof Fish ? fish : undefined;
}

/** Uses the registered rarity, so evolution does not remove a fish from its drop pool. */
export function getFishIdsByRarity(packId: string, rarity: Rarity): FishId[] {
    return Object.entries(cards[packId] ?? {})
        .filter(([, fish]) => fish instanceof Fish && fish.rarity === rarity)
        .map(([fishId]) => ({ packId, fishId }));
}

export function getFishIdsByPack(packId: string): FishId[] {
    return Object.entries(cards[packId] ?? {}).flatMap(([fishId, fish]) =>
        fish instanceof Fish ? [{ packId, fishId }] : []);
}

/** Grants one copy in memory. Use grantFish() in saveDataManager.ts or call saveRewards() to persist it. */
export function acquireFish({ packId, fishId }: FishId): Fish | undefined {
    const fish = getCards(packId, fishId);
    if (!fish) return undefined;
    fish.level += 1;
    return fish;
}
