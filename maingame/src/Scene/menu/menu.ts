import type { Scene } from "../../SceneChanger/Scene.ts";
import { MAX_WATER_QUALITY } from "../../Aquarium/AquariumManager.ts";
import {
    getFishBuffValue,
    SICKNESS_BUFF_PENALTY,
} from "../../Aquarium/fishEffects.ts";
import { formatFishBuffValue, renderFishCardHtml } from "../../cards/cardAssets.ts";
import { attachCardTilt } from "../../cards/cardTilt.ts";
import { cards } from "../../cards/cards.ts";
import { PACK_DEFS, PACK_META } from "../../cards/packCatalog.ts";
import { getCoins } from "../../coin/coin.ts";
import type { Fish } from "../../fishData/class/fish.ts";
import { SuperFish } from "../../fishData/class/superFish.ts";
import { BUFF_LABELS, HABITAT_LABELS } from "../../fishData/fishLabels.ts";
import type { FishId } from "../../fishData/interface/fishId.ts";
import type { BuffType } from "../../fishData/type/buffType.ts";
import type { Rarity } from "../../fishData/type/rarity.ts";
import { createAmbientBackdrop } from "../../Aquarium/overall_aquarium_graphics/ambientBackdrop.ts";
import { PACK_IDS } from "../../SaveData/rewards.ts";
import type { PackId } from "../../SaveData/rewards.ts";
import {
    aquariumFishEvents,
    aquariumView,
    getTotalUnopenedPacks,
    initSaveData,
    resetSaveData,
    tickAquariumVitals,
} from "../../SaveDataManager/saveDataManager.ts";
import {
    getMasterVolume,
    getMasterVolumePercent,
    isSoundMuted,
    setMasterVolumePercent,
    setSoundMuted,
} from "../../settings/audioSettings.ts";
import { getSelectedAquarium, selectAquarium } from "../../ui/aquariumSelection.ts";
import { AquariumRenderer } from "../aquarium/aquariumRenderer.ts";
import {
    getCurrentTankHp,
    getNoteSpeed,
    getTankRegenRatePerSec,
    resetRhythmSaveData,
    setNoteSpeed,
} from "../rhythmSelect/songs.ts";
import { MenuAquariumBgm } from "./menuBgm.ts";
import html from "./index.html?raw";
import "./style.css";

const LOW_VITAL_RATIO = 0.25;
const LOW_WATER_QUALITY_THRESHOLD = 50;
const MIN_NOTE_SPEED = 1.0;
const MAX_NOTE_SPEED = 4.5;
const HP_RING_CIRCUMFERENCE = 2 * Math.PI * 23;
const HP_REFRESH_INTERVAL_MS = 250;
const ENCYCLOPEDIA_TOTAL_LABEL = "5!";

const waterQualityFormat = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 2 });

const BUFF_TYPES: readonly BuffType[] = [
    "coinAmount",
    "coinChance",
    "packChance",
    "rarePackChance",
    "habitatHp",
    "habitatDefense",
    "habitatRegeneration",
    "missCancel",
];

const RARITY_FILTERS: readonly Rarity[] = ["C", "R", "SR", "?R", "!R"];

type EncyclopediaForm = "base" | "evolved";

interface EncyclopediaEntry {
    id: FishId;
    packId: PackId;
    fish: Fish;
    form: EncyclopediaForm;
    rarity: Rarity;
}

let dispose: (() => void) | undefined;

function getAllEncyclopediaEntries(): EncyclopediaEntry[] {
    const list: EncyclopediaEntry[] = [];
    for (const packId of PACK_IDS) {
        for (const [fishId, fish] of Object.entries(cards[packId] ?? {})) {
            if (!fish) continue;
            const id: FishId = { packId, fishId };
            list.push({ id, packId, fish, form: "base", rarity: fish.rarity });
            if (fish instanceof SuperFish) {
                list.push({ id, packId, fish, form: "evolved", rarity: "!R" });
            }
        }
    }
    return list;
}

function isEncyclopediaEntryDiscovered(entry: EncyclopediaEntry): boolean {
    if (entry.form === "evolved") {
        return entry.fish instanceof SuperFish && entry.fish.isEvolved;
    }
    return entry.fish.isOwned;
}

function withEncyclopediaForm<T>(fish: Fish, form: EncyclopediaForm, fn: () => T): T {
    if (fish instanceof SuperFish && form === "base" && fish.isEvolved) {
        fish.restoreEvolution(false);
        try {
            return fn();
        } finally {
            fish.restoreEvolution(true);
        }
    }
    return fn();
}

function findFishRecord(target: Fish): { id: FishId; packName?: string } | undefined {
    for (const [packId, pack] of Object.entries(cards)) {
        for (const [fishId, fish] of Object.entries(pack ?? {})) {
            if (fish === target) {
                const packName = (PACK_META as Record<string, { packName: string } | undefined>)[packId]?.packName;
                return { id: { packId, fishId }, packName };
            }
        }
    }
    return undefined;
}

function countDiscoveredCards(): number {
    return getAllEncyclopediaEntries().filter(isEncyclopediaEntryDiscovered).length;
}

function isFishWeakened(fish: Fish): boolean {
    return (
        fish.isSick ||
        fish.hunger <= fish.maxHunger * LOW_VITAL_RATIO ||
        fish.hp <= fish.maxHp * LOW_VITAL_RATIO
    );
}

function resetAllSaveData(): void {
    resetSaveData();
    resetRhythmSaveData();
}

export const menuScene: Scene = {
    enter(container: HTMLElement, changeScene): void {
        dispose?.();
        initSaveData();
        tickAquariumVitals();
        container.innerHTML = html;

        const menu = container.querySelector<HTMLElement>(".menu-scene")!;
        const ambientCanvas = container.querySelector<HTMLCanvasElement>("[data-menu-ambient-canvas]")!;
        const hpWidgetEl = container.querySelector<HTMLElement>("[data-menu-hp-widget]")!;
        const hpRingEl = container.querySelector<SVGCircleElement>("[data-menu-hp-ring]")!;
        const hpValueEl = container.querySelector<HTMLElement>("[data-menu-hp-value]")!;
        const hpStatusEl = container.querySelector<HTMLElement>("[data-menu-hp-status]")!;
        const buffToggleBtn = container.querySelector<HTMLButtonElement>("[data-menu-buff-toggle]")!;
        const buffCountEl = container.querySelector<HTMLElement>("[data-menu-buff-count]")!;
        const buffBodyEl = container.querySelector<HTMLElement>("[data-menu-buff-body]")!;
        const buffListEl = container.querySelector<HTMLElement>("[data-menu-buff-list]")!;
        const buffEmptyEl = container.querySelector<HTMLElement>("[data-menu-buff-empty]")!;
        const buffSickNoteEl = container.querySelector<HTMLElement>("[data-menu-buff-sick-note]")!;
        const coinsEl = container.querySelector<HTMLElement>("[data-menu-coins]")!;
        const packsEl = container.querySelector<HTMLElement>("[data-menu-packs]")!;
        const tankSwitchBtn = container.querySelector<HTMLButtonElement>("[data-menu-tank-switch]")!;
        const tankNameEl = container.querySelector<HTMLElement>("[data-menu-tank-name]")!;
        const topTankEl = container.querySelector<HTMLElement>("[data-menu-top-tank]")!;
        const waterPillEl = container.querySelector<HTMLElement>("[data-menu-water-pill]")!;
        const waterQualityEl = container.querySelector<HTMLElement>("[data-menu-water-quality]")!;
        const careAlertBtn = container.querySelector<HTMLButtonElement>("[data-menu-care-alert]")!;
        const careTextEl = container.querySelector<HTMLElement>("[data-menu-care-text]")!;
        const topPackBtn = container.querySelector<HTMLButtonElement>("[data-menu-top-pack]")!;
        const settingsBtn = container.querySelector<HTMLButtonElement>("[data-menu-settings]")!;
        const emptyTankEl = container.querySelector<HTMLElement>("[data-menu-empty-tank]")!;
        const emptyTextEl = container.querySelector<HTMLElement>("[data-menu-empty-text]")!;
        const emptyActionBtn = container.querySelector<HTMLButtonElement>("[data-menu-empty-action]")!;
        const navTankBadge = container.querySelector<HTMLElement>("[data-menu-nav-tank]")!;
        const encyCountBadge = container.querySelector<HTMLElement>("[data-menu-ency-count]")!;
        const canvas = container.querySelector<HTMLCanvasElement>("[data-menu-aquarium-canvas]")!;

        const encyclopediaBtn = container.querySelector<HTMLButtonElement>("[data-menu-open-encyclopedia]")!;

        const settingsModal = container.querySelector<HTMLElement>("[data-menu-settings-modal]")!;
        const settingsCloseBtn = container.querySelector<HTMLButtonElement>("[data-menu-settings-close]")!;
        const settingsMuteBtn = container.querySelector<HTMLButtonElement>("[data-menu-settings-mute]")!;
        const volumeSlider = container.querySelector<HTMLInputElement>("[data-menu-volume-slider]")!;
        const volumeLabel = container.querySelector<HTMLElement>("[data-menu-volume-label]")!;
        const volumeTestBtn = container.querySelector<HTMLButtonElement>("[data-menu-volume-test]")!;
        const speedDownBtn = container.querySelector<HTMLButtonElement>("[data-menu-speed-down]")!;
        const speedUpBtn = container.querySelector<HTMLButtonElement>("[data-menu-speed-up]")!;
        const speedValueEl = container.querySelector<HTMLButtonElement>("[data-menu-speed-value]")!;
        const speedInputEl = container.querySelector<HTMLInputElement>("[data-menu-speed-input]")!;
        const dataSummaryEl = container.querySelector<HTMLElement>("[data-menu-data-summary]")!;
        const deleteInitialBox = container.querySelector<HTMLElement>("[data-menu-delete-initial]")!;
        const deleteRequestBtn = container.querySelector<HTMLButtonElement>("[data-menu-delete-request]")!;
        const deleteConfirmBox = container.querySelector<HTMLElement>("[data-menu-delete-confirm]")!;
        const deleteCancelBtn = container.querySelector<HTMLButtonElement>("[data-menu-delete-cancel]")!;
        const deleteExecuteBtn = container.querySelector<HTMLButtonElement>("[data-menu-delete-execute]")!;
        const settingsStatusEl = container.querySelector<HTMLElement>("[data-menu-settings-status]")!;

        const infoModal = container.querySelector<HTMLElement>("[data-menu-info-modal]")!;
        const infoTitleEl = container.querySelector<HTMLElement>("[data-menu-info-title]")!;
        const infoBodyEl = container.querySelector<HTMLElement>("[data-menu-info-body]")!;
        const infoCloseBtn = container.querySelector<HTMLButtonElement>("[data-menu-info-close]")!;

        const events = new AbortController();
        const { signal } = events;

        const ambientBackdrop = createAmbientBackdrop(ambientCanvas);
        const context = canvas.getContext("2d");
        const renderer = context ? new AquariumRenderer(context) : undefined;
        const bgm = new MenuAquariumBgm(getMasterVolume(), getSelectedAquarium().habitat);
        let previewAudioCtx: AudioContext | null = null;
        let lastInfoTrigger: HTMLElement | null = null;
        let activeInfoKind: "encyclopedia" | "detail" | null = null;
        let activeDetailFish: Fish | null = null;
        let activeDetailForm: EncyclopediaForm = "base";
        let detailFromEncyclopedia = false;
        let encyPackFilter: PackId | "all" = "all";
        let encyRarityFilter: Rarity | "all" = "all";
        let encyOwnedOnly = false;

        hpRingEl.style.strokeDasharray = `${HP_RING_CIRCUMFERENCE}`;

        const updateTankHpUi = (): void => {
            const fishBuffs = aquariumView.computeActiveFishBuffs();
            const maxTankHp = Math.max(50, Math.round(100 * (1 + fishBuffs.habitatHp)));
            const regenRate = getTankRegenRatePerSec(fishBuffs.habitatRegeneration);
            const hp = getCurrentTankHp(maxTankHp, fishBuffs.habitatRegeneration);
            const ratio = maxTankHp > 0 ? Math.max(0, Math.min(1, hp / maxTankHp)) : 0;
            const pct = ratio * 100;
            const rounded = Math.floor(hp);
            const isFull = hp >= maxTankHp - 0.05;

            hpRingEl.style.strokeDashoffset = `${HP_RING_CIRCUMFERENCE * (1 - ratio)}`;
            hpValueEl.textContent = `${rounded} / ${maxTankHp}`;
            hpWidgetEl.classList.toggle("is-low", pct <= 25);
            hpWidgetEl.classList.toggle("is-recovering", !isFull);
            hpStatusEl.textContent = isFull ? "MAX" : `回復 +${regenRate.toFixed(1)}/秒`;
        };

        const hpTimer = window.setInterval(updateTankHpUi, HP_REFRESH_INTERVAL_MS);

        dispose = () => {
            events.abort();
            window.clearInterval(hpTimer);
            bgm.dispose();
            ambientBackdrop?.stop();
            renderer?.stop();
            if (previewAudioCtx) {
                void previewAudioCtx.close().catch(() => {});
                previewAudioCtx = null;
            }
        };

        const playTestTone = (volumePercent: number): void => {
            if (volumePercent <= 0) return;
            const AudioCtx =
                window.AudioContext ||
                (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!AudioCtx) return;

            if (!previewAudioCtx) {
                previewAudioCtx = new AudioCtx();
            }
            if (previewAudioCtx.state === "suspended") {
                void previewAudioCtx.resume();
            }

            const now = previewAudioCtx.currentTime;
            const gainScale = (volumePercent / 100) * 0.28;
            const notes = [587.33, 880];

            notes.forEach((freq, idx) => {
                if (!previewAudioCtx) return;
                const osc = previewAudioCtx.createOscillator();
                const gain = previewAudioCtx.createGain();
                const start = now + idx * 0.08;
                osc.type = "triangle";
                osc.frequency.setValueAtTime(freq, start);
                gain.gain.setValueAtTime(0.0001, start);
                gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainScale), start + 0.015);
                gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
                osc.connect(gain);
                gain.connect(previewAudioCtx.destination);
                osc.start(start);
                osc.stop(start + 0.24);
            });
        };

        let previewAquariumId: string | undefined;

        const updateCareAlert = (): void => {
            const fishInTank = aquariumView.getAllStockedFish();
            const sickCount = fishInTank.filter((fish) => fish.isSick).length;
            const weakCount = fishInTank.filter((fish) => isFishWeakened(fish)).length;
            careAlertBtn.hidden = weakCount === 0;
            if (sickCount > 0) {
                careTextEl.textContent = `病気 ${sickCount}匹`;
            } else if (weakCount > 0) {
                careTextEl.textContent = `要お世話 ${weakCount}匹`;
            }
        };

        const renderHeaderStats = (): void => {
            const totalCoins = getCoins();
            const totalPacks = getTotalUnopenedPacks();
            const discoveredCount = countDiscoveredCards();
            const aquariums = aquariumView.getAquariums();
            const stockedCount = aquariums.reduce((total, tank) => total + tank.count, 0);
            const capacity = aquariums.reduce((total, tank) => total + tank.capacity, 0);
            const tank = getSelectedAquarium();
            const { waterQuality } = tank;
            const tankLabel = `${HABITAT_LABELS[tank.habitat]}の水槽`;
            waterQualityEl.textContent = `${waterQualityFormat.format(waterQuality)}%`;
            waterPillEl.classList.toggle("menu-pill--water-low", waterQuality <= LOW_WATER_QUALITY_THRESHOLD);
            coinsEl.textContent = totalCoins.toLocaleString("ja-JP");
            packsEl.textContent = totalPacks.toLocaleString("ja-JP");
            navTankBadge.textContent = `${stockedCount}/${capacity}`;
            tankNameEl.textContent = tankLabel;
            topTankEl.textContent = `${tank.count} / ${tank.capacity}`;
            tankSwitchBtn.setAttribute("aria-label", `${tankLabel}（${tank.count}/${tank.capacity}）・クリックで水槽を切り替え`);
            encyCountBadge.textContent = `${discoveredCount}/${ENCYCLOPEDIA_TOTAL_LABEL}`;
            dataSummaryEl.textContent =
                `コイン: ${totalCoins.toLocaleString("ja-JP")} ! / ` +
                `未開封パック: ${totalPacks.toLocaleString("ja-JP")} / ` +
                `図鑑登録: ${discoveredCount} / ${ENCYCLOPEDIA_TOTAL_LABEL} 種 / ` +
                `飼育中: ${stockedCount} 匹 / ` +
                `${tankLabel}の水質: ${waterQualityFormat.format(waterQuality)} / ${MAX_WATER_QUALITY}`;
            updateCareAlert();
        };

        const syncVolumeUi = (): void => {
            const muted = isSoundMuted();
            const displayVolume = muted ? 0 : getMasterVolumePercent();
            const icon = muted ? "🔇" : displayVolume < 45 ? "🔉" : "🔊";

            settingsMuteBtn.textContent = icon;
            settingsMuteBtn.setAttribute("aria-pressed", String(muted));

            volumeSlider.value = String(displayVolume);
            volumeSlider.style.setProperty("--vol", `${displayVolume}%`);
            volumeLabel.textContent = muted ? "ミュート (0%)" : `${displayVolume}%`;
            bgm.setVolume(getMasterVolume());
        };

        const applyVolume = (nextVolume: number): void => {
            setMasterVolumePercent(nextVolume);
            syncVolumeUi();
        };

        const toggleMute = (): void => {
            setSoundMuted(!isSoundMuted());
            syncVolumeUi();
        };

        const syncSpeedUi = (): void => {
            const speed = getNoteSpeed();
            speedValueEl.textContent = `${speed.toFixed(1)}x`;
            speedDownBtn.disabled = speed <= MIN_NOTE_SPEED;
            speedUpBtn.disabled = speed >= MAX_NOTE_SPEED;
        };

        const openSpeedInput = (): void => {
            speedInputEl.value = getNoteSpeed().toFixed(1);
            speedValueEl.hidden = true;
            speedInputEl.hidden = false;
            speedInputEl.focus();
            speedInputEl.select();
        };

        const commitSpeedInput = (apply: boolean): void => {
            if (speedInputEl.hidden) return;
            if (apply) {
                const normalized = speedInputEl.value
                    .trim()
                    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
                    .replace(/[．。]/g, ".")
                    .replace(/x$/i, "");
                const parsed = Number.parseFloat(normalized);
                if (Number.isFinite(parsed)) {
                    setNoteSpeed(parsed);
                }
            }
            speedInputEl.hidden = true;
            speedValueEl.hidden = false;
            syncSpeedUi();
        };

        const resetDeleteConfirmation = (): void => {
            deleteInitialBox.hidden = false;
            deleteConfirmBox.hidden = true;
        };

        const openSettings = (): void => {
            infoModal.hidden = true;
            activeInfoKind = null;
            activeDetailFish = null;
            detailFromEncyclopedia = false;
            renderHeaderStats();
            syncVolumeUi();
            syncSpeedUi();
            resetDeleteConfirmation();
            settingsStatusEl.textContent = "";
            settingsModal.hidden = false;
            settingsCloseBtn.focus();
        };

        const closeSettings = (): void => {
            if (settingsModal.hidden) return;
            commitSpeedInput(false);
            settingsModal.hidden = true;
            resetDeleteConfirmation();
            settingsBtn.focus();
        };

        const openInfoModal = (
            title: string,
            trigger: HTMLElement | null,
            kind: "encyclopedia" | "detail",
            buildContent: (body: HTMLElement) => void,
        ): void => {
            const wasClosed = infoModal.hidden;
            settingsModal.hidden = true;
            lastInfoTrigger = trigger;
            activeInfoKind = kind;
            infoTitleEl.textContent = title;
            infoBodyEl.replaceChildren();
            buildContent(infoBodyEl);
            infoModal.hidden = false;
            if (wasClosed) infoCloseBtn.focus();
        };

        const closeInfoModal = (): void => {
            if (infoModal.hidden) return;
            infoModal.hidden = true;
            activeInfoKind = null;
            activeDetailFish = null;
            detailFromEncyclopedia = false;
            lastInfoTrigger?.focus();
            lastInfoTrigger = null;
        };

        const openFishDetail = (
            fish: Fish,
            trigger: HTMLElement | null,
            fromEncyclopedia = false,
            displayForm: EncyclopediaForm = fish instanceof SuperFish && fish.isEvolved ? "evolved" : "base",
        ): void => {
            activeDetailFish = fish;
            activeDetailForm = displayForm;
            detailFromEncyclopedia = fromEncyclopedia;
            const isViewingPreEvolution = fish instanceof SuperFish && fish.isEvolved && displayForm === "base";
            openInfoModal(fish.name, trigger, "detail", (body) => {
                if (fromEncyclopedia) {
                    const backRow = document.createElement("div");
                    backRow.className = "menu-detail-nav";
                    const backBtn = document.createElement("button");
                    backBtn.type = "button";
                    backBtn.className = "menu-mini-btn";
                    backBtn.textContent = "← 図鑑に戻る";
                    backBtn.addEventListener(
                        "click",
                        () => {
                            activeDetailFish = null;
                            detailFromEncyclopedia = false;
                            openInfoModal("図鑑", trigger, "encyclopedia", buildEncyclopedia);
                        },
                        { signal },
                    );
                    backRow.append(backBtn);
                    body.append(backRow);
                }

                const detail = document.createElement("div");
                detail.className = "menu-fish-detail";

                const cardHtml = withEncyclopediaForm(fish, displayForm, () =>
                    renderFishCardHtml(fish, "menu-detail-card"),
                );
                const cardWrap = document.createElement("div");
                cardWrap.innerHTML = `
                    <div class="card-tilt menu-detail-tilt">
                        ${cardHtml}
                        <div class="card-tilt__shine"></div>
                    </div>
                `;
                const tiltCard = cardWrap.querySelector<HTMLElement>(".card-tilt");
                if (tiltCard) attachCardTilt(tiltCard);

                const info = document.createElement("div");
                info.className = "menu-fish-detail-info";

                const dl = document.createElement("dl");
                dl.className = "menu-detail-dl fish-effect-lines";

                const addRow = (label: string, value: string, warning = false): void => {
                    const row = document.createElement("div");
                    const dt = document.createElement("dt");
                    const dd = document.createElement("dd");
                    dt.textContent = label;
                    dd.textContent = value;
                    if (warning) dd.classList.add("is-warning");
                    row.append(dt, dd);
                    dl.append(row);
                };

                const record = findFishRecord(fish);
                const stockedAquariumId = record ? aquariumView.getFishAquarium(record.id) : undefined;
                const stockedTank = stockedAquariumId ? aquariumView.getAquariumInfo(stockedAquariumId) : undefined;
                const stockingLabel = stockedTank
                    ? `${HABITAT_LABELS[stockedTank.habitat]}の水槽で飼育中`
                    : aquariumView.getAllStockedFish().includes(fish)
                        ? "飼育中"
                        : "未配置";

                const { displayRarity, effectiveEffects, hasNegativeBuff } = withEncyclopediaForm(fish, displayForm, () => {
                    const values = fish.currentBuff.map((buff) => ({
                        label: BUFF_LABELS[buff.type],
                        value: getFishBuffValue(fish, buff),
                    }));
                    return {
                        displayRarity: fish.currentRarity,
                        effectiveEffects: values
                            .map(({ label, value }) => `${label} ${formatFishBuffValue(value)}`)
                            .join("\n"),
                        hasNegativeBuff: values.some(({ value }) => value < 0),
                    };
                });

                if (record?.packName) {
                    addRow("収録パック", record.packName);
                }
                addRow("レアリティ", displayRarity);
                addRow("レベル", `Lv.${fish.level}`);
                addRow("生息環境", HABITAT_LABELS[fish.habitat]);
                addRow("飼育状態", stockingLabel);
                addRow("HP", `${fish.hp} / ${fish.maxHp}`, fish.hp <= fish.maxHp * LOW_VITAL_RATIO);
                addRow("満腹度", `${fish.hunger} / ${fish.maxHunger}`, fish.hunger <= fish.maxHunger * LOW_VITAL_RATIO);
                addRow("体調", fish.isSick ? `病気（各効果の基礎値 ${formatFishBuffValue(-SICKNESS_BUFF_PENALTY)}）` : "元気", fish.isSick);
                addRow(
                    isViewingPreEvolution ? "進化前効果" : "現在効果",
                    effectiveEffects || "なし",
                    fish.isSick || hasNegativeBuff,
                );

                if (fish instanceof SuperFish) {
                    const { requiredLevel, requiredPlayCount } = fish.evolution;
                    const evolutionText = fish.isEvolved
                        ? isViewingPreEvolution
                            ? "!R 進化済み（現在は !R 効果が発動）"
                            : "!R 進化済み"
                        : fish.canEvolve
                            ? "進化可能！（アクアリウムで進化）"
                            : `Lv.${fish.level}/${requiredLevel} ・ 音ゲー ${fish.playCount}/${requiredPlayCount}回`;
                    addRow("進化条件", evolutionText);
                }

                info.append(dl);
                detail.append(cardWrap, info);
                body.append(detail);
            });
        };

        const renderEncyclopediaBuffs = (buffPills: HTMLElement): void => {
            const activeBuffs = aquariumView.computeActiveFishBuffs();
            buffPills.replaceChildren();
            for (const type of BUFF_TYPES) {
                const value = activeBuffs[type];
                if (Math.abs(value) <= 1e-9) continue;
                const pill = document.createElement("span");
                pill.className = value < 0 ? "menu-buff-pill menu-buff-pill--negative" : "menu-buff-pill";
                pill.textContent = `水槽バフ: ${BUFF_LABELS[type]} ${formatFishBuffValue(value)}`;
                buffPills.append(pill);
            }
            buffPills.hidden = buffPills.childElementCount === 0;
        };

        const buildEncyclopedia = (body: HTMLElement): void => {
            const allEntries = getAllEncyclopediaEntries();
            const discoveredCount = allEntries.filter(isEncyclopediaEntryDiscovered).length;

            const lead = document.createElement("p");
            lead.className = "menu-info-lead";
            body.append(lead);

            const buffPills = document.createElement("div");
            buffPills.className = "menu-buff-summary-list";
            renderEncyclopediaBuffs(buffPills);
            body.append(buffPills);

            const filtersWrap = document.createElement("div");
            filtersWrap.className = "menu-ency-filters";

            const packRow = document.createElement("div");
            packRow.className = "menu-ency-filter-row";
            packRow.setAttribute("role", "group");
            packRow.setAttribute("aria-label", "パック絞り込み");

            const rarityRow = document.createElement("div");
            rarityRow.className = "menu-ency-filter-row";
            rarityRow.setAttribute("role", "group");
            rarityRow.setAttribute("aria-label", "レアリティ・所持絞り込み");

            const grid = document.createElement("div");
            grid.className = "menu-ency-grid";

            const emptyFilterMsg = document.createElement("p");
            emptyFilterMsg.className = "menu-ency-empty";
            emptyFilterMsg.hidden = true;
            emptyFilterMsg.textContent = "条件に一致するカードがありません。";

            const renderFilteredGrid = (): void => {
                const filtered = allEntries.filter((entry) => {
                    if (encyOwnedOnly && !isEncyclopediaEntryDiscovered(entry)) return false;
                    if (encyPackFilter !== "all" && entry.packId !== encyPackFilter) return false;
                    if (encyRarityFilter !== "all" && entry.rarity !== encyRarityFilter) return false;
                    return true;
                });

                const isFiltered = encyOwnedOnly || encyPackFilter !== "all" || encyRarityFilter !== "all";
                lead.textContent = isFiltered
                    ? `発見済みカード: ${discoveredCount} / ${ENCYCLOPEDIA_TOTAL_LABEL} 種（表示中 ${filtered.length} 種）`
                    : `発見済みカード: ${discoveredCount} / ${ENCYCLOPEDIA_TOTAL_LABEL} 種`;

                grid.replaceChildren();
                emptyFilterMsg.hidden = filtered.length > 0;

                for (const entry of filtered) {
                    const { fish, form, rarity } = entry;
                    const discovered = isEncyclopediaEntryDiscovered(entry);

                    if (discovered) {
                        const slot = document.createElement("button");
                        slot.type = "button";
                        slot.className = form === "evolved"
                            ? "menu-ency-slot menu-ency-slot--owned menu-ency-slot--evolved"
                            : "menu-ency-slot menu-ency-slot--owned";
                        slot.innerHTML = withEncyclopediaForm(fish, form, () =>
                            renderFishCardHtml(fish, "menu-ency-card"),
                        );
                        const meta = document.createElement("span");
                        meta.className = "menu-ency-meta";
                        meta.textContent =
                            form === "base" && fish instanceof SuperFish && fish.canEvolve
                                ? `Lv.${fish.level} ・ 進化可能!`
                                : `Lv.${fish.level} ・ ${rarity}`;
                        slot.append(meta);
                        slot.addEventListener("click", () => openFishDetail(fish, encyclopediaBtn, true, form), { signal });
                        grid.append(slot);
                    } else {
                        const slot = document.createElement("div");
                        slot.className = form === "evolved"
                            ? "menu-ency-slot menu-ency-slot--evolved-locked"
                            : "menu-ency-slot";

                        const locked = document.createElement("div");
                        locked.className = form === "evolved"
                            ? "menu-ency-locked menu-ency-locked--evolved"
                            : "menu-ency-locked";
                        locked.textContent = form === "evolved" ? "！" : "？";

                        const rarityEl = document.createElement("span");
                        rarityEl.className = "menu-ency-locked-rarity";
                        rarityEl.textContent = `${HABITAT_LABELS[fish.habitat]} ・ ${rarity}`;
                        locked.append(rarityEl);

                        const meta = document.createElement("span");
                        meta.className = "menu-ency-meta";
                        meta.textContent =
                            form === "evolved"
                                ? fish instanceof SuperFish && fish.canEvolve
                                    ? "進化可能!"
                                    : "未進化"
                                : "未所持";

                        slot.append(locked, meta);
                        grid.append(slot);
                    }
                }
            };

            const createFilterChip = (label: string, pressed: boolean, onClick: () => void): HTMLButtonElement => {
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "menu-ency-chip";
                btn.textContent = label;
                btn.setAttribute("aria-pressed", String(pressed));
                btn.addEventListener("click", onClick, { signal });
                return btn;
            };

            const packButtons: Array<{ value: PackId | "all"; btn: HTMLButtonElement }> = [];
            const syncPackButtons = (): void => {
                for (const item of packButtons) {
                    item.btn.setAttribute("aria-pressed", String(item.value === encyPackFilter));
                }
            };

            const allPackBtn = createFilterChip("全パック", encyPackFilter === "all", () => {
                encyPackFilter = "all";
                syncPackButtons();
                renderFilteredGrid();
            });
            packButtons.push({ value: "all", btn: allPackBtn });
            packRow.append(allPackBtn);

            for (const pack of PACK_DEFS) {
                const btn = createFilterChip(pack.packName, encyPackFilter === pack.packId, () => {
                    encyPackFilter = pack.packId;
                    syncPackButtons();
                    renderFilteredGrid();
                });
                packButtons.push({ value: pack.packId, btn });
                packRow.append(btn);
            }

            const ownedToggleBtn = createFilterChip("所持のみ", encyOwnedOnly, () => {
                encyOwnedOnly = !encyOwnedOnly;
                ownedToggleBtn.setAttribute("aria-pressed", String(encyOwnedOnly));
                renderFilteredGrid();
            });
            ownedToggleBtn.classList.add("menu-ency-chip--accent");
            rarityRow.append(ownedToggleBtn);

            const rarityButtons: Array<{ value: Rarity | "all"; btn: HTMLButtonElement }> = [];
            const syncRarityButtons = (): void => {
                for (const item of rarityButtons) {
                    item.btn.setAttribute("aria-pressed", String(item.value === encyRarityFilter));
                }
            };

            const allRarityBtn = createFilterChip("全レア", encyRarityFilter === "all", () => {
                encyRarityFilter = "all";
                syncRarityButtons();
                renderFilteredGrid();
            });
            rarityButtons.push({ value: "all", btn: allRarityBtn });
            rarityRow.append(allRarityBtn);

            for (const rarity of RARITY_FILTERS) {
                const btn = createFilterChip(rarity, encyRarityFilter === rarity, () => {
                    encyRarityFilter = encyRarityFilter === rarity ? "all" : rarity;
                    syncRarityButtons();
                    renderFilteredGrid();
                });
                rarityButtons.push({ value: rarity, btn });
                rarityRow.append(btn);
            }

            filtersWrap.append(packRow, rarityRow);
            body.append(filtersWrap, emptyFilterMsg, grid);
            renderFilteredGrid();
        };

        const renderActiveBuffsPanel = (): void => {
            const fishInTank = aquariumView.getAllStockedFish();
            const activeBuffs = aquariumView.computeActiveFishBuffs();
            const items: HTMLLIElement[] = [];

            for (const type of BUFF_TYPES) {
                const rawValue = activeBuffs[type];
                if (Math.abs(rawValue) <= 1e-9) continue;

                const li = document.createElement("li");
                li.className = rawValue < 0
                    ? "menu-buff-panel-item menu-buff-panel-item--negative"
                    : "menu-buff-panel-item";

                const name = document.createElement("span");
                name.className = "menu-buff-panel-name";
                name.textContent = BUFF_LABELS[type];

                const val = document.createElement("span");
                val.className = "menu-buff-panel-val";
                val.textContent = formatFishBuffValue(rawValue);

                li.append(name, val);
                items.push(li);
            }

            buffListEl.replaceChildren(...items);
            buffCountEl.textContent = `${items.length}`;
            buffEmptyEl.hidden = items.length > 0;
            if (items.length === 0) {
                buffEmptyEl.textContent = fishInTank.length === 0
                    ? "魚を水槽に入れると効果が発動します"
                    : "発動中のバフはありません";
            }
            buffSickNoteEl.hidden = !fishInTank.some((fish) => fish.isSick);
            if (!buffSickNoteEl.hidden) {
                buffSickNoteEl.textContent = `※ 病気の魚は各効果の基礎値に ${formatFishBuffValue(-SICKNESS_BUFF_PENALTY)} の補正`;
            }
        };

        const renderAquariumPreview = (): void => {
            const { id, habitat } = getSelectedAquarium();
            if (previewAquariumId !== id) renderer?.clearFish();
            previewAquariumId = id;
            menu.dataset.habitat = habitat;
            ambientBackdrop?.setHabitat(habitat);
            renderer?.setHabitat(habitat);
            bgm.setHabitat(habitat);
            const fishInTank = aquariumView.getFishInAquarium(id);
            const tankLabel = `${HABITAT_LABELS[habitat]}の水槽`;
            canvas.setAttribute("aria-label", tankLabel);
            emptyTextEl.textContent = `${tankLabel}にまだ魚がいません`;
            emptyTankEl.hidden = fishInTank.length > 0;
            renderer?.setFish(fishInTank);
            renderActiveBuffsPanel();
            updateTankHpUi();
        };

        tankSwitchBtn.addEventListener(
            "click",
            () => {
                const aquariums = aquariumView.getAquariums();
                if (aquariums.length < 2) return;
                const currentId = getSelectedAquarium().id;
                const currentIndex = aquariums.findIndex((tank) => tank.id === currentId);
                const nextTank = aquariums[(currentIndex + 1 + aquariums.length) % aquariums.length];
                if (!nextTank || !selectAquarium(nextTank.id)) return;
                renderHeaderStats();
                renderAquariumPreview();
            },
            { signal },
        );

        aquariumFishEvents.addEventListener("stocking-updated", () => {
            renderHeaderStats();
            renderAquariumPreview();
        }, { signal });

        aquariumFishEvents.addEventListener(
            "fish-died",
            () => {
                renderer?.animateDeaths();
                renderHeaderStats();
                renderAquariumPreview();
                if (!infoModal.hidden) {
                    if (activeInfoKind === "detail" && !activeDetailFish?.isOwned) {
                        closeInfoModal();
                    } else if (activeInfoKind === "encyclopedia") {
                        openInfoModal("図鑑", lastInfoTrigger, "encyclopedia", buildEncyclopedia);
                    }
                }
            },
            { signal },
        );

        aquariumFishEvents.addEventListener(
            "care-updated",
            () => {
                renderHeaderStats();
                renderActiveBuffsPanel();
                updateTankHpUi();
                if (!infoModal.hidden) {
                    if (activeInfoKind === "detail" && activeDetailFish?.isOwned) {
                        openFishDetail(activeDetailFish, lastInfoTrigger, detailFromEncyclopedia, activeDetailForm);
                    } else if (activeInfoKind === "encyclopedia") {
                        const buffPills = infoBodyEl.querySelector<HTMLElement>(".menu-buff-summary-list");
                        if (buffPills) renderEncyclopediaBuffs(buffPills);
                    }
                }
            },
            { signal },
        );

        canvas.addEventListener(
            "click",
            (event) => {
                const bounds = canvas.getBoundingClientRect();
                const x = event.clientX - bounds.left;
                const y = event.clientY - bounds.top;
                const fish = renderer?.getFishAt(x, y);
                if (fish) {
                    openFishDetail(fish, null, false);
                    return;
                }
                ambientBackdrop?.addRipple(event.clientX, event.clientY);
                renderer?.attractFish(x, y);
            },
            { signal },
        );

        settingsBtn.addEventListener("click", openSettings, { signal });
        settingsCloseBtn.addEventListener("click", closeSettings, { signal });
        settingsMuteBtn.addEventListener("click", toggleMute, { signal });

        settingsModal.addEventListener(
            "click",
            (event) => {
                if (event.target === settingsModal) closeSettings();
            },
            { signal },
        );

        infoCloseBtn.addEventListener("click", closeInfoModal, { signal });
        infoModal.addEventListener(
            "click",
            (event) => {
                if (event.target === infoModal) closeInfoModal();
            },
            { signal },
        );

        window.addEventListener(
            "keydown",
            (event) => {
                if (event.key !== "Escape") return;
                if (!speedInputEl.hidden) {
                    commitSpeedInput(false);
                    speedValueEl.focus();
                    return;
                }
                if (!settingsModal.hidden) closeSettings();
                if (!infoModal.hidden) closeInfoModal();
            },
            { signal },
        );

        encyclopediaBtn.addEventListener(
            "click",
            () => {
                activeDetailFish = null;
                openInfoModal("図鑑", encyclopediaBtn, "encyclopedia", buildEncyclopedia);
            },
            { signal },
        );

        careAlertBtn.addEventListener(
            "click",
            () => {
                const current = getSelectedAquarium();
                const aquariums = aquariumView.getAquariums();
                const hasSick = (id: string) => aquariumView.getFishInAquarium(id).some((fish) => fish.isSick);
                const hasWeak = (id: string) => aquariumView.getFishInAquarium(id).some((fish) => isFishWeakened(fish));

                const targetTank = hasSick(current.id)
                    ? current
                    : aquariums.find((tank) => hasSick(tank.id))
                        ?? (hasWeak(current.id) ? current : aquariums.find((tank) => hasWeak(tank.id)));
                if (targetTank && targetTank.id !== current.id) {
                    selectAquarium(targetTank.id);
                }
                changeScene("aquariumScene");
            },
            { signal },
        );

        buffToggleBtn.addEventListener(
            "click",
            () => {
                const expanded = buffToggleBtn.getAttribute("aria-expanded") !== "true";
                buffToggleBtn.setAttribute("aria-expanded", String(expanded));
                buffBodyEl.hidden = !expanded;
            },
            { signal },
        );

        volumeSlider.addEventListener(
            "input",
            () => {
                applyVolume(Number(volumeSlider.value));
            },
            { signal },
        );

        volumeSlider.addEventListener(
            "change",
            () => {
                playTestTone(getMasterVolume() * 100);
            },
            { signal },
        );

        volumeTestBtn.addEventListener(
            "click",
            () => {
                const activeVolume = getMasterVolume() * 100;
                if (activeVolume === 0) {
                    settingsStatusEl.textContent = "ミュート中です。音量を上げるとテスト音が再生されます。";
                    return;
                }
                settingsStatusEl.textContent = "";
                playTestTone(activeVolume);
            },
            { signal },
        );

        speedValueEl.addEventListener("click", openSpeedInput, { signal });
        speedInputEl.addEventListener("blur", () => commitSpeedInput(true), { signal });
        speedInputEl.addEventListener(
            "keydown",
            (event) => {
                if (event.key === "Enter") {
                    event.preventDefault();
                    commitSpeedInput(true);
                    speedValueEl.focus();
                } else if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    commitSpeedInput(false);
                    speedValueEl.focus();
                }
            },
            { signal },
        );

        speedDownBtn.addEventListener(
            "click",
            () => {
                commitSpeedInput(false);
                setNoteSpeed(getNoteSpeed() - 0.1);
                syncSpeedUi();
            },
            { signal },
        );

        speedUpBtn.addEventListener(
            "click",
            () => {
                commitSpeedInput(false);
                setNoteSpeed(getNoteSpeed() + 0.1);
                syncSpeedUi();
            },
            { signal },
        );

        deleteRequestBtn.addEventListener(
            "click",
            () => {
                deleteInitialBox.hidden = true;
                deleteConfirmBox.hidden = false;
                settingsStatusEl.textContent = "";
            },
            { signal },
        );

        deleteCancelBtn.addEventListener(
            "click",
            () => {
                resetDeleteConfirmation();
            },
            { signal },
        );

        deleteExecuteBtn.addEventListener(
            "click",
            () => {
                resetAllSaveData();
                renderHeaderStats();
                renderAquariumPreview();
                resetDeleteConfirmation();
                settingsStatusEl.textContent = "セーブデータを初期化しました。";
            },
            { signal },
        );

        container.querySelector("#GoTitle")?.addEventListener(
            "click",
            () => changeScene("titleScene"),
            { signal },
        );

        container.querySelector("#GoAquarium")?.addEventListener(
            "click",
            () => changeScene("aquariumScene"),
            { signal },
        );

        emptyActionBtn.addEventListener(
            "click",
            () => changeScene("aquariumScene"),
            { signal },
        );

        container.querySelector("#GoRhythmSelect")?.addEventListener(
            "click",
            () => changeScene("rhythmSelectScene"),
            { signal },
        );

        container.querySelector("#GoPack")?.addEventListener(
            "click",
            () => changeScene("packScene"),
            { signal },
        );

        topPackBtn.addEventListener(
            "click",
            () => changeScene("packScene"),
            { signal },
        );

        renderHeaderStats();
        syncVolumeUi();
        syncSpeedUi();
        renderAquariumPreview();
        bgm.start();
    },

    exit(): void {
        dispose?.();
        dispose = undefined;
    },
};

if (import.meta.hot) {
    import.meta.hot.dispose(() => {
        dispose?.();
        dispose = undefined;
    });
}
