import type { BuffType } from "./type/buffType.ts";
import type { HabitatType } from "./type/habitType.ts";

export const HABITAT_LABELS: Record<HabitatType, string> = {
    river: "川",
    sea: "通常海",
    deepSea: "深海",
    extra: "特殊",
};

export const BUFF_LABELS: Record<BuffType, string> = {
    coinAmount: "コイン獲得量",
    coinChance: "コイン獲得確率",
    packChance: "パック獲得確率",
    rarePackChance: "レアパック獲得確率",
    habitatHp: "飼育場所のHP",
    habitatDefense: "飼育場所の防御力",
    habitatRegeneration: "飼育場所の回復",
    missCancel: "ミス無効化",
};
