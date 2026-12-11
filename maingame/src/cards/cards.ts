import { Fish } from "../fishData/class/fish.ts";
import { SuperFish } from "../fishData/class/superFish.ts";

export const packNames: Readonly<Record<string, string | undefined>> = {
    pack01: "通常海パック",
    pack02: "清流・川パック",
    pack03: "深海パック",
    pack04: "サンゴ礁パック",
    pack05: "海洋防衛パック",
};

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
        fish01: new SuperFish("リュウグウノツカイ", "deepSea", [], {
            requiredLevel: 1,
            requiredPlayCount: 1,
            evolvedBuffs: [],
        }, { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2.5 }),
        fish02: new Fish("メガマウス", "SR", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 3 }),
        fish03: new Fish("ダイオウイカ", "SR", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 5 }),
        fish04: new Fish("シーラカンス", "SR", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.5 }),
        fish05: new Fish("アカクラゲ", "R", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 1 }),
        fish06: new Fish("チョウチンアンコウ", "R", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish07: new Fish("ダイオウグソクムシ", "R", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 1 }),
        fish08: new Fish("ミズウオ", "R", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.3 }),
        fish09: new Fish("コウモリダコ", "R", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 0.4 }),
        fish10: new Fish("ミツクリザメ", "R", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2.5 }),
        fish11: new Fish("ラブカ", "R", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.5 }),
        fish12: new Fish("クリオネ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 0.2 }),
        fish13: new Fish("ウミウシ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.2 }),
        fish14: new Fish("メンダコ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 0.4 }),
        fish15: new Fish("ホタルイカ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 0.2 }),
        fish16: new Fish("オウムガイ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish17: new Fish("デメニキス", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish18: new Fish("フウセンウナギ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish19: new Fish("ホウライエソ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.5 }),
        fish20: new Fish("アカグツ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.4 }),
        fish21: new Fish("ギンザメ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish22: new Fish("ユメナマコ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 0.4 }),
        fish23: new Fish("シャコ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.2 }),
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
        fish01: new SuperFish("ウミガメ", "sea", [], {
            requiredLevel: 1,
            requiredPlayCount: 1,
            evolvedBuffs: [],
        }, { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.8 }),
        fish02: new Fish("リーフィーシードラゴン", "SR", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.7 }),
        fish03: new Fish("デンキウナギ", "SR", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.8 }),
        fish04: new Fish("アカクラゲ", "SR", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 1 }),
        fish05: new Fish("オオナマズ", "R", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish06: new Fish("ニシキゴイ", "R", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.3 }),
        fish07: new Fish("クジラ", "R", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 5 }),
        fish08: new Fish("ブラックゴースト", "R", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.9 }),
        fish09: new Fish("マンボウ", "R", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2.3 }),
        fish10: new Fish("ハマグリ", "R", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.3 }),
        fish11: new Fish("シュモクザメ", "R", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2.8 }),
        fish12: new Fish("イワナ", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish13: new Fish("スクミリンゴガイ", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.3 }),
        fish14: new Fish("モンハナシャコ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.4 }),
        fish15: new Fish("サケ", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.5 }),
        fish16: new Fish("松前マグロ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2.5 }),
        fish17: new Fish("ウーパールーパー", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.7 }),
        fish18: new Fish("チンアナゴ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.8 }),
        fish19: new Fish("ミノカサゴ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.8 }),
        fish20: new Fish("テッポウオ", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.6 }),
        fish21: new Fish("デメキン", "C", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish22: new Fish("タツノオトシゴ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 0.4 }),
        fish23: new Fish("タチウオ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.5 }),
    },
    pack04:{
    },
    pack05:{
        fish01: new SuperFish("「魚」", "extra", [], {
            requiredLevel: 1,
            requiredPlayCount: 1,
            evolvedBuffs: [],
        }, { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 1 }),
        fish02: new Fish("≦+", "SR", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish03: new Fish("infinity", "SR", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish04: new Fish("Null Pointer", "SR", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish05: new Fish("±", "R", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish06: new Fish("(?)", "R", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 2 }),
        fish07: new Fish("fractal", "R", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish08: new Fish("recycle", "R", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish09: new Fish("トランプフィッシュ", "R", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish10: new Fish("not equal", "R", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish11: new Fish("ほえいる", "R", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish12: new Fish("-≦", "C", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish13: new Fish("イカ", "C", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 2 }),
        fish14: new Fish("タコ", "C", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 2 }),
        fish15: new Fish("焼きイカ", "C", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 2 }),
        fish16: new Fish("OE ligature", "C", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 2 }),
        fish17: new Fish("【・  】", "C", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish18: new Fish("ひしひし", "C", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish19: new Fish("かどかど", "C", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish20: new Fish("link fish", "C", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish21: new Fish("equal", "C", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish22: new Fish("pointer", "C", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish23: new Fish("ウニ", "C", "extra", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 2 }),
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
