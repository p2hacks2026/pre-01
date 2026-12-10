import { Fish } from "../fishData/class/fish.ts";
import { SuperFish } from "../fishData/class/superFish.ts";
/*
new Fish(name:string,Rarity,habitat,buff[],{maxHp, maxHunger}, { movementType, spriteScale, sprite });
buff = {type: BuffType,baseValue: number,levelBonus: number}
ex) {type:"coinAmount",baseValue:0.1,levelBonus,1}
new SuperFish(name:string,habitat,buff[],evolve,{maxHp, maxHunger}, { movementType, spriteScale, sprite })
evolve = {requiredLevel: number,requiredPlayCount: number,evolvedImage: string,evolvedBuffs: Buff[];}
*/
type Cards = Record<string, Record<string, Fish | undefined> | undefined>;
export const cards:Cards = {
    pack01:{
        fish01: new SuperFish("リュウグウノツカイ", "sea", [], {
            requiredLevel: 1,
            requiredPlayCount: 1,
            evolvedBuffs: [],
        }, { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2.5 }),
        fish02: new Fish("メガマウス", "SR", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 3 }),
        fish03: new Fish("ダイオウイカ", "SR", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 5 }),
        fish04: new Fish("シーラカンス", "SR", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.5 }),
        fish05: new Fish("アカクラゲ", "R", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 1 }),
        fish06: new Fish("チョウチンアンコウ", "R", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish07: new Fish("ダイオウグソクムシ", "R", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 1 }),
        fish08: new Fish("ミズウオ", "R", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.3 }),
        fish09: new Fish("コウモリダコ", "R", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 0.4 }),
        fish10: new Fish("ミツクリザメ", "R", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2.5 }),
        fish11: new Fish("ラブカ", "R", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.5 }),
        fish12: new Fish("クリオネ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 0.2 }),
        fish13: new Fish("ウミウシ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.2 }),
        fish14: new Fish("メンダコ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 0.4 }),
        fish15: new Fish("ホタルイカ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 0.2 }),
        fish16: new Fish("オウムガイ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish17: new Fish("デメニキス", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish18: new Fish("フウセンウナギ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish19: new Fish("ホウライエソ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.5 }),
        fish20: new Fish("アカグツ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.4 }),
        fish21: new Fish("ギンザメ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish22: new Fish("ユメナマコ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 0.4 }),
        fish23: new Fish("シャコ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.2 }),
    },
    pack02:{
        fish01: new SuperFish("ピラルクー", "river", [], {
            requiredLevel: 1,
            requiredPlayCount: 1,
            evolvedBuffs: [],
        }, { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 3 }),
        fish02: new Fish("アロワナ", "SR", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish03: new Fish("アリゲーターガー", "SR", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish04: new Fish("ポリプテルスエンドリケリー", "SR", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 1.5 }),
        fish05: new Fish("ナマズ", "R", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish06: new Fish("オスカー", "R", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish07: new Fish("ブラックバス", "R", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish08: new Fish("ピラニア", "R", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.8 }),
        fish09: new Fish("プレコ", "R", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 2 }),
        fish10: new Fish("エレファントノーズフィッシュ", "R", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.6 }),
        fish11: new Fish("ライギョ", "R", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish12: new Fish("アメリカザリガニ", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.6 }),
        fish13: new Fish("エンゼルフィッシュ", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.8 }),
        fish14: new Fish("モーリー", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish15: new Fish("ドジョウ", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 1 }),
        fish16: new Fish("プラティ", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish17: new Fish("アカヒレ", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish18: new Fish("コリドラス", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.4 }),
        fish19: new Fish("ミナミヌマエビ", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish20: new Fish("金魚", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish21: new Fish("メダカ", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish22: new Fish("ネオンテトラ", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish23: new Fish("グッピー", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
    },
    pack03:{
    },
    pack04:{
    },
    pack05:{
        fish01: new SuperFish("fish01", "land", [], {
            requiredLevel: 1,
            requiredPlayCount: 1,
            evolvedBuffs: [],
        }, { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish02: new Fish("fish02", "SR", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish03: new Fish("fish03", "SR", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish04: new Fish("fish04", "SR", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish05: new Fish("fish05", "R", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish06: new Fish("fish06", "R", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 2 }),
        fish07: new Fish("fish07", "R", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish08: new Fish("fish08", "R", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish09: new Fish("fish09", "R", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish10: new Fish("fish10", "R", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish11: new Fish("fish11", "R", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish12: new Fish("fish12", "C", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish13: new Fish("fish13", "C", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 2 }),
        fish14: new Fish("fish14", "C", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 2 }),
        fish15: new Fish("fish15", "C", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 2 }),
        fish16: new Fish("fish16", "C", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 2 }),
        fish17: new Fish("fish17", "C", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish18: new Fish("fish18", "C", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish19: new Fish("fish19", "C", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish20: new Fish("fish20", "C", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish21: new Fish("fish21", "C", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish22: new Fish("fish22", "C", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish23: new Fish("fish23", "C", "land", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 2 }),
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
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
    };
}
