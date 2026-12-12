import type { Scene } from "../../SceneChanger/Scene.ts";
import { MAX_WATER_QUALITY } from "../../Aquarium/AquariumManager.ts";
import { getFishBuffValue, SICKNESS_BUFF_PENALTY } from "../../Aquarium/fishEffects.ts";
import { cards } from "../../cards/cards.ts";
import { formatFishBuffValue, renderFishCardHtml } from "../../cards/cardAssets.ts";
import { attachCardTilt } from "../../cards/cardTilt.ts";
import type { Fish } from "../../fishData/class/fish.ts";
import { SuperFish } from "../../fishData/class/superFish.ts";
import type { FishId } from "../../fishData/interface/fishId.ts";
import { BUFF_LABELS, HABITAT_LABELS } from "../../fishData/fishLabels.ts";
import { getCoins } from "../../coin/coin.ts";
import {
    addFishToAquarium,
    aquariumFishEvents,
    aquariumView,
    evolveFish,
    getFishCareBlockReason,
    getFishCareCost,
    getFishLevelUpCost,
    getWaterFilterCost,
    levelUpFish,
    removeFishFromAquarium,
    useAquariumTool,
} from "../../SaveDataManager/saveDataManager.ts";
import type { AquariumTool, FishCareTool } from "../../SaveDataManager/saveDataManager.ts";
import { createAmbientBackdrop } from "../../Aquarium/overall_aquarium_graphics/ambientBackdrop.ts";
import { getSelectedAquarium, selectAquarium } from "../../ui/aquariumSelection.ts";
import { AquariumRenderer } from "./aquariumRenderer.ts";
import html from "./index.html?raw";
import "./style.css";

interface FishCard {
    id: FishId;
    fish: Fish;
    row: HTMLElement;
    button: HTMLButtonElement;
    preview: HTMLElement;
    targetId: HTMLElement;
}

const addMessages = {
    "aquarium-not-found": "水槽が見つかりません",
    added: "水槽に入れました",
    "not-found": "魚が見つかりません",
    "not-owned": "この魚はまだ所持していません",
    "already-added": "この魚はすでに飼育中です",
    "habitat-mismatch": "この魚は生息環境が異なるため、この水槽に入れられません",
    full: "水槽は満員です",
};

const toolDescriptions = {
    feed: "選んだ魚の満腹度を全回復します。",
    filter: "水槽の水質を改善します。",
    medicine: "選んだ魚のHPを全回復し、病気を治します。",
};

const toolFailureMessages = {
    "aquarium-not-found": "水槽が見つかりません。",
    "fish-not-in-tank": "水槽にいる魚を選んでください。",
    "fish-sick": "この魚は病気でごはんを食べられません。",
    "fish-already-full": "この魚はすでに満腹です。",
    "fish-already-healthy": "この魚はHPが満タンで、病気もありません。",
    "water-already-clean": "水質はすでに上限です。",
    "insufficient-coins": "コインが足りません。",
};

const waterQualityFormat = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 2 });
const careNoticeDurationMs = 3_000;

function createMenuWarning(label: string): HTMLElement {
    const warning = document.createElement("span");
    warning.className = "aquarium__menu-warning";
    warning.hidden = true;
    const icon = document.createElement("span");
    icon.className = "aquarium__menu-warning-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "!";
    warning.append(icon, label);
    return warning;
}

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
        const aquarium = container.querySelector<HTMLElement>(".aquarium")!;
        let displayedAquariumId = getSelectedAquarium().id;
        const back = container.querySelector<HTMLButtonElement>("[data-aquarium-back]")!;
        const menu = container.querySelector<HTMLElement>("[data-aquarium-menu]")!;
        const fishPanel = container.querySelector<HTMLElement>("[data-aquarium-fish-panel]")!;
        const toolPanel = container.querySelector<HTMLElement>("[data-aquarium-tool-panel]")!;
        const tankPanel = container.querySelector<HTMLElement>("[data-aquarium-tank-panel]")!;
        const tankMenu = menu.querySelector<HTMLButtonElement>("[data-aquarium-tank-menu]")!;
        const tankMenuWarning = createMenuWarning("病気");
        tankMenu.append(tankMenuWarning);
        const medicineMenuWarning = createMenuWarning("使用可能");
        menu.querySelector('[data-aquarium-tool="medicine"]')!.append(medicineMenuWarning);
        const tankLabels = new Map<string, { quality: HTMLElement; warning: HTMLElement }>();
        const drawer = container.querySelector<HTMLElement>("[data-aquarium-drawer]")!;
        const drawerPanels = [menu, fishPanel, toolPanel, tankPanel];
        const toggleDrawer = drawer.querySelector<HTMLButtonElement>("[data-aquarium-drawer-toggle]")!;
        const waterQuality = container.querySelector<HTMLElement>("[data-aquarium-water-quality]")!;
        const toolCoins = toolPanel.querySelector<HTMLElement>("[data-aquarium-tool-coins]")!;
        const toolCost = toolPanel.querySelector<HTMLElement>("[data-aquarium-tool-cost]")!;
        const toolStatus = container.querySelector<HTMLElement>("[data-aquarium-tool-status]")!;
        const useTool = toolPanel.querySelector<HTMLButtonElement>("[data-aquarium-use-tool]")!;
        const toolInventory = toolPanel.querySelector<HTMLElement>("[data-aquarium-tool-inventory]")!;
        const noToolTargets = toolInventory.querySelector<HTMLElement>("[data-aquarium-no-tool-targets]")!;
        const toolTargetCondition = toolPanel.querySelector<HTMLElement>("[data-aquarium-tool-target-condition]")!;
        const count = container.querySelector<HTMLElement>("[data-aquarium-count]")!;
        const emptyTank = container.querySelector<HTMLElement>("[data-aquarium-empty-tank]")!;
        const inventory = fishPanel.querySelector<HTMLElement>("[data-aquarium-inventory]")!;
        const keptFilter = fishPanel.querySelector<HTMLButtonElement>("#aquarium-kept-filter")!;
        const storedFilter = fishPanel.querySelector<HTMLButtonElement>("#aquarium-stored-filter")!;
        const rarityButtons = Array.from(fishPanel.querySelectorAll<HTMLButtonElement>("[data-aquarium-rarity-filters] button"));
        const selectedRarities = new Set<string>();
        const keptGroup = inventory.querySelector<HTMLElement>("#aquarium-kept-group")!;
        const storedGroup = inventory.querySelector<HTMLElement>("#aquarium-stored-group")!;
        const keptFish = keptGroup.querySelector("ul")!;
        const storedFish = storedGroup.querySelector("ul")!;
        const keptEmpty = keptGroup.querySelector("p")!;
        const storedEmpty = storedGroup.querySelector("p")!;
        const keptEmptyMessage = keptEmpty.textContent;
        const storedEmptyMessage = storedEmpty.textContent;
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
        const configCare = config.querySelector<HTMLFieldSetElement>("[data-config-care]")!;
        const configCareButtons = {
            feed: configCare.querySelector<HTMLButtonElement>('[data-config-care-tool="feed"]')!,
            medicine: configCare.querySelector<HTMLButtonElement>('[data-config-care-tool="medicine"]')!,
        };
        const configCareStatus = config.querySelector<HTMLElement>("[data-config-care-status]")!;
        const configCareNote = config.querySelector<HTMLElement>("[data-config-care-note]")!;
        const configBuffs = config.querySelector<HTMLElement>("[data-config-buffs]")!;
        const configNoBuffs = config.querySelector<HTMLElement>("[data-config-no-buffs]")!;
        const configSicknessPenalty = config.querySelector<HTMLElement>("[data-config-sickness-penalty]")!;
        const levelUp = config.querySelector<HTMLButtonElement>("[data-config-level-up]")!;
        const configCoins = config.querySelector<HTMLElement>("[data-config-coins]")!;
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
        const ambientBackdrop = createAmbientBackdrop(ambientCanvas, { showFloor: true });
        const context = canvas.getContext("2d");
        const renderer = context ? new AquariumRenderer(context) : undefined;
        let activeCareNotice: HTMLElement | undefined;
        let careNoticeTimer: number | undefined;
        dispose = () => {
            events.abort();
            clearCareNotice();
            config.close();
            renderer?.stop();
            ambientBackdrop?.stop();
        };

        const fishCards: FishCard[] = [];
        let selected: FishCard | undefined;
        let configIndex = -1;
        let configFromInventory = false;
        let menuTrigger: HTMLButtonElement | undefined;
        let selectedTool: AquariumTool | undefined;
        let selectedToolFish: FishCard | undefined;

        function useFishCareTool(tool: FishCareTool, card: FishCard): string {
            const result = useAquariumTool(tool, card.id, displayedAquariumId);
            if (result !== "used") return toolFailureMessages[result];

            if (tool === "medicine") return `${card.fish.name}に薬を使いました。`;

            renderer?.feedFish(card.fish);
            return `${card.fish.name}にごはんをあげました。`;
        }

        function clearCareNotice(): void {
            window.clearTimeout(careNoticeTimer);
            activeCareNotice?.replaceChildren();
            activeCareNotice = undefined;
            careNoticeTimer = undefined;
        }

        function showCareNotice(region: HTMLElement, message: string): void {
            clearCareNotice();
            const popup = document.createElement("p");
            popup.textContent = message;
            region.append(popup);
            activeCareNotice = region;
            careNoticeTimer = window.setTimeout(clearCareNotice, careNoticeDurationMs);
        }

        function formatWaterQuality(): string {
            const quality = aquariumView.getWaterQuality(displayedAquariumId) ?? MAX_WATER_QUALITY;
            return `${waterQualityFormat.format(quality)} / ${MAX_WATER_QUALITY}`;
        }

        function isInDisplayedAquarium(id: FishId): boolean {
            return aquariumView.getFishAquarium(id) === displayedAquariumId;
        }

        function updateTankLabels(): void {
            let anySickFish = false;
            for (const { id, waterQuality } of aquariumView.getAquariums()) {
                const hasSickFish = aquariumView.getFishInAquarium(id).some((fish) => fish.isSick);
                anySickFish ||= hasSickFish;
                const labels = tankLabels.get(id);
                if (!labels) continue;
                labels.quality.textContent = `水質 ${Math.trunc(waterQuality)}%`;
                labels.warning.hidden = !hasSickFish;
            }
            tankMenuWarning.hidden = !anySickFish;
        }

        function updateCareDisplay(): void {
            waterQuality.textContent = formatWaterQuality();
            updateTankLabels();
            const coins = getCoins();
            medicineMenuWarning.hidden = !aquariumView.getFishInAquarium(displayedAquariumId).some((fish) =>
                getFishCareBlockReason("medicine", fish) === undefined && coins >= getFishCareCost("medicine", fish));
            toolCoins.textContent = coins.toLocaleString("ja-JP");
            const fish = selectedToolFish?.fish;
            let cost: number | undefined;
            if (selectedTool === "filter") {
                cost = getWaterFilterCost(aquariumView.getWaterQuality(displayedAquariumId) ?? MAX_WATER_QUALITY);
            } else if (selectedTool && fish) {
                cost = getFishCareCost(selectedTool, fish);
            }
            toolCost.textContent = cost?.toLocaleString("ja-JP") ?? "—";
            toolTargetCondition.textContent = !fish ? "" : selectedTool === "feed"
                ? `満腹度 ${fish.hunger} / ${fish.maxHunger}`
                : `HP ${fish.hp} / ${fish.maxHp} ／ ${fish.isSick ? "病気" : "病気なし"}`;
        }

        function showPanel(panel: HTMLElement): void {
            clearCareNotice();
            for (const drawerPanel of drawerPanels) drawerPanel.hidden = drawerPanel !== panel;
            if (panel === toolPanel && !toolInventory.hidden) {
                toolInventory.append(keptGroup);
                keptGroup.hidden = false;
                keptGroup.setAttribute("aria-labelledby", "aquarium-tool-target-label");
                toolInventory.scrollTop = 0;
            } else if (keptGroup.parentElement === toolInventory) {
                inventory.insertBefore(keptGroup, storedGroup);
                keptGroup.hidden = !storedGroup.hidden;
                keptGroup.setAttribute("aria-labelledby", keptFilter.id);
            }
            updateControls();
            updateCareDisplay();
            if (panel === menu) menuTrigger?.focus();
            else panel.querySelector("h2")?.focus();
        }

        function updateFishCondition(fish: Fish): void {
            configFullness.textContent = `${fish.hunger.toLocaleString("ja-JP")} / ${fish.maxHunger.toLocaleString("ja-JP")}`;
            configHp.textContent = `${fish.hp} / ${fish.maxHp}`;
            configSickness.textContent = fish.isSick ? "病気" : "病気なし";
            configSickness.classList.toggle("aquarium__config-negative", fish.isSick);
            for (const tool of ["feed", "medicine"] as const) {
                const price = configCareButtons[tool].querySelector("[data-config-care-price]")!;
                price.textContent = `${getFishCareCost(tool, fish).toLocaleString("ja-JP")} コイン`;
            }

            const items = fish.currentBuff.map((buff) => {
                const { type, baseValue, levelBonus } = buff;
                const item = document.createElement("li");
                const label = document.createElement("span");
                const current = document.createElement("strong");
                const values = document.createElement("small");
                const base = document.createElement("span");
                const value = getFishBuffValue(fish, buff);
                label.textContent = BUFF_LABELS[type];
                current.textContent = `現在値 ${formatFishBuffValue(value)}`;
                current.classList.toggle("aquarium__config-negative", value < 0);
                base.textContent = `基礎値 ${formatFishBuffValue(baseValue)}`;
                base.classList.toggle("aquarium__config-negative", baseValue < 0);
                values.append(base, ` ／ レベル補正 ${formatFishBuffValue(levelBonus)}`);
                item.append(label, current, values);
                return item;
            });
            configBuffs.replaceChildren(...items);
            configNoBuffs.hidden = items.length > 0;

            configSicknessPenalty.hidden = !fish.isSick || items.length === 0;
            configSicknessPenalty.textContent = `病気による各効果の基礎値補正 ${formatFishBuffValue(-SICKNESS_BUFF_PENALTY)}`;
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

        function matchesRarity(fish: Fish): boolean {
            return selectedRarities.size === 0 || selectedRarities.has(fish.currentRarity);
        }

        function getConfigFishGroup(isPlaced: boolean): FishCard[] {
            const aquariumId = isPlaced ? displayedAquariumId : undefined;
            const habitat = aquariumView.getAquariumInfo(displayedAquariumId)?.habitat;
            return fishCards.filter((card) => card.fish.habitat === habitat &&
                aquariumView.getFishAquarium(card.id) === aquariumId &&
                (!configFromInventory || matchesRarity(card.fish)));
        }

        function updateConfigLevelUp(card: FishCard | undefined): void {
            const coins = getCoins();
            const cost = card ? getFishLevelUpCost(card.id) : undefined;
            configCoins.textContent = coins.toLocaleString("ja-JP");
            levelUpCost.textContent = cost === undefined
                ? levelUpMessages["level-limit"]
                : `必要コイン ${cost.toLocaleString("ja-JP")}`;
            levelUp.disabled = cost === undefined || coins < cost;
            levelUpStatus.textContent = cost !== undefined && coins < cost ? levelUpMessages["insufficient-coins"] : "";
        }

        function openConfig(fish: Fish, index = fishCards.findIndex((card) => card.fish === fish)): void {
            const switchedFish = !config.open || configIndex !== index;
            configIndex = index;
            const card = fishCards[index];
            const isPlaced = card ? isInDisplayedAquarium(card.id)
                : aquariumView.getFishInAquarium(displayedAquariumId).includes(fish);
            const groupLabel = isPlaced ? "飼育中" : "未飼育";
            const group = getConfigFishGroup(isPlaced);
            const position = card ? group.indexOf(card) : -1;
            const canBrowse = position >= 0 && group.length > 1;
            configPlacement.textContent = groupLabel;
            configPlacement.classList.toggle("aquarium__config-positive", isPlaced);
            configNavigation.hidden = !canBrowse;
            configNavigation.setAttribute("aria-label", `${groupLabel}の魚の切り替え`);
            configPosition.textContent = canBrowse ? `${position + 1} / ${group.length}` : "";
            configCare.disabled = !card || !isPlaced;
            configCareNote.hidden = !configCare.disabled;
            if (switchedFish) clearCareNotice();

            const rarity = fish.currentRarity;
            const level = `Lv.${fish.level}`;
            config.dataset.rarity = rarity;
            config.querySelector("[data-config-name]")!.textContent = fish.name;
            config.querySelector("[data-config-level]")!.textContent = level;
            config.querySelector("[data-config-rarity]")!.textContent = rarity;
            config.querySelector("[data-config-habitat]")!.textContent = HABITAT_LABELS[fish.habitat];
            configCard.innerHTML = `
                <div class="card-tilt">
                    ${renderFishCardHtml(fish)}
                    <div class="card-tilt__shine"></div>
                </div>
            `;
            attachCardTilt(configCard.querySelector<HTMLElement>(".card-tilt")!);
            updateConfigLevelUp(card);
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

            const group = getConfigFishGroup(isInDisplayedAquarium(card.id));
            const position = group.indexOf(card);
            if (position < 0 || group.length < 2) return;

            const next = group[(position + offset + group.length) % group.length];
            openConfig(next.fish);
        }

        function updateControls(): void {
            const tank = aquariumView.getAquariumInfo(displayedAquariumId)!;
            const careTool = keptGroup.parentElement === toolInventory && selectedTool !== "filter" ? selectedTool : undefined;
            const toolTargets = careTool ? fishCards.filter(({ id, fish }) =>
                isInDisplayedAquarium(id) && getFishCareBlockReason(careTool, fish) === undefined) : [];
            const selectedTargetRemoved = selectedToolFish && !toolTargets.includes(selectedToolFish);
            const focusTargetRemoved = selectedTargetRemoved &&
                (document.activeElement === useTool || document.activeElement === selectedToolFish?.button);
            if (selectedTargetRemoved) selectedToolFish = undefined;
            if (selected && !matchesRarity(selected.fish)) selected = undefined;
            if (careTool) keptGroup.hidden = toolTargets.length === 0;
            noToolTargets.hidden = !careTool || toolTargets.length > 0;
            for (const [index, card] of fishCards.entries()) {
                const aquariumId = aquariumView.getFishAquarium(card.id);
                if (card.fish.habitat !== tank.habitat || (aquariumId !== undefined && aquariumId !== displayedAquariumId)) {
                    card.row.remove();
                    if (selected === card) selected = undefined;
                    continue;
                }
                const isKept = aquariumId === displayedAquariumId;
                const isToolTarget = toolTargets.includes(card);
                card.row.hidden = careTool && isKept ? !isToolTarget : !matchesRarity(card.fish);
                card.button.setAttribute("aria-pressed", String((isToolTarget ? selectedToolFish : selected) === card));
                card.targetId.hidden = !isToolTarget || !toolTargets.some((other) => other !== card && other.fish.name === card.fish.name);
                const list = isKept ? keptFish : storedFish;
                if (card.row.parentElement === list) continue;

                const nextCard = fishCards.find((next, nextIndex) => nextIndex > index && next.row.parentElement === list);
                list.insertBefore(card.row, nextCard?.row ?? null);
            }
            const isPlaced = selected !== undefined && isInDisplayedAquarium(selected.id);
            action.textContent = isPlaced ? "水槽から取り出す" : "水槽に入れる";
            action.disabled = !selected || (!isPlaced && tank.isFull);
            details.disabled = !selected;
            useTool.disabled = selectedTool !== "filter" && !selectedToolFish;
            if (focusTargetRemoved && careTool && !config.open) {
                (toolTargets[0]?.button ?? toolPanel.querySelector("h2"))?.focus();
            }
        }

        function updateTank(animateEntry = false): void {
            const tank = aquariumView.getAquariumInfo(displayedAquariumId)!;
            aquarium.dataset.habitat = tank.habitat;
            ambientBackdrop?.setHabitat(tank.habitat);
            renderer?.setHabitat(tank.habitat);
            count.textContent = `${tank.count} / ${tank.capacity}`;
            canvas.setAttribute("aria-label", `${HABITAT_LABELS[tank.habitat]}の水槽`);
            emptyTank.hidden = tank.count > 0;
            renderer?.setFish(aquariumView.getFishInAquarium(displayedAquariumId), animateEntry);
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
                const targetId = row.querySelector<HTMLElement>("[data-fish-target-id]")!;
                targetId.textContent = `${packId}/${fishId}`;
                const card: FishCard = { id: { packId, fishId }, fish, row, button, preview, targetId };
                updateFishCard(card);

                button.addEventListener("click", () => {
                    if (toolInventory.contains(row)) {
                        selectedToolFish = card;
                        clearCareNotice();
                        updateCareDisplay();
                    } else {
                        selected = card;
                        const tank = aquariumView.getAquariumInfo(displayedAquariumId);
                        status.textContent = tank?.isFull && !isInDisplayedAquarium(card.id) ? addMessages.full : "";
                    }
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
                if (selectedToolFish === card) {
                    selectedToolFish = undefined;
                    if (!toolPanel.hidden && !config.open) {
                        showCareNotice(toolStatus, toolFailureMessages["fish-not-in-tank"]);
                    }
                }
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
        aquariumFishEvents.addEventListener("stocking-updated", () => {
            updateControls();
            updateTank();
            updateCareDisplay();
            const card = fishCards[configIndex];
            if (config.open && card) {
                const aquariumId = aquariumView.getFishAquarium(card.id);
                if (aquariumId === undefined || aquariumId === displayedAquariumId) openConfig(card.fish);
                else config.close();
            }
        }, { signal });
        const tankButtons = tankPanel.querySelector<HTMLElement>("[data-aquarium-tank-buttons]")!;
        for (const { id, habitat } of aquariumView.getAquariums()) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "aquarium__tank-button";
            const name = document.createElement("span");
            name.className = "aquarium__menu-button-label";
            const warning = createMenuWarning("病気");
            name.append(warning, `${HABITAT_LABELS[habitat]}の水槽`);
            const quality = document.createElement("span");
            quality.className = "aquarium__tank-water-quality";
            tankLabels.set(id, { quality, warning });
            button.append(name, quality);
            button.setAttribute("aria-pressed", String(id === displayedAquariumId));
            button.addEventListener("click", () => {
                if (!selectAquarium(id)) return;
                tankButtons.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
                button.setAttribute("aria-pressed", "true");
                displayedAquariumId = id;
                selected = undefined;
                selectedToolFish = undefined;
                inventory.scrollTop = 0;
                toolInventory.scrollTop = 0;
                status.textContent = "";
                clearCareNotice();
                renderer?.clearFish();
                updateControls();
                updateTank();
                updateCareDisplay();
            }, { signal });
            tankButtons.append(button);
        }
        tankMenu.addEventListener("click", () => {
            menuTrigger = tankMenu;
            showPanel(tankPanel);
        }, { signal });
        back.addEventListener("click", () => changeScene("menuScene"), { signal });
        const inventoryMenu = menu.querySelector<HTMLButtonElement>("[data-aquarium-inventory-menu]")!;
        inventoryMenu.addEventListener("click", () => {
            menuTrigger = inventoryMenu;
            showPanel(fishPanel);
        }, { signal });
        keptFilter.addEventListener("click", () => showFishGroup(true), { signal });
        storedFilter.addEventListener("click", () => showFishGroup(false), { signal });
        for (const button of rarityButtons) {
            button.addEventListener("click", () => {
                const pressed = !selectedRarities.delete(button.value);
                if (pressed) selectedRarities.add(button.value);
                button.setAttribute("aria-pressed", String(pressed));
                const emptyMessage = "選択したレアリティの魚はいません";
                keptEmpty.textContent = selectedRarities.size ? emptyMessage : keptEmptyMessage;
                storedEmpty.textContent = selectedRarities.size ? emptyMessage : storedEmptyMessage;
                inventory.scrollTop = 0;
                status.textContent = "";
                updateControls();
            }, { signal });
        }
        aquariumFishEvents.addEventListener("care-updated", () => {
            if (keptGroup.parentElement === toolInventory) updateControls();
            updateCareDisplay();
            const card = fishCards[configIndex];
            if (config.open && card) updateFishCondition(card.fish);
        }, { signal });
        for (const tool of ["feed", "filter", "medicine"] as const) {
            const button = menu.querySelector<HTMLButtonElement>(`[data-aquarium-tool="${tool}"]`)!;
            button.addEventListener("click", () => {
                menuTrigger = button;
                selectedTool = tool;
                selectedToolFish = undefined;
                toolPanel.querySelector("[data-aquarium-tool-title]")!.textContent =
                    button.querySelector("[data-aquarium-tool-label]")!.textContent;
                toolPanel.querySelector("[data-aquarium-tool-description]")!.textContent = toolDescriptions[tool];
                toolInventory.hidden = tool === "filter";
                showPanel(toolPanel);
            }, { signal });
        }
        useTool.addEventListener("click", () => {
            if (selectedTool === "filter") {
                const result = useAquariumTool("filter", undefined, displayedAquariumId);
                showCareNotice(toolStatus, result === "used"
                    ? `水質が ${formatWaterQuality()} に改善しました。`
                    : toolFailureMessages[result]);
            } else if (selectedTool && selectedToolFish) {
                showCareNotice(toolStatus, useFishCareTool(selectedTool, selectedToolFish));
            }
        }, { signal });
        for (const panelBack of container.querySelectorAll("[data-aquarium-panel-back]")) {
            panelBack.addEventListener("click", () => showPanel(menu), { signal });
        }
        toggleDrawer.addEventListener("click", () => {
            const collapsed = drawer.toggleAttribute("data-collapsed");
            toggleDrawer.setAttribute("aria-expanded", String(!collapsed));
            toggleDrawer.setAttribute("aria-label", collapsed ? "飼育メニューを開く" : "飼育メニューを右にしまう");
            for (const panel of drawerPanels) panel.inert = collapsed;
        }, { signal });
        canvas.addEventListener("click", (event) => {
            const bounds = canvas.getBoundingClientRect();
            const x = event.clientX - bounds.left;
            const y = event.clientY - bounds.top;
            const fish = renderer?.getFishAt(x, y);
            if (fish) {
                configFromInventory = false;
                openConfig(fish);
                return;
            }

            ambientBackdrop?.addRipple(event.clientX, event.clientY);
            renderer?.attractFish(x, y);
        }, { signal });
        details.addEventListener("click", () => {
            if (!selected) return;

            configFromInventory = true;
            openConfig(selected.fish);
        }, { signal });
        config.addEventListener("close", () => {
            if (activeCareNotice === configCareStatus) clearCareNotice();
            if (configFromInventory && details.disabled) {
                const activeFilter = rarityButtons.find((button) => selectedRarities.has(button.value));
                (activeFilter ?? rarityButtons[0]).focus();
            }
        }, { signal });
        for (const tool of ["feed", "medicine"] as const) {
            configCareButtons[tool].addEventListener("click", () => {
                const card = fishCards[configIndex];
                if (!config.open || !card) return;

                const coins = getCoins();
                const message = useFishCareTool(tool, card);
                if (!config.open) return;

                showCareNotice(configCareStatus, message);
                if (getCoins() !== coins) updateConfigLevelUp(card);
            }, { signal });
        }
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
                updateControls();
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
            if (isInDisplayedAquarium(id)) {
                if (removeFishFromAquarium(id)) {
                    renderer?.startExit(fish);
                    status.textContent = "水槽から取り出しました";
                }
            } else {
                const result = addFishToAquarium(id, displayedAquariumId);
                status.textContent = addMessages[result];
                animateEntry = result === "added";
            }
            if (isInDisplayedAquarium(id) !== !keptGroup.hidden) {
                selected = undefined;
                (keptGroup.hidden ? storedFilter : keptFilter).focus();
            }
            updateControls();
            updateTank(animateEntry);
            updateCareDisplay();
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
