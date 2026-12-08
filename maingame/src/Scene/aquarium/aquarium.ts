import type { Scene } from "../../SceneChanger/Scene.ts";
import { aquarium, MAX_WATER_QUALITY } from "../../Aquarium/Aquarium.ts";
import { getFishBuffValue, SICKNESS_BUFF_PENALTY } from "../../Aquarium/fishEffects.ts";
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
    AQUARIUM_TOOL_PRICES,
    evolveFish,
    getFishLevelUpCost,
    levelUpFish,
    removeFishFromAquarium,
    useAquariumTool,
} from "../../SaveDataManager/saveDataManager.ts";
import type { AquariumTool } from "../../SaveDataManager/saveDataManager.ts";
import { createAmbientBackdrop } from "../ambientBackdrop.ts";
import { AquariumRenderer } from "./aquariumRenderer.ts";
import html from "./index.html?raw";
import "./style.css";

interface FishCard {
    id: FishId;
    fish: Fish;
    row: HTMLElement;
    button: HTMLButtonElement;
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
    medicine: "飼育中の病気の魚をまとめて治療します。",
};

const toolFailureMessages = {
    "no-sick-fish": "飼育中に病気の魚がいません。",
    "water-already-clean": "水質はすでに上限です。",
    "insufficient-coins": "コインが足りません。",
};

const waterQualityFormat = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 2 });
const buffValueFormat = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 4, signDisplay: "exceptZero" });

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
        const waterQuality = container.querySelector<HTMLElement>("[data-aquarium-water-quality]")!;
        const toolCoins = toolPanel.querySelector<HTMLElement>("[data-aquarium-tool-coins]")!;
        const toolCost = toolPanel.querySelector<HTMLElement>("[data-aquarium-tool-cost]")!;
        const toolStatus = toolPanel.querySelector<HTMLElement>("[data-aquarium-tool-status]")!;
        const useTool = toolPanel.querySelector<HTMLButtonElement>("[data-aquarium-use-tool]")!;
        const count = container.querySelector<HTMLElement>("[data-aquarium-count]")!;
        const emptyTank = container.querySelector<HTMLElement>("[data-aquarium-empty-tank]")!;
        const inventory = fishPanel.querySelector<HTMLElement>("[data-aquarium-inventory]")!;
        const keptFilter = fishPanel.querySelector<HTMLButtonElement>("#aquarium-kept-filter")!;
        const storedFilter = fishPanel.querySelector<HTMLButtonElement>("#aquarium-stored-filter")!;
        const keptGroup = inventory.querySelector<HTMLElement>("#aquarium-kept-group")!;
        const storedGroup = inventory.querySelector<HTMLElement>("#aquarium-stored-group")!;
        const keptFish = keptGroup.querySelector("ul")!;
        const storedFish = storedGroup.querySelector("ul")!;
        const template = container.querySelector<HTMLTemplateElement>("[data-aquarium-card]")!;
        const action = container.querySelector<HTMLButtonElement>("[data-aquarium-action]")!;
        const details = container.querySelector<HTMLButtonElement>("[data-aquarium-details]")!;
        const config = container.querySelector<HTMLDialogElement>("[data-aquarium-config]")!;
        const configBody = config.querySelector<HTMLElement>(".aquarium__config-body")!;
        const configTabs = Array.from(config.querySelectorAll<HTMLButtonElement>("[role='tab']"));
        const configPanels = Array.from(config.querySelectorAll<HTMLElement>("[role='tabpanel']"));
        const configFullness = config.querySelector<HTMLElement>("[data-config-fullness]")!;
        const configHp = config.querySelector<HTMLElement>("[data-config-hp]")!;
        const configSickness = config.querySelector<HTMLElement>("[data-config-sickness]")!;
        const configBuffs = config.querySelector<HTMLElement>("[data-config-buffs]")!;
        const configNoBuffs = config.querySelector<HTMLElement>("[data-config-no-buffs]")!;
        const configSicknessPenalty = config.querySelector<HTMLElement>("[data-config-sickness-penalty]")!;
        const levelUp = config.querySelector<HTMLButtonElement>("[data-config-level-up]")!;
        const levelUpCost = config.querySelector<HTMLElement>("[data-config-level-up-cost]")!;
        const levelUpStatus = config.querySelector<HTMLElement>("[data-config-level-up-status]")!;
        const evolve = config.querySelector<HTMLButtonElement>("[data-config-evolve]")!;
        const evolutionComplete = config.querySelector<HTMLElement>("[data-config-evolution-complete]")!;
        const configCard = config.querySelector<HTMLElement>("[data-config-card]")!;
        const configNavigation = config.querySelector<HTMLElement>(".aquarium__config-navigation")!;
        const configPosition = config.querySelector<HTMLElement>("[data-config-position]")!;
        const configPlacement = config.querySelector<HTMLElement>("[data-config-placement]")!;
        const previousFish = config.querySelector<HTMLButtonElement>("[data-config-previous]")!;
        const nextFish = config.querySelector<HTMLButtonElement>("[data-config-next]")!;
        const status = container.querySelector<HTMLElement>("[data-aquarium-status]")!;
        const canvas = container.querySelector<HTMLCanvasElement>("[data-aquarium-canvas]")!;
        const ambientCanvas = container.querySelector<HTMLCanvasElement>("[data-aquarium-ambient]")!;

        const events = new AbortController();
        const { signal } = events;
        const ambientBackdrop = createAmbientBackdrop(ambientCanvas);
        const context = canvas.getContext("2d");
        const renderer = context ? new AquariumRenderer(context) : undefined;
        dispose = () => {
            events.abort();
            config.close();
            renderer?.stop();
            ambientBackdrop?.stop();
        };

        const fishCards: FishCard[] = [];
        let selected: FishCard | undefined;
        let configIndex = -1;
        let menuTrigger: HTMLButtonElement | undefined;
        let selectedTool: AquariumTool | undefined;

        function formatWaterQuality(): string {
            return `${waterQualityFormat.format(aquarium.waterQuality)} / ${MAX_WATER_QUALITY}`;
        }

        function updateCareDisplay(): void {
            waterQuality.textContent = formatWaterQuality();
            toolCoins.textContent = getCoins().toLocaleString("ja-JP");
        }

        function showPanel(panel: HTMLElement): void {
            menu.hidden = panel !== menu;
            fishPanel.hidden = panel !== fishPanel;
            toolPanel.hidden = panel !== toolPanel;
            if (panel === menu) menuTrigger?.focus();
            else panel.querySelector("h2")?.focus();
        }

        function updateFishCondition(fish: Fish): void {
            configFullness.textContent = `${fish.hunger.toLocaleString("ja-JP")} / ${fish.maxHunger.toLocaleString("ja-JP")}`;
            configHp.textContent = `${fish.hp} / ${fish.maxHp}`;
            configSickness.textContent = fish.isSick ? "病気" : "病気なし";
            configSickness.classList.toggle("aquarium__config-negative", fish.isSick);

            const items = fish.currentBuff.map((buff) => {
                const { type, baseValue, levelBonus } = buff;
                const item = document.createElement("li");
                const label = document.createElement("span");
                const current = document.createElement("strong");
                const values = document.createElement("small");
                const base = document.createElement("span");
                const value = getFishBuffValue(fish, buff);
                label.textContent = BUFF_LABELS[type];
                current.textContent = `現在値 ${buffValueFormat.format(value)}`;
                current.classList.toggle("aquarium__config-negative", value < 0);
                base.textContent = `基礎値 ${baseValue}`;
                base.classList.toggle("aquarium__config-negative", baseValue < 0);
                values.append(base, ` ／ レベル補正 ${levelBonus}`);
                item.append(label, current, values);
                return item;
            });
            configBuffs.replaceChildren(...items);
            configNoBuffs.hidden = items.length > 0;

            configSicknessPenalty.hidden = !fish.isSick || items.length === 0;
            configSicknessPenalty.textContent = `病気により各効果の基礎値が ${SICKNESS_BUFF_PENALTY} 低下`;
        }

        function selectConfigTab(tab: HTMLButtonElement): void {
            for (const item of configTabs) {
                const active = item === tab;
                item.setAttribute("aria-selected", String(active));
                item.tabIndex = active ? 0 : -1;
            }
            for (const panel of configPanels) {
                panel.hidden = panel.id !== tab.getAttribute("aria-controls");
                panel.scrollTop = 0;
            }
        }

        function getConfigFishGroup(isPlaced: boolean): FishCard[] {
            return fishCards.filter((card) => aquarium.has(card.id) === isPlaced);
        }

        function openConfig(fish: Fish, index = fishCards.findIndex((card) => card.fish === fish)): void {
            const switchedFish = !config.open || configIndex !== index;
            configIndex = index;
            const card = fishCards[index];
            const isPlaced = card ? aquarium.has(card.id) : aquarium.getFish().includes(fish);
            const groupLabel = isPlaced ? "飼育中" : "未飼育";
            const group = getConfigFishGroup(isPlaced);
            const position = card ? group.indexOf(card) : -1;
            const canBrowse = position >= 0 && group.length > 1;
            configPlacement.textContent = groupLabel;
            configPlacement.classList.toggle("aquarium__config-positive", isPlaced);
            configNavigation.hidden = !canBrowse;
            configNavigation.setAttribute("aria-label", `${groupLabel}の魚の切り替え`);
            configPosition.textContent = canBrowse ? `${position + 1} / ${group.length}` : "";

            const rarity = fish.currentRarity;
            const level = `Lv.${fish.level}`;
            config.dataset.rarity = rarity;
            config.querySelector("[data-config-name]")!.textContent = fish.name;
            config.querySelector("[data-config-level]")!.textContent = level;
            config.querySelector("[data-config-rarity]")!.textContent = rarity;
            config.querySelector("[data-config-habitat]")!.textContent = HABITAT_LABELS[fish.habitat];
            configCard.innerHTML = renderFishCardHtml(fish);
            const coins = getCoins();
            const cost = card ? getFishLevelUpCost(card.id) : undefined;
            config.querySelector("[data-config-coins]")!.textContent = coins.toLocaleString("ja-JP");
            levelUpCost.textContent = cost === undefined
                ? levelUpMessages["level-limit"]
                : `必要コイン ${cost.toLocaleString("ja-JP")}`;
            levelUp.disabled = cost === undefined || coins < cost;
            levelUpStatus.textContent = cost !== undefined && coins < cost ? levelUpMessages["insufficient-coins"] : "";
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

            updateFishCondition(fish);
            if (!config.open) {
                selectConfigTab(configTabs[0]);
                config.showModal();
            }
            if (switchedFish) {
                configBody.scrollTop = 0;
                configPanels.find((panel) => !panel.hidden)?.scrollTo(0, 0);
            }
        }

        function browseFish(offset: -1 | 1): void {
            const card = fishCards[configIndex];
            if (!card) return;

            const group = getConfigFishGroup(aquarium.has(card.id));
            if (group.length < 2) return;

            const next = group[(group.indexOf(card) + offset + group.length) % group.length];
            openConfig(next.fish);
        }

        function updateControls(): void {
            for (const [index, card] of fishCards.entries()) {
                card.button.setAttribute("aria-pressed", String(selected === card));
                const list = aquarium.has(card.id) ? keptFish : storedFish;
                if (card.row.parentElement === list) continue;

                const nextCard = fishCards.find((next, nextIndex) => nextIndex > index && next.row.parentElement === list);
                list.insertBefore(card.row, nextCard?.row ?? null);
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

        function showFishGroup(showKept: boolean): void {
            if (showKept === !keptGroup.hidden) return;

            keptGroup.hidden = !showKept;
            storedGroup.hidden = showKept;
            keptFilter.setAttribute("aria-pressed", String(showKept));
            storedFilter.setAttribute("aria-pressed", String(!showKept));
            inventory.scrollTop = 0;
            selected = undefined;
            status.textContent = "";
            updateControls();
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
                const preview = row.querySelector<HTMLElement>("[data-fish-preview]")!;
                const card: FishCard = { id: { packId, fishId }, fish, row, button, preview };
                updateFishCard(card);

                button.addEventListener("click", () => {
                    selected = card;
                    status.textContent = aquarium.isFull && !aquarium.has(card.id) ? addMessages.full : "";
                    updateControls();
                }, { signal });
                fishCards.push(card);
            }
        }

        aquariumFishEvents.addEventListener("fish-died", () => {
            renderer?.animateDeaths();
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
            updateControls();
            updateTank();
        }, { signal });
        back.addEventListener("click", () => changeScene("menuScene"), { signal });
        const inventoryMenu = menu.querySelector<HTMLButtonElement>("[data-aquarium-inventory-menu]")!;
        inventoryMenu.addEventListener("click", () => {
            menuTrigger = inventoryMenu;
            showPanel(fishPanel);
        }, { signal });
        keptFilter.addEventListener("click", () => showFishGroup(true), { signal });
        storedFilter.addEventListener("click", () => showFishGroup(false), { signal });
        aquariumFishEvents.addEventListener("care-updated", () => {
            updateCareDisplay();
            const card = fishCards[configIndex];
            if (config.open && card) updateFishCondition(card.fish);
        }, { signal });
        for (const tool of ["feed", "filter", "medicine"] as const) {
            const button = menu.querySelector<HTMLButtonElement>(`[data-aquarium-tool="${tool}"]`)!;
            button.addEventListener("click", () => {
                menuTrigger = button;
                selectedTool = tool === "feed" ? undefined : tool;
                toolPanel.querySelector("[data-aquarium-tool-title]")!.textContent = button.textContent?.trim() ?? "";
                toolPanel.querySelector("[data-aquarium-tool-description]")!.textContent = toolDescriptions[tool];
                toolCost.textContent = selectedTool === undefined
                    ? "未設定"
                    : AQUARIUM_TOOL_PRICES[selectedTool].toLocaleString("ja-JP");
                toolStatus.textContent = selectedTool === undefined ? "価格と効果が決まり次第、使用できます。" : "";
                useTool.disabled = selectedTool === undefined;
                updateCareDisplay();
                showPanel(toolPanel);
            }, { signal });
        }
        useTool.addEventListener("click", () => {
            if (selectedTool === undefined) return;

            const result = useAquariumTool(selectedTool);
            if (result === "used") {
                toolStatus.textContent = selectedTool === "medicine"
                    ? "病気の魚を治療しました。"
                    : `水質が ${formatWaterQuality()} に改善しました。`;
            } else {
                toolStatus.textContent = toolFailureMessages[result];
            }
        }, { signal });
        for (const panelBack of container.querySelectorAll("[data-aquarium-panel-back]")) {
            panelBack.addEventListener("click", () => showPanel(menu), { signal });
        }
        canvas.addEventListener("click", (event) => {
            const bounds = canvas.getBoundingClientRect();
            const x = event.clientX - bounds.left;
            const y = event.clientY - bounds.top;
            const fish = renderer?.getFishAt(x, y);
            if (fish) {
                openConfig(fish);
                return;
            }

            ambientBackdrop?.addRipple(event.clientX, event.clientY);
            renderer?.attractFish(x, y);
        }, { signal });
        details.addEventListener("click", () => {
            if (selected) openConfig(selected.fish);
        }, { signal });
        previousFish.addEventListener("click", () => browseFish(-1), { signal });
        nextFish.addEventListener("click", () => browseFish(1), { signal });
        for (const [index, tab] of configTabs.entries()) {
            tab.addEventListener("click", () => selectConfigTab(tab), { signal });
            tab.addEventListener("keydown", (event) => {
                const last = configTabs.length - 1;
                let target: number;
                switch (event.key) {
                    case "ArrowLeft": target = (index + last) % configTabs.length; break;
                    case "ArrowRight": target = (index + 1) % configTabs.length; break;
                    case "Home": target = 0; break;
                    case "End": target = last; break;
                    default: return;
                }
                event.preventDefault();
                selectConfigTab(configTabs[target]);
                configTabs[target].focus();
            }, { signal });
        }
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
            updateCareDisplay();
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

            const { fish, id } = selected;
            let animateEntry = false;
            if (aquarium.has(id)) {
                if (removeFishFromAquarium(id)) {
                    renderer?.startExit(fish);
                    status.textContent = "水槽から取り出しました";
                }
            } else {
                const result = addFishToAquarium(id);
                status.textContent = addMessages[result];
                animateEntry = result === "added";
            }
            if (aquarium.has(id) !== !keptGroup.hidden) {
                selected = undefined;
                (keptGroup.hidden ? storedFilter : keptFilter).focus();
            }
            updateControls();
            updateTank(animateEntry);
        }, { signal });

        updateControls();
        updateTank();
        updateCareDisplay();
    },

    exit(): void {
        dispose?.();
        dispose = undefined;
    },
};
