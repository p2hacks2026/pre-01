import type { Scene } from "../../SceneChanger/Scene.ts";
import { aquarium, MAX_WATER_QUALITY } from "../../Aquarium/Aquarium.ts";
import {
    computeActiveFishBuffs,
    getFishBuffValue,
    SICKNESS_BUFF_PENALTY,
} from "../../Aquarium/fishEffects.ts";
import { renderFishCardHtml } from "../../cards/cardAssets.ts";
import { cards } from "../../cards/cards.ts";
import { getCoins } from "../../coin/coin.ts";
import type { Fish } from "../../fishData/class/fish.ts";
import { SuperFish } from "../../fishData/class/superFish.ts";
import { BUFF_LABELS, HABITAT_LABELS } from "../../fishData/fishLabels.ts";
import type { BuffType } from "../../fishData/type/buffType.ts";
import { PACK_IDS, PACK_RARITIES } from "../../SaveData/rewards.ts";
import {
    aquariumFishEvents,
    consumeUnopenedPacks,
    getTotalUnopenedPacks,
    getUnopenedPackCount,
    initSaveData,
    removeFishFromAquarium,
    saveRewards,
    spendCoins,
    tickAquariumVitals,
} from "../../SaveDataManager/saveDataManager.ts";
import { AquariumRenderer } from "../aquarium/aquariumRenderer.ts";
import {
    getNoteSpeed,
    isSoundMuted,
    setNoteSpeed,
    setSoundMuted,
} from "../rhythmSelect/songs.ts";
import html from "./index.html?raw";
import "./style.css";

const SETTINGS_STORAGE_KEY = "rhythmFishing_settings_v1";
const SCORE_STORAGE_KEY = "rhythmFishing_highScores_v1";
const LEGACY_INVENTORY_STORAGE_KEY = "rhythmFishing_rewards_v1";
const DEFAULT_VOLUME = 80;
const LOW_VITAL_RATIO = 0.25;
const LOW_WATER_QUALITY_THRESHOLD = 50;

const waterQualityFormat = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 2 });
const buffValueFormat = new Intl.NumberFormat("ja-JP", {
    maximumFractionDigits: 4,
    signDisplay: "exceptZero",
});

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

interface MenuSettings {
    masterVolume: number; // 0..100
}

interface AmbientRipple {
    x: number;
    y: number;
    age: number;
    maxAge: number;
    maxR: number;
}

interface AmbientBubble {
    x: number;
    y: number;
    r: number;
    vy: number;
    wobble: number;
    wobbleAmp: number;
}

interface AmbientMote {
    x: number;
    y: number;
    r: number;
    vx: number;
    vy: number;
    phase: number;
}

interface AmbientBackdropController {
    addRipple(clientX: number, clientY: number): void;
    stop(): void;
}

let dispose: (() => void) | undefined;

function clampVolume(value: number): number {
    if (!Number.isFinite(value)) return DEFAULT_VOLUME;
    return Math.max(0, Math.min(100, Math.round(value)));
}

function loadSettings(): MenuSettings {
    try {
        const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw) as Partial<MenuSettings>;
            if (typeof parsed.masterVolume === "number") {
                return { masterVolume: clampVolume(parsed.masterVolume) };
            }
        }
    } catch {
        // Ignore storage errors
    }
    return { masterVolume: DEFAULT_VOLUME };
}

function saveSettings(settings: MenuSettings): void {
    try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
        // Ignore storage quota errors
    }
}

export function getMasterVolume(): number {
    if (isSoundMuted()) return 0;
    return loadSettings().masterVolume / 100;
}

function getAllRegisteredFish(): Fish[] {
    const list: Fish[] = [];
    for (const pack of Object.values(cards)) {
        for (const fish of Object.values(pack ?? {})) {
            if (fish) list.push(fish);
        }
    }
    return list;
}

function countOwnedCards(): number {
    return getAllRegisteredFish().filter((fish) => fish.isOwned).length;
}

function isFishWeakened(fish: Fish): boolean {
    return (
        fish.isSick ||
        fish.hunger <= fish.maxHunger * LOW_VITAL_RATIO ||
        fish.hp <= fish.maxHp * LOW_VITAL_RATIO
    );
}

function resetAllSaveData(): void {
    initSaveData();

    const currentCoins = getCoins();
    if (currentCoins > 0) {
        spendCoins(currentCoins);
    }

    for (const packId of PACK_IDS) {
        for (const rarity of PACK_RARITIES) {
            const count = getUnopenedPackCount(packId, rarity);
            if (count > 0) {
                consumeUnopenedPacks(packId, rarity, count);
            }
        }
    }

    for (const id of aquarium.getFishIds()) {
        removeFishFromAquarium(id);
    }
    aquarium.restoreWaterQuality();

    for (const pack of Object.values(cards)) {
        for (const fish of Object.values(pack ?? {})) {
            if (!fish) continue;
            fish.restoreVitals({});
            fish.level = 0;
            if (fish instanceof SuperFish) {
                fish.playCount = 0;
                fish.restoreEvolution(false);
            }
        }
    }

    saveRewards();

    try {
        localStorage.removeItem(SCORE_STORAGE_KEY);
        localStorage.removeItem(LEGACY_INVENTORY_STORAGE_KEY);
    } catch {
        // Ignore storage errors
    }
}

/**
 * Renders the luminous underwater atmosphere matching the AQUA NOTE title screen
 * ("光満ちる水槽" palette: Snell's window, surface caustics, diagonal god rays,
 * swaying water plants, glass sheen, floating motes, rising bubbles, click ripples).
 */
function createAmbientBackdrop(canvas: HTMLCanvasElement): AmbientBackdropController | undefined {
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    let width = 0;
    let height = 0;
    let rafId = 0;
    let lastTime = performance.now();
    let elapsedTotal = 0;

    const ripples: AmbientRipple[] = [];
    const bubbles: AmbientBubble[] = Array.from({ length: 22 }, () => ({
        x: Math.random(),
        y: Math.random(),
        r: 1.4 + Math.random() * 3.8,
        vy: 0.02 + Math.random() * 0.04,
        wobble: Math.random() * Math.PI * 2,
        wobbleAmp: 0.002 + Math.random() * 0.005,
    }));
    const motes: AmbientMote[] = Array.from({ length: 34 }, () => ({
        x: Math.random(),
        y: Math.random(),
        r: 0.9 + Math.random() * 2.1,
        vx: (Math.random() - 0.5) * 0.008,
        vy: -0.003 - Math.random() * 0.007,
        phase: Math.random() * Math.PI * 2,
    }));

    const resize = (): void => {
        const rect = canvas.getBoundingClientRect();
        width = Math.max(1, rect.width);
        height = Math.max(1, rect.height);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    resizeObserver?.observe(canvas);

    const renderFrame = (now: number): void => {
        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;
        elapsedTotal += dt;
        const t = elapsedTotal;

        // 1. Luminous tank water gradient (same palette as title's "tank" stage)
        const waterGrad = ctx.createLinearGradient(0, 0, 0, height);
        waterGrad.addColorStop(0, "#2b9eb3");
        waterGrad.addColorStop(0.45, "#14617a");
        waterGrad.addColorStop(1, "#093145");
        ctx.fillStyle = waterGrad;
        ctx.fillRect(0, 0, width, height);

        // 2. Snell's window glow, surface caustic ribbons, and diagonal volumetric god rays
        const sunOriginX = width * 0.62;
        const surfaceGlow = ctx.createRadialGradient(
            sunOriginX,
            -height * 0.08,
            10,
            sunOriginX,
            height * 0.04,
            width * 0.65,
        );
        surfaceGlow.addColorStop(0, "rgba(240, 253, 255, 0.9)");
        surfaceGlow.addColorStop(0.35, "rgba(255, 251, 235, 0.17)");
        surfaceGlow.addColorStop(1, "rgba(0, 0, 0, 0)");

        ctx.save();
        ctx.globalCompositeOperation = "screen";
        ctx.fillStyle = surfaceGlow;
        ctx.fillRect(0, 0, width, height * 0.65);

        for (let r = 0; r < 3; r++) {
            ctx.beginPath();
            const yBase = height * (0.024 + r * 0.025);
            ctx.moveTo(0, 0);
            for (let x = 0; x <= width + 16; x += 16) {
                const wave =
                    Math.sin(x * 0.015 + t * (1.2 + r * 0.35) + r * 2) * (5 + r * 2) +
                    Math.cos(x * 0.028 - t * 0.9) * 3;
                ctx.lineTo(x, yBase + wave);
            }
            ctx.lineTo(width, 0);
            ctx.closePath();
            ctx.fillStyle = "rgba(240, 253, 255, 0.92)";
            ctx.globalAlpha = (0.27 - r * 0.08) * 1.05;
            ctx.fill();
        }

        const rayCount = 7;
        for (let i = 0; i < rayCount; i++) {
            const frac = i / (rayCount - 1);
            const topX = width * (0.14 + frac * 0.78) + Math.sin(t * 0.42 + i * 1.3) * 20;
            const spreadAngle = (frac - 0.52) * 0.48 - 0.16;
            const topW = width * (0.028 + (i % 3) * 0.015);
            const botW = topW * (2.6 + (i % 2) * 0.9);
            const rayLen = height * (0.78 + (i % 3) * 0.14);
            const botX = topX + Math.sin(spreadAngle) * rayLen;

            const shimmer = 0.55 + 0.45 * Math.sin(t * 0.75 + i * 1.9);
            const rayGrad = ctx.createLinearGradient(topX, 0, botX, rayLen);
            rayGrad.addColorStop(0, i % 2 === 0 ? "rgba(255, 251, 235, 0.17)" : "rgba(207, 250, 254, 0.19)");
            rayGrad.addColorStop(0.55, "rgba(207, 250, 254, 0.15)");
            rayGrad.addColorStop(1, "rgba(255, 255, 255, 0)");

            ctx.fillStyle = rayGrad;
            ctx.globalAlpha = shimmer * 1.05;
            ctx.beginPath();
            ctx.moveTo(topX - topW * 0.5, -10);
            ctx.lineTo(topX + topW * 0.5, -10);
            ctx.lineTo(botX + botW * 0.5, rayLen);
            ctx.lineTo(botX - botW * 0.5, rayLen);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();

        // 3. Soft tank floor contour, swaying aquatic plants, and glass sheen
        ctx.save();
        ctx.fillStyle = "#0b384c";
        ctx.globalAlpha = 0.58;
        ctx.beginPath();
        ctx.moveTo(0, height);
        ctx.quadraticCurveTo(width * 0.48, height * 0.92, width, height * 0.96);
        ctx.lineTo(width, height);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "#0d4a5e";
        ctx.lineWidth = Math.max(2.5, width * 0.003);
        ctx.lineCap = "round";
        [0.06, 0.1, 0.84, 0.89, 0.94].forEach((px, idx) => {
            const x = px * width;
            const plantH = height * (0.18 + (idx % 3) * 0.07);
            const sway = Math.sin(t * 1.35 + idx * 1.15) * 10;
            ctx.beginPath();
            ctx.moveTo(x, height + 2);
            ctx.quadraticCurveTo(x + sway * 0.4, height - plantH * 0.55, x + sway, height - plantH);
            ctx.stroke();
        });

        ctx.globalCompositeOperation = "screen";
        const glassGrad = ctx.createLinearGradient(width * 0.86, 0, width * 0.96, height);
        glassGrad.addColorStop(0, "rgba(255, 255, 255, 0.09)");
        glassGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.02)");
        glassGrad.addColorStop(1, "rgba(255, 255, 255, 0.07)");
        ctx.fillStyle = glassGrad;
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.moveTo(width * 0.88, 0);
        ctx.lineTo(width * 0.93, 0);
        ctx.lineTo(width * 0.84, height);
        ctx.lineTo(width * 0.79, height);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // 4. Floating luminous motes
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        for (const mote of motes) {
            mote.x += mote.vx * dt;
            mote.y += mote.vy * dt;
            if (mote.y < -0.02) {
                mote.y = 1.02;
                mote.x = Math.random();
            }
            if (mote.x < -0.02) mote.x = 1.02;
            if (mote.x > 1.02) mote.x = -0.02;

            const pulse = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.8 + mote.phase));
            const mx = mote.x * width;
            const my = mote.y * height;
            ctx.globalAlpha = pulse;
            ctx.fillStyle = mote.phase > Math.PI ? "#fde68a" : "#e0f2fe";
            ctx.beginPath();
            ctx.arc(mx, my, mote.r, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();

        // 5. Rising translucent bubbles
        ctx.save();
        for (const b of bubbles) {
            b.y -= b.vy * dt;
            b.wobble += dt * 2.2;
            if (b.y < -0.03) {
                b.y = 1.03;
                b.x = Math.random();
            }
            const bx = (b.x + Math.sin(b.wobble) * b.wobbleAmp) * width;
            const by = b.y * height;
            ctx.strokeStyle = "rgba(224, 247, 255, 0.42)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(bx, by, b.r, 0, Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
            ctx.beginPath();
            ctx.arc(bx - b.r * 0.3, by - b.r * 0.3, Math.max(0.6, b.r * 0.28), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();

        // 6. Interactive water ripples
        ctx.save();
        for (let i = ripples.length - 1; i >= 0; i--) {
            const rp = ripples[i];
            rp.age += dt;
            if (rp.age >= rp.maxAge) {
                ripples.splice(i, 1);
                continue;
            }
            const progress = rp.age / rp.maxAge;
            const eased = 1 - (1 - progress) ** 3;
            const radius = rp.maxR * eased;
            const alpha = (1 - progress) * 0.65;

            ctx.strokeStyle = `rgba(253, 230, 138, ${alpha})`;
            ctx.lineWidth = 1.5 * (1 - progress * 0.5);
            ctx.beginPath();
            ctx.arc(rp.x, rp.y, radius, 0, Math.PI * 2);
            ctx.stroke();

            if (radius > 10) {
                ctx.strokeStyle = `rgba(186, 230, 253, ${alpha * 0.65})`;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.arc(rp.x, rp.y, radius * 0.68, 0, Math.PI * 2);
                ctx.stroke();
            }
        }
        ctx.restore();

        rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return {
        addRipple(clientX: number, clientY: number): void {
            const rect = canvas.getBoundingClientRect();
            ripples.push({
                x: clientX - rect.left,
                y: clientY - rect.top,
                age: 0,
                maxAge: 1.15,
                maxR: Math.max(46, Math.min(width, height) * 0.14),
            });
            if (ripples.length > 10) ripples.shift();
        },
        stop(): void {
            cancelAnimationFrame(rafId);
            resizeObserver?.disconnect();
        },
    };
}

export const menuScene: Scene = {
    enter(container: HTMLElement, changeScene): void {
        dispose?.();
        initSaveData();
        tickAquariumVitals();
        container.innerHTML = html;

        const ambientCanvas = container.querySelector<HTMLCanvasElement>("[data-menu-ambient-canvas]")!;
        const buffToggleBtn = container.querySelector<HTMLButtonElement>("[data-menu-buff-toggle]")!;
        const buffCountEl = container.querySelector<HTMLElement>("[data-menu-buff-count]")!;
        const buffBodyEl = container.querySelector<HTMLElement>("[data-menu-buff-body]")!;
        const buffListEl = container.querySelector<HTMLElement>("[data-menu-buff-list]")!;
        const buffEmptyEl = container.querySelector<HTMLElement>("[data-menu-buff-empty]")!;
        const buffSickNoteEl = container.querySelector<HTMLElement>("[data-menu-buff-sick-note]")!;
        const coinsEl = container.querySelector<HTMLElement>("[data-menu-coins]")!;
        const packsEl = container.querySelector<HTMLElement>("[data-menu-packs]")!;
        const topTankEl = container.querySelector<HTMLElement>("[data-menu-top-tank]")!;
        const waterPillEl = container.querySelector<HTMLElement>("[data-menu-water-pill]")!;
        const waterQualityEl = container.querySelector<HTMLElement>("[data-menu-water-quality]")!;
        const careAlertBtn = container.querySelector<HTMLButtonElement>("[data-menu-care-alert]")!;
        const careTextEl = container.querySelector<HTMLElement>("[data-menu-care-text]")!;
        const topPackBtn = container.querySelector<HTMLButtonElement>("[data-menu-top-pack]")!;
        const settingsBtn = container.querySelector<HTMLButtonElement>("[data-menu-settings]")!;
        const emptyTankEl = container.querySelector<HTMLElement>("[data-menu-empty-tank]")!;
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
        const speedValueEl = container.querySelector<HTMLElement>("[data-menu-speed-value]")!;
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
        let previewAudioCtx: AudioContext | null = null;
        let lastInfoTrigger: HTMLElement | null = null;
        let activeInfoKind: "encyclopedia" | "detail" | null = null;
        let activeDetailFish: Fish | null = null;

        dispose = () => {
            events.abort();
            ambientBackdrop?.stop();
            renderer?.stop();
            if (previewAudioCtx) {
                void previewAudioCtx.close().catch(() => {});
                previewAudioCtx = null;
            }
        };

        const storedSettings = loadSettings();
        let masterVolume = isSoundMuted()
            ? 0
            : storedSettings.masterVolume > 0
                ? storedSettings.masterVolume
                : DEFAULT_VOLUME;
        let lastNonZeroVolume = storedSettings.masterVolume > 0 ? storedSettings.masterVolume : DEFAULT_VOLUME;
        if (!isSoundMuted() && storedSettings.masterVolume === 0) {
            saveSettings({ masterVolume });
        }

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

        const updateCareAlert = (): void => {
            const fishInTank = aquarium.getFish();
            const sickCount = fishInTank.filter((fish) => fish.isSick).length;
            const weakCount = fishInTank.filter((fish) => isFishWeakened(fish)).length;
            const quality = aquarium.waterQuality;

            waterQualityEl.textContent = `${waterQualityFormat.format(quality)}%`;
            waterPillEl.classList.toggle("menu-pill--water-low", quality <= LOW_WATER_QUALITY_THRESHOLD);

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
            const ownedCount = countOwnedCards();
            const stockedCount = aquarium.getFish().length;
            coinsEl.textContent = totalCoins.toLocaleString("ja-JP");
            packsEl.textContent = totalPacks.toLocaleString("ja-JP");
            topTankEl.textContent = `${stockedCount} / ${aquarium.capacity}`;
            encyCountBadge.textContent = `${ownedCount}/5!`;
            dataSummaryEl.textContent =
                `コイン: ${totalCoins.toLocaleString("ja-JP")} ! / ` +
                `未開封パック: ${totalPacks.toLocaleString("ja-JP")} / ` +
                `所持カード: ${ownedCount} 枚 / ` +
                `飼育中: ${stockedCount} 匹 / ` +
                `水質: ${waterQualityFormat.format(aquarium.waterQuality)} / ${MAX_WATER_QUALITY}`;
            updateCareAlert();
        };

        const syncVolumeUi = (): void => {
            const muted = isSoundMuted() || masterVolume === 0;
            const displayVolume = muted ? 0 : masterVolume;
            const icon = muted ? "🔇" : displayVolume < 45 ? "🔉" : "🔊";

            settingsMuteBtn.textContent = icon;
            settingsMuteBtn.setAttribute("aria-pressed", String(muted));

            volumeSlider.value = String(displayVolume);
            volumeSlider.style.setProperty("--vol", `${displayVolume}%`);
            volumeLabel.textContent = muted ? "ミュート (0%)" : `${displayVolume}%`;
        };

        const applyVolume = (nextVolume: number): void => {
            const clamped = clampVolume(nextVolume);
            masterVolume = clamped;
            if (clamped > 0) {
                lastNonZeroVolume = clamped;
                setSoundMuted(false);
            } else {
                setSoundMuted(true);
            }
            saveSettings({ masterVolume: clamped });
            syncVolumeUi();
        };

        const toggleMute = (): void => {
            const currentlyMuted = isSoundMuted() || masterVolume === 0;
            if (currentlyMuted) {
                applyVolume(lastNonZeroVolume > 0 ? lastNonZeroVolume : DEFAULT_VOLUME);
            } else {
                lastNonZeroVolume = masterVolume > 0 ? masterVolume : DEFAULT_VOLUME;
                setSoundMuted(true);
                syncVolumeUi();
            }
        };

        const syncSpeedUi = (): void => {
            speedValueEl.textContent = `${getNoteSpeed().toFixed(1)}x`;
        };

        const resetDeleteConfirmation = (): void => {
            deleteInitialBox.hidden = false;
            deleteConfirmBox.hidden = true;
        };

        const openSettings = (): void => {
            infoModal.hidden = true;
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
            lastInfoTrigger?.focus();
            lastInfoTrigger = null;
        };

        const openFishDetail = (fish: Fish, trigger: HTMLElement | null): void => {
            activeDetailFish = fish;
            openInfoModal(fish.name, trigger, "detail", (body) => {
                const detail = document.createElement("div");
                detail.className = "menu-fish-detail";

                const cardWrap = document.createElement("div");
                cardWrap.innerHTML = renderFishCardHtml(fish, "menu-detail-card");

                const info = document.createElement("div");
                info.className = "menu-fish-detail-info";

                const dl = document.createElement("dl");
                dl.className = "menu-detail-dl";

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

                addRow("レアリティ", fish.currentRarity);
                addRow("レベル", `Lv.${fish.level}`);
                addRow("生息環境", HABITAT_LABELS[fish.habitat]);
                addRow("飼育状態", aquarium.getFish().includes(fish) ? "飼育中" : "未配置");
                const effectiveEffects = fish.currentBuff
                    .map((buff) => `${BUFF_LABELS[buff.type]} ${buffValueFormat.format(getFishBuffValue(fish, buff))}`)
                    .join(" / ");
                addRow("HP", `${fish.hp} / ${fish.maxHp}`, fish.hp <= fish.maxHp * LOW_VITAL_RATIO);
                addRow("満腹度", `${fish.hunger} / ${fish.maxHunger}`, fish.hunger <= fish.maxHunger * LOW_VITAL_RATIO);
                addRow("体調", fish.isSick ? `病気（全バフ -${SICKNESS_BUFF_PENALTY}）` : "元気", fish.isSick);
                addRow("現在効果", effectiveEffects || "なし", fish.isSick);

                if (fish instanceof SuperFish) {
                    const { requiredLevel, requiredPlayCount } = fish.evolution;
                    const evolutionText = fish.isEvolved
                        ? "!R 進化済み"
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

        const buildEncyclopedia = (body: HTMLElement): void => {
            const allFish = getAllRegisteredFish();
            const ownedCount = allFish.filter((fish) => fish.isOwned).length;
            const activeBuffs = computeActiveFishBuffs();

            const lead = document.createElement("p");
            lead.className = "menu-info-lead";
            lead.textContent = `発見済みカード: ${ownedCount} / 5! (全120種予定・現在登録 ${allFish.length}種)`;
            body.append(lead);

            const buffPills = document.createElement("div");
            buffPills.className = "menu-buff-summary-list";
            for (const type of BUFF_TYPES) {
                const value = activeBuffs[type];
                if (Math.abs(value) <= 1e-9) continue;
                const pill = document.createElement("span");
                pill.className = value < 0 ? "menu-buff-pill menu-buff-pill--negative" : "menu-buff-pill";
                pill.textContent = `水槽バフ: ${BUFF_LABELS[type]} ${buffValueFormat.format(value)}`;
                buffPills.append(pill);
            }
            if (buffPills.childElementCount > 0) {
                body.append(buffPills);
            }

            const grid = document.createElement("div");
            grid.className = "menu-ency-grid";

            for (const fish of allFish) {
                if (fish.isOwned) {
                    const slot = document.createElement("button");
                    slot.type = "button";
                    slot.className = "menu-ency-slot menu-ency-slot--owned";
                    slot.innerHTML = renderFishCardHtml(fish, "menu-ency-card");
                    const meta = document.createElement("span");
                    meta.className = "menu-ency-meta";
                    meta.textContent =
                        fish instanceof SuperFish && fish.canEvolve
                            ? `Lv.${fish.level} ・ 進化可能!`
                            : `Lv.${fish.level} ・ ${fish.currentRarity}`;
                    slot.append(meta);
                    slot.addEventListener("click", () => openFishDetail(fish, encyclopediaBtn), { signal });
                    grid.append(slot);
                } else {
                    const slot = document.createElement("div");
                    slot.className = "menu-ency-slot";

                    const locked = document.createElement("div");
                    locked.className = "menu-ency-locked";
                    locked.textContent = "？";

                    const rarity = document.createElement("span");
                    rarity.className = "menu-ency-locked-rarity";
                    rarity.textContent = `${HABITAT_LABELS[fish.habitat]} ・ ${fish.rarity}`;
                    locked.append(rarity);

                    const meta = document.createElement("span");
                    meta.className = "menu-ency-meta";
                    meta.textContent = "未所持";

                    slot.append(locked, meta);
                    grid.append(slot);
                }
            }

            body.append(grid);
        };

        const renderActiveBuffsPanel = (): void => {
            const fishInTank = aquarium.getFish();
            const activeBuffs = computeActiveFishBuffs();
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
                val.textContent = buffValueFormat.format(rawValue);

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
                buffSickNoteEl.textContent = `※ 病気の魚によるペナルティ（-${SICKNESS_BUFF_PENALTY}）適用中`;
            }
        };

        const renderAquariumPreview = (): void => {
            const fishInTank = aquarium.getFish();
            navTankBadge.textContent = `${fishInTank.length}/${aquarium.capacity}`;
            topTankEl.textContent = `${fishInTank.length} / ${aquarium.capacity}`;
            emptyTankEl.hidden = fishInTank.length > 0;
            renderer?.setFish(fishInTank);
            updateCareAlert();
            renderActiveBuffsPanel();
        };

        aquariumFishEvents.addEventListener(
            "fish-died",
            () => {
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
                if (!infoModal.hidden) {
                    if (activeInfoKind === "detail" && activeDetailFish?.isOwned) {
                        openFishDetail(activeDetailFish, lastInfoTrigger);
                    } else if (activeInfoKind === "encyclopedia") {
                        openInfoModal("図鑑", lastInfoTrigger, "encyclopedia", buildEncyclopedia);
                    }
                }
            },
            { signal },
        );

        canvas.addEventListener(
            "click",
            (event) => {
                ambientBackdrop?.addRipple(event.clientX, event.clientY);
                if (!renderer) return;
                const bounds = canvas.getBoundingClientRect();
                const fish = renderer.getFishAt(event.clientX - bounds.left, event.clientY - bounds.top);
                if (fish) openFishDetail(fish, null);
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
            () => changeScene("aquariumScene"),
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
                playTestTone(isSoundMuted() ? 0 : masterVolume);
            },
            { signal },
        );

        volumeTestBtn.addEventListener(
            "click",
            () => {
                const activeVolume = isSoundMuted() ? 0 : masterVolume;
                if (activeVolume === 0) {
                    settingsStatusEl.textContent = "ミュート中です。音量を上げるとテスト音が再生されます。";
                    return;
                }
                settingsStatusEl.textContent = "";
                playTestTone(activeVolume);
            },
            { signal },
        );

        speedDownBtn.addEventListener(
            "click",
            () => {
                setNoteSpeed(getNoteSpeed() - 0.1);
                syncSpeedUi();
            },
            { signal },
        );

        speedUpBtn.addEventListener(
            "click",
            () => {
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
    },

    exit(): void {
        dispose?.();
        dispose = undefined;
    },
};
