import type { Scene } from "../../SceneChanger/Scene.ts";
import { aquarium } from "../../Aquarium/Aquarium.ts";
import { cards } from "../../cards/cards.ts";
import type { Fish } from "../../fishData/class/fish.ts";
import { SuperFish } from "../../fishData/class/superFish.ts";
import type { FishId } from "../../fishData/interface/fishId.ts";
import type { BuffType } from "../../fishData/type/buffType.ts";
import type { HabitatType } from "../../fishData/type/habitType.ts";
import { loadStoredRewards } from "../rhythmSelect/songs.ts";
import { AquariumRenderer, drawFish } from "./aquariumRenderer.ts";
import html from "./index.html?raw";
import "./style.css";

interface FishCard {
    id: FishId;
    fish: Fish;
    button: HTMLButtonElement;
    placement: HTMLElement;
}

const addMessages = {
    added: "水槽に入れました",
    "not-found": "魚が見つかりません",
    "not-owned": "この魚はまだ所持していません",
    "already-added": "この魚はすでに飼育中です",
    full: "水槽は満員です",
};

const habitats: Record<HabitatType, string> = {
    river: "川",
    sea: "通常海",
    deepSea: "深海",
    land: "陸上",
};

const buffNames: Record<BuffType, string> = {
    coinAmount: "コイン獲得量",
    coinChance: "コイン獲得確率",
    packChance: "パック獲得確率",
    rarePackChance: "レアパック獲得確率",
    habitatHp: "飼育場所のHP",
    habitatDefense: "飼育場所の防御力",
    habitatRegeneration: "飼育場所の回復",
    missCancel: "ミス無効化",
};

const toolDescriptions = {
    feed: "飼育中の魚に餌を与えます。",
    filter: "水槽の水質を改善します。",
    medicine: "飼育中の魚の病気を治療します。",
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
        const configArt = config.querySelector<HTMLCanvasElement>("[data-config-art]")!;
        const configArtContext = configArt.getContext("2d");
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
            config.querySelector("[data-config-card-level]")!.textContent = level;
            config.querySelector("[data-config-rarity]")!.textContent = rarity;
            config.querySelector("[data-config-card-rarity]")!.textContent = rarity;
            config.querySelector("[data-config-habitat]")!.textContent = habitats[fish.habitat];
            const card = fishCards[index];
            const isPlaced = card ? aquarium.has(card.id) : aquarium.getFish().includes(fish);
            const placement = config.querySelector<HTMLElement>("[data-config-placement]")!;
            placement.textContent = isPlaced ? "飼育中" : "飼育していません";
            placement.classList.toggle("aquarium__config-positive", isPlaced);
            if (configArtContext) {
                configArtContext.clearRect(0, 0, configArt.width, configArt.height);
                drawFish(configArtContext, rarity, configArt.width / 2, configArt.height / 2, 3.1);
            }

            const evolutionRow = config.querySelector<HTMLElement>("[data-config-evolution-row]")!;
            evolutionRow.hidden = !(fish instanceof SuperFish);
            if (fish instanceof SuperFish) {
                const { requiredLevel, requiredPlayCount } = fish.evolution;
                const isEvolved = fish.isEvolved;
                evolutionRow.dataset.evolution = isEvolved ? "complete" : "pending";
                const complete = config.querySelector<HTMLElement>("[data-config-evolution-complete]")!;
                const levelCondition = config.querySelector<HTMLElement>("[data-config-evolution-level]")!;
                const playCondition = config.querySelector<HTMLElement>("[data-config-evolution-plays]")!;
                complete.hidden = !isEvolved;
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
                label.textContent = buffNames[type];
                base.textContent = `基礎値 ${baseValue}`;
                base.classList.toggle("aquarium__config-negative", baseValue < 0);
                values.append(base, ` ／ レベル補正 ${levelBonus}`);
                item.append(label, values);
                return item;
            });
            config.querySelector("[data-config-buffs]")!.replaceChildren(...items);
            config.querySelector<HTMLElement>("[data-config-no-buffs]")!.hidden = items.length > 0;
            if (!config.open) config.showModal();
            config.scrollTop = 0;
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

        for (const [packId, pack] of Object.entries(cards)) {
            for (const [fishId, fish] of Object.entries(pack ?? {})) {
                if (!fish?.isOwned) continue;

                const button = template.content.querySelector("button")!.cloneNode(true) as HTMLButtonElement;
                const placement = button.querySelector<HTMLElement>("[data-fish-placement]")!;
                const card: FishCard = { id: { packId, fishId }, fish, button, placement };
                button.querySelector("[data-fish-name]")!.textContent = fish.name;
                button.querySelector("[data-fish-rarity]")!.textContent = fish.currentRarity;
                button.querySelector("[data-fish-level]")!.textContent = `Lv.${fish.level}`;
                const thumbnail = button.querySelector("canvas")!.getContext("2d");
                if (thumbnail) drawFish(thumbnail, fish.currentRarity, 56, 40, 1.35);

                button.addEventListener("click", () => {
                    selected = card;
                    status.textContent = aquarium.isFull && !aquarium.has(card.id) ? addMessages.full : "";
                    updateControls();
                }, { signal });
                fishCards.push(card);
                inventory.append(button);
            }
        }

        emptyInventory.hidden = fishCards.length > 0;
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
                const coins = loadStoredRewards()?.totalCoins ?? 0;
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
        action.addEventListener("click", () => {
            if (!selected) return;

            const { id } = selected;
            let animateEntry = false;
            if (aquarium.has(id)) {
                aquarium.remove(id);
                status.textContent = "水槽から取り出しました";
            } else {
                const result = aquarium.add(id);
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
