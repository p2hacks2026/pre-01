import { Fish } from "./fish.ts";
import type { Rarity } from "../type/rarity.ts";
import type { HabitatType } from "../type/habitType.ts";
import type { Buff } from "../interface/buff.ts";
import type { Evolution } from "../interface/evolve.ts";

export class SuperFish extends Fish {
    public readonly evolution: Evolution;
    public playCount: number = 0;
    constructor(
        name: string,
        habitat: HabitatType,
        buffs: Buff[],
        evolution:Evolution
    ) {
        super(name, "?R", habitat, buffs);
        this.evolution = evolution;
    }
    get isEvolved(): boolean {
        return (
            this.level >= this.evolution.requiredLevel &&
            this.playCount >= this.evolution.requiredPlayCount
        );
    }
    override get currentBuff():readonly Buff[]{
        return this.isEvolved ? this.evolution.evolvedBuffs : super.currentBuff;
    }
    override get currentRarity(): Rarity{
        return this.isEvolved ? "!R" : super.currentRarity;
    }
}