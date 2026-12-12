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
        fish01: new SuperFish("リュウグウノツカイ", "deepSea", [
            { type: "habitatHp", baseValue: -0.15, levelBonus: -0.01 },
            { type: "habitatRegeneration", baseValue: -0.005, levelBonus: -0.0005 },
        ], {
            requiredLevel: 10,
            requiredPlayCount: 10,
            evolvedBuffs: [
                { type: "habitatHp", baseValue: 0.6, levelBonus: 0.05 },
                { type: "habitatRegeneration", baseValue: 0.021, levelBonus: 0.002 },
            ],
        }, { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2.5 }),
        fish02: new Fish("メガマウス", "SR", "deepSea", [
            { type: "coinAmount", baseValue: 0.35, levelBonus: 0.03 },
            { type: "habitatHp", baseValue: 0.35, levelBonus: 0.03 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 3 }),
        fish03: new Fish("ダイオウイカ", "SR", "deepSea", [
            { type: "packChance", baseValue: 0.07, levelBonus: 0.006 },
            { type: "missCancel", baseValue: 0.12, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 5 }),
        fish04: new Fish("シーラカンス", "SR", "deepSea", [
            { type: "habitatDefense", baseValue: 0.18, levelBonus: 0.015 },
            { type: "habitatRegeneration", baseValue: 0.012, levelBonus: 0.001 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.5 }),
        fish05: new Fish("アカクラゲ", "R", "sea", [
            { type: "habitatRegeneration", baseValue: 0.006, levelBonus: 0.0005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 1 }),
        fish06: new Fish("チョウチンアンコウ", "R", "deepSea", [
            { type: "rarePackChance", baseValue: 0.03, levelBonus: 0.003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish07: new Fish("ダイオウグソクムシ", "R", "deepSea", [
            { type: "habitatDefense", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 1 }),
        fish08: new Fish("ミズウオ", "R", "deepSea", [
            { type: "packChance", baseValue: 0.04, levelBonus: 0.004 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.3 }),
        fish09: new Fish("コウモリダコ", "R", "deepSea", [
            { type: "missCancel", baseValue: 0.06, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 0.4 }),
        fish10: new Fish("ミツクリザメ", "R", "deepSea", [
            { type: "coinAmount", baseValue: 0.2, levelBonus: 0.02 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2.5 }),
        fish11: new Fish("ラブカ", "R", "deepSea", [
            { type: "habitatHp", baseValue: 0.2, levelBonus: 0.02 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.5 }),
        fish12: new Fish("クリオネ", "C", "sea", [
            { type: "habitatRegeneration", baseValue: 0.003, levelBonus: 0.0003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 0.2 }),
        fish13: new Fish("ウミウシ", "C", "sea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.2 }),
        fish14: new Fish("メンダコ", "C", "deepSea", [
            { type: "habitatRegeneration", baseValue: 0.003, levelBonus: 0.0003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 0.4 }),
        fish15: new Fish("ホタルイカ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 0.2 }),
        fish16: new Fish("オウムガイ", "C", "deepSea", [
            { type: "habitatDefense", baseValue: 0.05, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish17: new Fish("デメニキス", "C", "deepSea", [
            { type: "coinAmount", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish18: new Fish("フウセンウナギ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish19: new Fish("ホウライエソ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.5 }),
        fish20: new Fish("アカグツ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.4 }),
        fish21: new Fish("ギンザメ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish22: new Fish("ユメナマコ", "C", "deepSea", [
            { type: "missCancel", baseValue: 0.03, levelBonus: 0.003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 0.4 }),
        fish23: new Fish("シャコ", "C", "deepSea", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.2 }),
    },
    pack02:{
        fish01: new SuperFish("ピラルクー", "river", [
            { type: "coinAmount", baseValue: -0.35, levelBonus: -0.03 },
            { type: "packChance", baseValue: -0.35, levelBonus: -0.03 }
        ], {
            requiredLevel: 10,
            requiredPlayCount: 10,
            evolvedBuffs: [
                { type: "coinAmount", baseValue: 0.5, levelBonus: 0.03 },
                { type: "packChance", baseValue: 0.5, levelBonus: 0.03 }
            ],
        }, { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 3 }),
        fish02: new Fish("アロワナ", "SR", "river", [
            { type: "coinAmount", baseValue: 0.1, levelBonus: 0.01 },
            { type: "packChance", baseValue: 0.05, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish03: new Fish("アリゲーターガー", "SR", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish04: new Fish("ポリプテルスエンドリケリー", "SR", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 1.5 }),
        fish05: new Fish("ナマズ", "R", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish06: new Fish("オスカー", "R", "river", [
            { type: "rarePackChance", baseValue: 0.05, levelBonus: 0.002 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish07: new Fish("ブラックバス", "R", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish08: new Fish("ピラニア", "R", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.8 }),
        fish09: new Fish("プレコ", "R", "river", [], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 2 }),
        fish10: new Fish("エレファントノーズフィッシュ", "R", "river", [
            { type: "habitatRegeneration", baseValue: 0.006, levelBonus: 0.0001 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.6 }),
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
        fish01: new SuperFish("ウミガメ", "sea", [
            { type: "habitatDefense", baseValue: -1, levelBonus: -0.01 },
            { type: "habitatHp", baseValue: -0.5, levelBonus: -0.01 },
        ], {
            requiredLevel: 10,
            requiredPlayCount: 10,
            evolvedBuffs: [
                { type: "habitatHp", baseValue: 1, levelBonus: 0.05 },
                { type: "habitatDefense", baseValue: 1, levelBonus: 0.01 }
            ],
        }, { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.8 }),
        fish02: new Fish("リーフィーシードラゴン", "SR", "sea", [
            { type: "packChance", baseValue: 0.07, levelBonus: 0.006 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.7 }),
        fish03: new Fish("デンキウナギ", "SR", "river", [
            { type: "missCancel", baseValue: 0.12, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.8 }),
        fish04: new Fish("アカクラゲ", "SR", "sea", [
            { type: "habitatRegeneration", baseValue: 0.012, levelBonus: 0.001 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 1 }),
        fish05: new Fish("オオナマズ", "R", "river", [
            { type: "habitatHp", baseValue: 0.2, levelBonus: 0.02 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish06: new Fish("ニシキゴイ", "R", "river", [
            { type: "coinAmount", baseValue: 0.2, levelBonus: 0.02 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.3 }),
        fish07: new Fish("クジラ", "R", "sea", [
            { type: "habitatDefense", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 5 }),
        fish08: new Fish("ブラックゴースト", "R", "river", [
            { type: "missCancel", baseValue: 0.06, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.9 }),
        fish09: new Fish("マンボウ", "R", "sea", [
            { type: "habitatRegeneration", baseValue: 0.006, levelBonus: 0.0005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2.3 }),
        fish10: new Fish("ハマグリ", "R", "sea", [
            { type: "habitatDefense", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Stationary", spriteScale: 0.3 }),
        fish11: new Fish("シュモクザメ", "R", "sea", [
            { type: "packChance", baseValue: 0.04, levelBonus: 0.004 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2.8 }),
        fish12: new Fish("イワナ", "C", "river", [
            { type: "habitatRegeneration", baseValue: 0.003, levelBonus: 0.0003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish13: new Fish("スクミリンゴガイ", "C", "river", [
            { type: "habitatDefense", baseValue: 0.05, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.3 }),
        fish14: new Fish("モンハナシャコ", "C", "sea", [
            { type: "missCancel", baseValue: 0.03, levelBonus: 0.003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.4 }),
        fish15: new Fish("サケ", "C", "river", [
            { type: "coinAmount", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.5 }),
        fish16: new Fish("松前マグロ", "C", "sea", [
            { type: "rarePackChance", baseValue: 0.01, levelBonus: 0.001 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2.5 }),
        fish17: new Fish("ウーパールーパー", "C", "river", [
            { type: "habitatRegeneration", baseValue: 0.003, levelBonus: 0.0003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.7 }),
        fish18: new Fish("チンアナゴ", "C", "sea", [
            { type: "missCancel", baseValue: 0.03, levelBonus: 0.003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Stationary", spriteScale: 0.8 }),
        fish19: new Fish("ミノカサゴ", "C", "sea", [
            { type: "habitatDefense", baseValue: 0.05, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.8 }),
        fish20: new Fish("テッポウオ", "C", "river", [
            { type: "missCancel", baseValue: 0.03, levelBonus: 0.003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.6 }),
        fish21: new Fish("デメキン", "C", "river", [
            { type: "coinAmount", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish22: new Fish("タツノオトシゴ", "C", "sea", [
            { type: "packChance", baseValue: 0.02, levelBonus: 0.002 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 0.4 }),
        fish23: new Fish("タチウオ", "C", "deepSea", [
            { type: "coinAmount", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.5 }),
    },
    pack04:{
        fish01: new SuperFish("サカバンバスピス", "extra", [
            { type: "coinAmount", baseValue: -0.15, levelBonus: -0.01 },
            { type: "packChance", baseValue: -0.3, levelBonus: -0.003 },
            { type: "habitatDefense", baseValue: -0.2, levelBonus: -0.01 },
        ], {
            requiredLevel: 10,
            requiredPlayCount: 10,
            evolvedBuffs: [
                { type: "rarePackChance", baseValue: 0.2, levelBonus: 0.005 },
                { type: "habitatHp", baseValue: 0.5, levelBonus: 0.025 },
                { type: "habitatDefense", baseValue: 0.3, levelBonus: 0.01 },
            ],
        }, { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.6 }),
        fish02: new Fish("ジンベエザメ", "SR", "sea", [
            { type: "coinAmount", baseValue: 0.35, levelBonus: 0.03 },
            { type: "rarePackChance", baseValue: 0.06, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 5 }),
        fish03: new Fish("タラバガニ", "SR", "sea", [
            { type: "packChance", baseValue: 0.07, levelBonus: 0.006 },
            { type: "habitatRegeneration", baseValue: 0.012, levelBonus: 0.001 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 1.6 }),
        fish04: new Fish("鮎(アユ)", "SR", "river", [
            { type: "habitatHp", baseValue: 0.35, levelBonus: 0.03 },
            { type: "habitatDefense", baseValue: 0.18, levelBonus: 0.015 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.6 }),
        fish05: new Fish("ウニ", "R", "sea", [
            { type: "rarePackChance", baseValue: 0.015, levelBonus: 0.0015 },
            { type: "habitatDefense", baseValue: 0.05, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Stationary", spriteScale: 0.3 }),
        fish06: new Fish("真鯛", "R", "sea", [
            { type: "coinAmount", baseValue: 0.1, levelBonus: 0.01 },
            { type: "habitatRegeneration", baseValue: 0.003, levelBonus: 0.0003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.3 }),
        fish07: new Fish("トラフグ", "R", "sea", [
            { type: "packChance", baseValue: 0.02, levelBonus: 0.002 },
            { type: "habitatHp", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1 }),
        fish08: new Fish("伊勢海老", "R", "sea", [
            { type: "coinAmount", baseValue: 0.1, levelBonus: 0.01 },
            { type: "rarePackChance", baseValue: 0.015, levelBonus: 0.0015 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.9 }),
        fish09: new Fish("ブリ", "R", "sea", [
            { type: "habitatHp", baseValue: 0.1, levelBonus: 0.01 },
            { type: "habitatDefense", baseValue: 0.05, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.8 }),
        fish10: new Fish("秋刀魚", "R", "sea", [
            { type: "packChance", baseValue: 0.02, levelBonus: 0.002 },
            { type: "habitatRegeneration", baseValue: 0.003, levelBonus: 0.0003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.8 }),
        fish11: new Fish("アジ", "R", "sea", [
            { type: "coinAmount", baseValue: 0.1, levelBonus: 0.01 },
            { type: "habitatDefense", baseValue: 0.05, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.7 }),
        fish12: new Fish("鯉(コイ)", "C", "river", [
            { type: "habitatHp", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.3 }),
        fish13: new Fish("ワカサギ", "C", "river", [
            { type: "packChance", baseValue: 0.02, levelBonus: 0.002 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.4 }),
        fish14: new Fish("赤貝", "C", "sea", [
            { type: "coinAmount", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Stationary", spriteScale: 0.3 }),
        fish15: new Fish("アナゴ", "C", "sea", [
            { type: "habitatRegeneration", baseValue: 0.003, levelBonus: 0.0003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.3 }),
        fish16: new Fish("イワシ", "C", "sea", [
            { type: "habitatDefense", baseValue: 0.05, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.5 }),
        fish17: new Fish("ホタテ", "C", "sea", [
            { type: "rarePackChance", baseValue: 0.01, levelBonus: 0.001 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Stationary", spriteScale: 0.4 }),
        fish18: new Fish("石黒アワビ", "C", "sea", [
            { type: "coinAmount", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 0.4 }),
        fish19: new Fish("ヤマメ", "C", "sea", [
            { type: "habitatRegeneration", baseValue: 0.003, levelBonus: 0.0003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.9 }),
        fish20: new Fish("カツオ", "C", "sea", [
            { type: "packChance", baseValue: 0.02, levelBonus: 0.002 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.6 }),
        fish21: new Fish("ヒラメ", "C", "sea", [
            { type: "habitatHp", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 1.3 }),
        fish22: new Fish("ドクターフィッシュ", "C", "river", [
            { type: "habitatDefense", baseValue: 0.05, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.3 }),
        fish23: new Fish("トビウオ", "C", "sea", [
            { type: "rarePackChance", baseValue: 0.01, levelBonus: 0.001 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 0.7 }),
    },
    pack05:{
        fish01: new SuperFish("「魚」", "extra", [
            { type: "habitatHp", baseValue: -0.6, levelBonus: -0.02 },
        ], {
            requiredLevel: 10,
            requiredPlayCount: 10,
            evolvedBuffs: [
                { type: "habitatHp", baseValue: 0.6, levelBonus: 0.05 },
                { type: "habitatRegeneration", baseValue: 0.021, levelBonus: 0.002 },
            ],
        }, { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 1 }),
        fish02: new Fish("≦+", "SR", "extra", [
            { type: "habitatHp", baseValue: 0.35, levelBonus: 0.03 },
            { type: "coinAmount", baseValue: 0.35, levelBonus: 0.03 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish03: new Fish("infinity", "SR", "extra", [
            { type: "habitatRegeneration", baseValue: 0.012, levelBonus: 0.001 },
            { type: "packChance", baseValue: 0.07, levelBonus: 0.006 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish04: new Fish("Null Pointer", "SR", "extra", [
            { type: "missCancel", baseValue: 0.12, levelBonus: 0.01 },
            { type: "habitatDefense", baseValue: 0.18, levelBonus: 0.015 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish05: new Fish("±", "R", "extra", [
            { type: "coinAmount", baseValue: 0.1, levelBonus: 0.01 },
            { type: "habitatDefense", baseValue: 0.05, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish06: new Fish("(?)", "R", "extra", [
            { type: "rarePackChance", baseValue: 0.03, levelBonus: 0.003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 2 }),
        fish07: new Fish("fractal", "R", "extra", [
            { type: "packChance", baseValue: 0.04, levelBonus: 0.004 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish08: new Fish("recycle", "R", "extra", [
            { type: "habitatRegeneration", baseValue: 0.006, levelBonus: 0.0005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish09: new Fish("トランプフィッシュ", "R", "extra", [
            { type: "packChance", baseValue: 0.02, levelBonus: 0.002 },
            { type: "rarePackChance", baseValue: 0.01, levelBonus: 0.001 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish10: new Fish("not equal", "R", "extra", [
            { type: "missCancel", baseValue: 0.06, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish11: new Fish("ほえいる", "R", "extra", [
            { type: "habitatDefense", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish12: new Fish("-≦", "C", "extra", [
            { type: "habitatDefense", baseValue: 0.05, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish13: new Fish("イカ", "C", "extra", [
            { type: "packChance", baseValue: 0.02, levelBonus: 0.002 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 2 }),
        fish14: new Fish("タコ", "C", "extra", [
            { type: "missCancel", baseValue: 0.03, levelBonus: 0.003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 2 }),
        fish15: new Fish("焼きイカ", "C", "extra", [
            { type: "coinAmount", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Squid", spriteScale: 2 }),
        fish16: new Fish("OE ligature", "C", "extra", [
            { type: "habitatHp", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Jellyfish", spriteScale: 2 }),
        fish17: new Fish("【・  】", "C", "extra", [
            { type: "missCancel", baseValue: 0.03, levelBonus: 0.003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish18: new Fish("ひしひし", "C", "extra", [
            { type: "habitatRegeneration", baseValue: 0.003, levelBonus: 0.0003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish19: new Fish("かどかど", "C", "extra", [
            { type: "habitatDefense", baseValue: 0.05, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish20: new Fish("link fish", "C", "extra", [
            { type: "packChance", baseValue: 0.02, levelBonus: 0.002 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish21: new Fish("equal", "C", "extra", [
            { type: "habitatHp", baseValue: 0.1, levelBonus: 0.01 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish22: new Fish("pointer", "C", "extra", [
            { type: "missCancel", baseValue: 0.03, levelBonus: 0.003 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "Fish", spriteScale: 2 }),
        fish23: new Fish("ウニ", "C", "extra", [
            { type: "habitatDefense", baseValue: 0.05, levelBonus: 0.005 },
        ], { maxHp: 100, maxHunger: 10080 }, { movementType: "GiantIsopod", spriteScale: 2 }),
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
