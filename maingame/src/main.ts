import { SceneChanger } from "./SceneChanger/SceneChanger.ts";
import { titleScene } from "./Scene/title/title.ts";
import { aquariumScene } from "./Scene/aquarium/aquarium.ts";
import { menuScene } from "./Scene/menu/menu.ts";
import { packScene } from "./Scene/pack/pack.ts";
import { rhythmGameScene } from "./Scene/rhythmGame/rhythmGame.ts";
import { rhythmResultScene } from "./Scene/rhythmResult/rhythmResult.ts";
import { rhythmSelectScene } from "./Scene/rhythmSelect/rhythmSelect.ts";
import { aquarium, MAX_WATER_QUALITY } from "./Aquarium/Aquarium.ts";
import { cards, DEBUG_SICK_FISH_ID } from "./cards/cards.ts";
import { getCards } from "./cards/getCard.ts";
import {
    addFishToAquarium,
    aquariumFishEvents,
    grantFish,
    initSaveData,
    saveRewards,
    tickAquariumVitals,
} from "./SaveDataManager/saveDataManager.ts";

const aquariumVitalsCheckIntervalMs = 1_000;
initSaveData();
window.setInterval(tickAquariumVitals, aquariumVitalsCheckIntervalMs);
const app = document.getElementById("app")!;
export const changer = new SceneChanger(app);
changer.registar("titleScene",titleScene);
changer.registar("aquariumScene",aquariumScene);
changer.registar("menuScene",menuScene);
changer.registar("packScene",packScene);
changer.registar("rhythmGameScene",rhythmGameScene);
changer.registar("rhythmResultScene",rhythmResultScene);
changer.registar("rhythmSelectScene",rhythmSelectScene);
changer.changeScene("titleScene");

//以下はdebug時のみ使用
if (import.meta.env.DEV) {
    function setWaterQuality(quality: number): number {
        if (!Number.isFinite(quality) || quality < 0 || quality > MAX_WATER_QUALITY) {
            throw new RangeError(`水質は 0〜${MAX_WATER_QUALITY} の数値で指定してください。`);
        }
        tickAquariumVitals();
        aquarium.restoreWaterQuality(quality);
        saveRewards();
        aquariumFishEvents.dispatchEvent(new Event("care-updated"));
        return aquarium.waterQuality;
    }

    function addSickTestFish() {
        const id = DEBUG_SICK_FISH_ID;
        const fish = getCards(id.packId, id.fishId);
        if (!fish) return "not-found";

        tickAquariumVitals();
        if (aquarium.isFull && !aquarium.has(id)) return "full";
        if (!fish.isOwned) grantFish(id);
        const result = addFishToAquarium(id);
        if (result === "added" || result === "already-added") {
            fish.isSick = true;
            saveRewards();
            changer.changeScene("aquariumScene");
        }
        return result;
    }

    Object.assign(globalThis, { cards, setWaterQuality, addSickTestFish });
}