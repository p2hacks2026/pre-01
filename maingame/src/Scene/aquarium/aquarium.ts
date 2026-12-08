import type { Scene } from "../../SceneChanger/Scene.ts";
import { aquarium } from "../../Aquarium/Aquarium.ts";
import { cards } from "../../cards/cards.ts";
import { renderFishCardHtml } from "../../cards/cardAssets.ts";
import type { Fish } from "../../fishData/class/fish.ts";
import { SuperFish } from "../../fishData/class/superFish.ts";
import type { FishId } from "../../fishData/interface/fishId.ts";
import { BUFF_LABELS, HABITAT_LABELS } from "../../fishData/fishLabels.ts";
import { getCoins } from "../../coin/coin.ts";
import {
    addFishToAquarium,
    aquariumFishEvents,
    evolveFish,
    getFishLevelUpCost,
    levelUpFish,
    removeFishFromAquarium,
} from "../../SaveDataManager/saveDataManager.ts";
import { AquariumRenderer } from "./aquariumRenderer.ts";
import html from "./index.html?raw";
import "./style.css";

interface FishCard {
    id: FishId;
    fish: Fish;
    row: HTMLElement;
    button: HTMLButtonElement;
    placement: HTMLElement;
    preview: HTMLElement;
}

const addMessages = {
    added: "水槽に入れました",
    "not-found": "魚が見つかりません",
    "not-owned": "この魚はまだ所持していません",
    "already-added": "この魚はすでに飼育中です",
    full: "水槽は満員です",
};

const toolDescriptions = {
    feed: "飼育中の魚に餌を与えます。",
    filter: "水槽の水質を改善します。",
    medicine: "飼育中の魚の病気を治療します。",
};

const levelUpMessages = {
    "not-owned": "この魚は所持していません",
    "insufficient-coins": "コインが足りません",
    "level-limit": "これ以上レベルアップできません",
};

let dispose: (() => void) | undefined;

export const aquariumScene: Scene = {
    enter(container, changeScene): void {
        dispose?.();
        container.innerHTML = html;
        const back = container.querySelector<HTMLButtonElement>("[data-aquarium-back]")!;
        const menu = container.querySelector<HTMLElement>("[data-aquarium-menu]")!;
        const fishPanel = container.querySelector<HTMLElement>("[data-aquarium-fish-panel]")!;
        const toolPanel = container.querySelector<HTMLElement>("[data-aquarium-tool-panel]")!;
        const count = container.querySelector<HTMLElement>("[data-aquarium-count]")!;
        const emptyTank = container.querySelector<HTMLElement>("[data-aquarium-empty-tank]")!;
        const emptyInventory = container.querySelector<HTMLElement>("[data-aquarium-empty-inventory]")!;
        const inventory = container.querySelector<HTMLElement>("[data-aquarium-inventory]")!;
        const template = container.querySelector<HTMLTemplateElement>("[data-aquarium-card]")!;
        const action = container.querySelector<HTMLButtonElement>("[data-aquarium-action]")!;
        const details = container.querySelector<HTMLButtonElement>("[data-aquarium-details]")!;
        const config = container.querySelector<HTMLDialogElement>("[data-aquarium-config]")!;
        const configInfo = config.querySelector<HTMLElement>("[data-config-info]")!;
        const levelUp = config.querySelector<HTMLButtonElement>("[data-config-level-up]")!;
        const levelUpCost = config.querySelector<HTMLElement>("[data-config-level-up-cost]")!;
        const levelUpStatus = config.querySelector<HTMLElement>("[data-config-level-up-status]")!;
        const evolve = config.querySelector<HTMLButtonElement>("[data-config-evolve]")!;
        const evolutionComplete = config.querySelector<HTMLElement>("[data-config-evolution-complete]")!;
        const configCard = config.querySelector<HTMLElement>("[data-config-card]")!;
        const configPosition = config.querySelector<HTMLElement>("[data-config-position]")!;
        const previousFish = config.querySelector<HTMLButtonElement>("[data-config-previous]")!;
        const nextFish = config.querySelector<HTMLButtonElement>("[data-config-next]")!;
        const status = container.querySelector<HTMLElement>("[data-aquarium-status]")!;
        const canvas = container.querySelector<HTMLCanvasElement>("[data-aquarium-canvas]")!;

        const events = new AbortController();
        const { signal } = events;
        const context = canvas.getContext("2d");
        const renderer = context ? new AquariumRenderer(context) : undefined;
        dispose = () => {
            events.abort();
            config.close();
            renderer?.stop();
        };

        const fishCards: FishCard[] = [];
        let selected: FishCard | undefined;
        let configIndex = -1;
        let menuTrigger: HTMLButtonElement | undefined;

        function showPanel(panel: HTMLElement): void {
            menu.hidden = panel !== menu;
            fishPanel.hidden = panel !== fishPanel;
            toolPanel.hidden = panel !== toolPanel;
            if (panel === menu) menuTrigger?.focus();
            else panel.querySelector("h2")?.focus();
        }

        function openConfig(fish: Fish, index = fishCards.findIndex((card) => card.fish === fish)): void {
            const switchedFish = !config.open || configIndex !== index;
            configIndex = index;
            const canBrowse = index >= 0 && fishCards.length > 1;
            previousFish.hidden = !canBrowse;
            nextFish.hidden = !canBrowse;
            configPosition.hidden = !canBrowse;
            configPosition.textContent = canBrowse ? `${index + 1} / ${fishCards.length}` : "";

            const rarity = fish.currentRarity;
            const level = `Lv.${fish.level}`;
            config.dataset.rarity = rarity;
            config.querySelector("[data-config-name]")!.textContent = fish.name;
            config.querySelector("[data-config-level]")!.textContent = level;
            config.querySelector("[data-config-rarity]")!.textContent = rarity;
            config.querySelector("[data-config-habitat]")!.textContent = HABITAT_LABELS[fish.habitat];
            configCard.innerHTML = renderFishCardHtml(fish);
            const card = fishCards[index];
            const coins = getCoins();
            const cost = card ? getFishLevelUpCost(card.id) : undefined;
            config.querySelector("[data-config-coins]")!.textContent = coins.toLocaleString("ja-JP");
            levelUpCost.textContent = cost === undefined
                ? levelUpMessages["level-limit"]
                : `必要コイン ${cost.toLocaleString("ja-JP")}`;
            levelUp.disabled = cost === undefined || coins < cost;
            levelUpStatus.textContent = cost !== undefined && coins < cost ? levelUpMessages["insufficient-coins"] : "";
            const isPlaced = card ? aquarium.has(card.id) : aquarium.getFish().includes(fish);
            const placement = config.querySelector<HTMLElement>("[data-config-placement]")!;
            placement.textContent = isPlaced ? "飼育中" : "飼育していません";
            placement.classList.toggle("aquarium__config-positive", isPlaced);
            const evolutionRow = config.querySelector<HTMLElement>("[data-config-evolution-row]")!;
            evolutionRow.hidden = !(fish instanceof SuperFish);
            if (fish instanceof SuperFish) {
                const { requiredLevel, requiredPlayCount } = fish.evolution;
                const isEvolved = fish.isEvolved;
                const canEvolve = fish.canEvolve;
                evolutionRow.dataset.evolution = isEvolved ? "complete" : canEvolve ? "ready" : "pending";
                const levelCondition = config.querySelector<HTMLElement>("[data-config-evolution-level]")!;
                const playCondition = config.querySelector<HTMLElement>("[data-config-evolution-plays]")!;
                evolutionComplete.hidden = !isEvolved;
                evolve.hidden = isEvolved;
                evolve.disabled = !card || !canEvolve;
                levelCondition.hidden = isEvolved;
                playCondition.hidden = isEvolved;
                levelCondition.textContent = `レベル ${fish.level} / ${requiredLevel}`;
                playCondition.textContent = `飼育中の音ゲー ${fish.playCount} / ${requiredPlayCount} 回`;
                levelCondition.classList.toggle("aquarium__config-negative", fish.level < requiredLevel);
                playCondition.classList.toggle("aquarium__config-negative", fish.playCount < requiredPlayCount);
            }

            const items = fish.currentBuff.map(({ type, baseValue, levelBonus }) => {
                const item = document.createElement("li");
                const label = document.createElement("span");
                const values = document.createElement("strong");
                const base = document.createElement("span");
                label.textContent = BUFF_LABELS[type];
                base.textContent = `基礎値 ${baseValue}`;
                base.classList.toggle("aquarium__config-negative", baseValue < 0);
                values.append(base, ` ／ レベル補正 ${levelBonus}`);
                item.append(label, values);
                return item;
            });
            config.querySelector("[data-config-buffs]")!.replaceChildren(...items);
            config.querySelector<HTMLElement>("[data-config-no-buffs]")!.hidden = items.length > 0;
            if (!config.open) config.showModal();
            if (switchedFish) configInfo.scrollTop = 0;
        }

        function browseFish(offset: -1 | 1): void {
            const count = fishCards.length;
            if (configIndex < 0 || count < 2) return;

            const index = (configIndex + offset + count) % count;
            openConfig(fishCards[index].fish, index);
        }

        function updateControls(): void {
            for (const card of fishCards) {
                card.button.setAttribute("aria-pressed", String(selected === card));
                card.placement.hidden = !aquarium.has(card.id);
            }
            const isPlaced = selected !== undefined && aquarium.has(selected.id);
            action.textContent = isPlaced ? "水槽から取り出す" : "水槽に入れる";
            action.disabled = !selected || (!isPlaced && aquarium.isFull);
            details.disabled = !selected;
        }

        function updateTank(animateEntry = false): void {
            count.textContent = `${aquarium.count} / ${aquarium.capacity}`;
            emptyTank.hidden = aquarium.count > 0;
            renderer?.setFish(aquarium.getFish(), animateEntry);
        }

        function updateFishCard({ button, fish, preview }: FishCard): void {
            button.querySelector("[data-fish-name]")!.textContent = fish.name;
            button.querySelector("[data-fish-rarity]")!.textContent = fish.currentRarity;
            button.querySelector("[data-fish-level]")!.textContent = `Lv.${fish.level}`;
            preview.innerHTML = renderFishCardHtml(fish);
        }

        for (const [packId, pack] of Object.entries(cards)) {
            for (const [fishId, fish] of Object.entries(pack ?? {})) {
                if (!fish?.isOwned) continue;

                const row = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
                const button = row.querySelector("button")!;
                const placement = button.querySelector<HTMLElement>("[data-fish-placement]")!;
                const preview = row.querySelector<HTMLElement>("[data-fish-preview]")!;
                const card: FishCard = { id: { packId, fishId }, fish, row, button, placement, preview };
                updateFishCard(card);

                button.addEventListener("click", () => {
                    selected = card;
                    status.textContent = aquarium.isFull && !aquarium.has(card.id) ? addMessages.full : "";
                    updateControls();
                }, { signal });
                fishCards.push(card);
                inventory.append(row);
            }
        }

        emptyInventory.hidden = fishCards.length > 0;
        aquariumFishEvents.addEventListener("fish-died", () => {
            const openCard = fishCards[configIndex];
            for (let index = fishCards.length - 1; index >= 0; index--) {
                const card = fishCards[index];
                if (card.fish.isOwned) continue;
                if (selected === card) selected = undefined;
                card.row.remove();
                fishCards.splice(index, 1);
            }
            if (config.open) {
                if (openCard?.fish.isOwned) openConfig(openCard.fish);
                else config.close();
            }
            emptyInventory.hidden = fishCards.length > 0;
            updateControls();
            updateTank();
        }, { signal });
        back.addEventListener("click", () => changeScene("menuScene"), { signal });
        const inventoryMenu = menu.querySelector<HTMLButtonElement>("[data-aquarium-inventory-menu]")!;
        inventoryMenu.addEventListener("click", () => {
            menuTrigger = inventoryMenu;
            showPanel(fishPanel);
        }, { signal });
        for (const [tool, description] of Object.entries(toolDescriptions)) {
            const button = menu.querySelector<HTMLButtonElement>(`[data-aquarium-tool="${tool}"]`)!;
            button.addEventListener("click", () => {
                menuTrigger = button;
                toolPanel.querySelector("[data-aquarium-tool-title]")!.textContent = button.textContent?.trim() ?? "";
                toolPanel.querySelector("[data-aquarium-tool-description]")!.textContent = description;
                const coins = getCoins();
                toolPanel.querySelector("[data-aquarium-tool-coins]")!.textContent = coins.toLocaleString("ja-JP");
                showPanel(toolPanel);
            }, { signal });
        }
        for (const panelBack of container.querySelectorAll("[data-aquarium-panel-back]")) {
            panelBack.addEventListener("click", () => showPanel(menu), { signal });
        }
        canvas.addEventListener("click", (event) => {
            const bounds = canvas.getBoundingClientRect();
            const fish = renderer?.getFishAt(event.clientX - bounds.left, event.clientY - bounds.top);
            if (fish) openConfig(fish);
        }, { signal });
        details.addEventListener("click", () => {
            if (selected) openConfig(selected.fish);
        }, { signal });
        previousFish.addEventListener("click", () => browseFish(-1), { signal });
        nextFish.addEventListener("click", () => browseFish(1), { signal });
        evolve.addEventListener("click", () => {
            const card = fishCards[configIndex];
            if (!card) return;

            const evolved = evolveFish(card.id);
            openConfig(card.fish, configIndex);
            if (evolved) {
                updateFishCard(card);
                evolutionComplete.focus();
            }
        }, { signal });
        levelUp.addEventListener("click", () => {
            const card = fishCards[configIndex];
            if (!card) return;

            const result = levelUpFish(card.id);
            openConfig(card.fish, configIndex);
            if (result === "leveled-up") {
                updateFishCard(card);
                const shortage = levelUpStatus.textContent;
                levelUpStatus.textContent = `Lv.${card.fish.level}に上がりました${shortage ? `。${shortage}` : ""}`;
            } else {
                levelUpStatus.textContent = levelUpMessages[result];
            }
        }, { signal });
        action.addEventListener("click", () => {
            if (!selected) return;

            const { id } = selected;
            let animateEntry = false;
            if (aquarium.has(id)) {
                removeFishFromAquarium(id);
                status.textContent = "水槽から取り出しました";
            } else {
                const result = addFishToAquarium(id);
                status.textContent = addMessages[result];
                animateEntry = result === "added";
            }
            updateControls();
            updateTank(animateEntry);
        }, { signal });

        updateControls();
        updateTank();
    },

    exit(): void {
        dispose?.();
        dispose = undefined;
    },
};
