import { Fish } from "../fishData/class/fish.ts";
import { SuperFish } from "../fishData/class/superFish.ts";
/*
new Fish(name:string,Rarity,habitat,buff[],{maxHp, maxHunger}, { movementType, sprite });
buff = {type: BuffType,baseValue: number,levelBonus: number}
ex) {type:"coinAmount",baseValue:0.1,levelBonus,1}
new SuperFish(name:string,habitat,buff[],evolve,{maxHp, maxHunger}, { movementType, sprite })
evolve = {requiredLevel: number,requiredPlayCount: number,evolvedImage: string,evolvedBuffs: Buff[];}
*/
type Cards = Record<string, Record<string, Fish | undefined> | undefined>;
export const cards:Cards = {
    pack01:{
        fish01:new Fish("testCommonFish","C","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish" }),
        fish02:new Fish("testRareFish","R","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}], { maxHp: 110, maxHunger: 10080 }, { movementType: "Fish" }),
        fish03:new Fish("testSuperRareFish","SR","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}], { maxHp: 120, maxHunger: 10080 }, { movementType: "Fish" }),
        fish04:new SuperFish("test?RareFish","river",[{type:"coinAmount",baseValue:-0.1,levelBonus:0.1}],{requiredLevel:1,requiredPlayCount: 1,evolvedBuffs: [{type:"coinAmount",baseValue:5,levelBonus:1}]}, { maxHp: 130, maxHunger: 10080 }, { movementType: "Fish" }),
        fish05:new Fish("testCommonJellyfish","C","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish" }),
        fish06:new Fish("testRareJellyfish","R","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish" }),
        fish07:new Fish("testSuperRareJellyfish","SR","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish" }),
        fish08:new SuperFish("test?RareJellyfish","river",[{type:"coinAmount",baseValue:-0.1,levelBonus:0.1}],{requiredLevel:1,requiredPlayCount: 1,evolvedBuffs: [{type:"coinAmount",baseValue:5,levelBonus:1}]}, { maxHp: 130, maxHunger: 10080 }, { movementType: "Jellyfish" }),
        fish09:new Fish("testCommonSquid","C","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid" }),
        fish10:new Fish("testRareSquid","R","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid" }),
        fish11:new Fish("testSuperRareSquid","SR","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid" }),
        fish12:new SuperFish("test?Squid","river",[{type:"coinAmount",baseValue:-0.1,levelBonus:0.1}],{requiredLevel:1,requiredPlayCount: 1,evolvedBuffs: [{type:"coinAmount",baseValue:5,levelBonus:1}]}, { maxHp: 130, maxHunger: 10080 }, { movementType: "Squid" }),
        fish13:new Fish("testCommonGiantIsopod","C","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod" }),
    },
    pack02:{
    },
    pack03:{
    },
    pack04:{
    },
    pack05:{
    },
}

export const DEBUG_SICK_FISH_ID = { packId: "debug", fishId: "sickFish" } as const;

if (import.meta.env.DEV) {
    cards[DEBUG_SICK_FISH_ID.packId] = {
        [DEBUG_SICK_FISH_ID.fishId]: new Fish("病気テスト魚", "C", "river", [
            { type: "coinChance", baseValue: 0.1, levelBonus: 0 },
            { type: "packChance", baseValue: 0.1, levelBonus: 0 },
            { type: "rarePackChance", baseValue: 0.1, levelBonus: 0 },
            { type: "missCancel", baseValue: 0.1, levelBonus: 0 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish" }),
    };
}
