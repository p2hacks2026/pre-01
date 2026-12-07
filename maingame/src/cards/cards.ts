import { Fish } from "../fishData/class/fish.ts";
import { SuperFish } from "../fishData/class/superFish.ts";
/*
new Fish(name:string,Rarity,habitat,buff[]);
buff = {type: BuffType,baseValue: number,levelBonus: number}
ex) {type:"coinAmount",baseValue:0.1,levelBonus,1}
new SuperFish(name:string,habitat,buff[],evolve)
evolve = {requiredLevel: number,requiredPlayCount: number,evolvedImage: string,evolvedBuffs: Buff[];}
*/
type Cards = Record<string, Record<string, Fish | undefined> | undefined>;
export const cards:Cards = {
    pack01:{
        fish01:new Fish("testCommonFish","C","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}]),
        fish02:new Fish("testRareFish","R","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}]),
        fish03:new Fish("testSuperRareFish","SR","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}]),
        fish04:new Fish("testCommonFish","C","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}]),
        fish05:new Fish("testCommonFish","C","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}]),
        fish06:new Fish("testCommonFish","C","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}]),
        fish07:new Fish("testCommonFish","C","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}]),
        fish08:new Fish("testCommonFish","C","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}]),
        fish09:new Fish("testCommonFish","C","river",[{type:"coinAmount",baseValue:0.1,levelBonus:1}]),
        fish10:new SuperFish("test?RareFish","river",[{type:"coinAmount",baseValue:-0.1,levelBonus:0.1}],{requiredLevel:1,requiredPlayCount: 1,evolvedBuffs: [{type:"coinAmount",baseValue:5,levelBonus:1}]})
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