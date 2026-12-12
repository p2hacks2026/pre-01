import { Fish } from "./fish.ts";
import type { FishAppearance, FishLimits } from "./fish.ts";
import type { Rarity } from "../type/rarity.ts";
import type { HabitatType } from "../type/habitType.ts";
import type { Buff } from "../interface/buff.ts";
import type { Evolution } from "../interface/evolve.ts";

export class SuperFish extends Fish {
    public readonly evolution: Evolution;
    public playCount: number = 0;
    private evolved = false;
    constructor(
        name: string,
        habitat: HabitatType,
        buffs: Buff[],
        evolution:Evolution,
        limits?: FishLimits,
        appearance?: FishAppearance,
    ) {
        super(name, "?R", habitat, buffs, limits, appearance);
        this.evolution = evolution;
    }
    override get level(): number {
        return super.level;
    }
    override set level(value: number) {
        super.level = value;
        if (!this.isOwned) {
            this.evolved = false;
            this.playCount = 0;
        }
    }
    get isEvolved(): boolean {
        return this.isOwned && this.evolved;
    }
    get canEvolve(): boolean {
        return !this.evolved && this.isOwned && this.meetsEvolutionRequirements;
    }
    private get meetsEvolutionRequirements(): boolean {
        return (
            this.level >= this.evolution.requiredLevel &&
            this.playCount >= this.evolution.requiredPlayCount
        );
    }
    evolve(): boolean {
        if (!this.canEvolve) return false;
        this.evolved = true;
        return true;
    }
    restoreEvolution(evolved?: boolean): void {
        // Older saves imply evolution through the saved level and play count.
        this.evolved = this.isOwned && (evolved ?? this.meetsEvolutionRequirements);
    }
    override get currentBuff():readonly Buff[]{
        return this.isEvolved ? this.evolution.evolvedBuffs : super.currentBuff;
    }
    override get currentRarity(): Rarity{
        return this.isEvolved ? "!R" : super.currentRarity;
    }
}
