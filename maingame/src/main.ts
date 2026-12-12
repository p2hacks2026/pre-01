import { SceneChanger } from "./SceneChanger/SceneChanger.ts";
import { titleScene } from "./Scene/title/title.ts";
import { aquariumScene } from "./Scene/aquarium/aquarium.ts";
import { getFishSprite } from "./Scene/aquarium/fishSprites.ts";
import { menuScene } from "./Scene/menu/menu.ts";
import { packScene } from "./Scene/pack/pack.ts";
import { rhythmGameScene } from "./Scene/rhythmGame/rhythmGame.ts";
import { rhythmResultScene } from "./Scene/rhythmResult/rhythmResult.ts";
import { rhythmSelectScene } from "./Scene/rhythmSelect/rhythmSelect.ts";
import { cards, DEBUG_SICK_FISH_ID } from "./cards/cards.ts";
import { getCards } from "./cards/getCard.ts";
import { getPackCoverUrl, PACK_DEFS } from "./cards/packCatalog.ts";
import {
    addFishToAquarium,
    aquariumView,
    grantFish,
    initSaveData,
    saveRewards,
    setAquariumWaterQuality,
    tickAquariumVitals,
} from "./SaveDataManager/saveDataManager.ts";
import { getSelectedAquarium } from "./ui/aquariumSelection.ts";
import { initGameDisplay } from "./ui/gameDisplay.ts";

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
const rotationPrompt = document.querySelector<HTMLDialogElement>("#rotation-prompt")!;
initGameDisplay(rotationPrompt);

window.requestAnimationFrame(() => {
    const imageUrls = new Set([
        ...aquariumView.getAllStockedFish().map((fish) => getFishSprite(fish)?.src),
        ...PACK_DEFS.map(({ packId }) => getPackCoverUrl(packId)),
    ]);
    for (const url of imageUrls) {
        if (!url) continue;
        const image = new Image();
        image.fetchPriority = "low";
        image.src = url;
    }
});

//以下はdebug時のみ使用
if (import.meta.env.DEV) {
    function setWaterQuality(quality: number): number {
        return setAquariumWaterQuality(quality, getSelectedAquarium().id)!;
    }

    function addSickTestFish() {
        const id = DEBUG_SICK_FISH_ID;
        const fish = getCards(id.packId, id.fishId);
        if (!fish) return "not-found";

        tickAquariumVitals();
        if (aquariumView.getAquariumInfo(fish.habitat)?.isFull && !aquariumView.getFishAquarium(id)) return "full";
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
