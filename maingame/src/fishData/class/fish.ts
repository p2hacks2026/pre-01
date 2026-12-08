import type { Rarity } from "../type/rarity.ts";
import type { HabitatType } from "../type/habitType.ts";
import type { Buff } from "../interface/buff.ts";

export class Fish {
    public readonly name: string;
    public readonly rarity: Rarity;
    public readonly habitat: HabitatType;
    public readonly buffs: readonly Buff[];
    public level: number = 0;
    public hunger: number = 0;
    public isSick: boolean = false;
    constructor(name:string,rarity:Rarity,habitat:HabitatType,buffs:Buff[]) {
        this.name = name;
        this.rarity = rarity;
        this.habitat = habitat;
        this.buffs = buffs;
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