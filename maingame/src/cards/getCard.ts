import { Fish } from "../fishData/class/fish.ts";
import { cards } from "./cards.ts";
export function getCards(packId:string,fishId:string): Fish | undefined{
    return cards[packId]?.[fishId];
}