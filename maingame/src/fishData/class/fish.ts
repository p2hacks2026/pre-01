import type { Rarity } from "../type/rarity.ts";
import type { HabitatType } from "../type/habitType.ts";
import type { Buff } from "../interface/buff.ts";

interface FishVitals {
    maxHp: number;
    maxHunger: number;
    hp: number;
    hunger: number;
}

export type FishLimits = Pick<FishVitals, "maxHp" | "maxHunger">;

export type FishMovementType = "Fish" | "Jellyfish" | "Squid" | "GiantIsopod" | "Stationary";

export interface FishAppearance {
    movementType?: FishMovementType;
    /** Aquarium sprite size multiplier. Defaults to 1. */
    spriteScale?: number;
    sprite?: {
        src: string;
        // The source faces right by default. Sheet frames are read left to right, then top to bottom.
        allowFlip?: boolean;
        sheet?: { frameWidth: number; frameHeight: number; frameCount: number; framesPerSecond: number };
    };
}

function readLimit(value: number | undefined, fallback: number): number {
    return value !== undefined && Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

export class Fish {
    public readonly name: string;
    public readonly rarity: Rarity;
    public readonly habitat: HabitatType;
    public readonly buffs: readonly Buff[];
    private fishLevel = 0;
    private health = 0;
    private fullness = 0;
    private readonly initialLimits: FishLimits;
    private limits: FishLimits;
    public isSick: boolean = false;
    public readonly movementType: FishMovementType;
    public readonly spriteScale: number;
    public readonly sprite: FishAppearance["sprite"];
    constructor(name:string,rarity:Rarity,habitat:HabitatType,buffs:Buff[], limits?: FishLimits, appearance?: FishAppearance) {
        this.name = name;
        this.rarity = rarity;
        this.habitat = habitat;
        this.buffs = buffs;
        const movementType = appearance?.movementType;
        this.movementType = movementType === "Jellyfish" || movementType === "Squid"
            || movementType === "GiantIsopod" || movementType === "Stationary"
            ? movementType : "Fish";
        const spriteScale = appearance?.spriteScale ?? 1;
        this.spriteScale = Number.isFinite(spriteScale) && spriteScale > 0 ? spriteScale : 1;
        this.sprite = appearance?.sprite;
        this.initialLimits = {
            maxHp: readLimit(limits?.maxHp, 100),
            maxHunger: readLimit(limits?.maxHunger, 100),
        };
        this.limits = this.initialLimits;
    }
    get level(): number {
        return this.fishLevel;
    }
    set level(value: number) {
        const wasOwned = this.isOwned;
        this.fishLevel = value;
        if (!this.isOwned) {
            this.health = 0;
            this.fullness = 0;
            this.isSick = false;
        } else if (!wasOwned) {
            this.health = this.maxHp;
            this.fullness = this.maxHunger;
        }
    }
    get maxHp(): number {
        return this.limits.maxHp;
    }
    get maxHunger(): number {
        return this.limits.maxHunger;
    }
    get hp(): number {
        return this.health;
    }
    set hp(value: number) {
        if (!this.isOwned || !Number.isFinite(value)) return;
        this.health = Math.min(this.maxHp, Math.max(0, Math.trunc(value)));
        if (this.health === 0) this.level = 0;
    }
    // Higher values mean the fish is fuller.
    get hunger(): number {
        return this.fullness;
    }
    set hunger(value: number) {
        if (!this.isOwned || !Number.isFinite(value)) return;
        this.fullness = Math.min(this.maxHunger, Math.max(0, Math.trunc(value)));
    }
    restoreVitals(saved: Partial<FishVitals>): void {
        this.limits = {
            maxHp: readLimit(saved.maxHp, this.initialLimits.maxHp),
            maxHunger: readLimit(saved.maxHunger, this.initialLimits.maxHunger),
        };
        this.hunger = saved.hunger ?? this.maxHunger;
        this.hp = saved.hp ?? this.maxHp;
    }
    get currentBuff(): readonly Buff[]{
        return this.buffs;
    }
    get currentRarity(): Rarity{
        return this.rarity;
    }
    get isOwned(): boolean {
        return this.level > 0;
    }
    say(){
        console.log("myNameIs",this.name);
        console.log("myRarityIs",this.rarity);
        console.log("myHabitatIs",this.habitat);
        for(let i=0;i < this.buffs.length;i++){
            console.log("myBuffIs",this.buffs[i]);
        }
    }
}
