import type { Scene } from "../../SceneChanger/Scene.ts";
import { getCoins } from "../../coin/coin.ts";
import { formatFishEffects, renderFishCardHtml } from "../../cards/cardAssets.ts";
import { getCards, getFishIdsByPack, getFishIdsByRarity } from "../../cards/getCard.ts";
import type { Fish } from "../../fishData/class/fish.ts";
import { HABITAT_LABELS } from "../../fishData/fishLabels.ts";
import type { FishId } from "../../fishData/interface/fishId.ts";
import type { HabitatType } from "../../fishData/type/habitType.ts";
import type { Rarity } from "../../fishData/type/rarity.ts";
import { PACK_RARITIES } from "../../SaveData/rewards.ts";
import type { PackCounts, PackId, PackRarity } from "../../SaveData/rewards.ts";
import {
    consumeUnopenedPacks,
    getTotalUnopenedPacks,
    getUnopenedPackCount,
    grantFish,
    initSaveData,
} from "../../SaveDataManager/saveDataManager.ts";
import html from "./index.html?raw";
import "./style.css";

interface PackMeta {
    packId: PackId;
    packName: string;
    habitat: HabitatType;
    bg: string;
    glow: string;
    accent: string;
    accent2: string;
}

interface DrawnCard {
    id: FishId;
    fish: Fish;
    rarity: Rarity;
    isNew: boolean;
    newLevel: number;
}

interface OpeningSession {
    pack: PackMeta;
    mode: "single" | "ten";
    gradeLabel: string;
    cards: DrawnCard[];
    revealCards: DrawnCard[];
    revealIdx: number;
    maxRank: number;
}

interface VfxParticle {
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    color: string;
    tint?: string;
    life: number;
    decay: number;
    wobble?: number;
    wobbleSpeed?: number;
    shape: "spark" | "diamond" | "star" | "bubble";
}

interface VfxRing {
    x: number;
    y: number;
    r: number;
    maxR: number;
    color: string;
    life: number;
}

const GRADE_META: Record<PackRarity, { label: string; full: string; desc: string }> = {
    normal: { label: "通常", full: "通常パック", desc: "5枚入り・5枚目はR以上確定" },
    R: { label: "R確定", full: "R確定パック", desc: "5枚入り・R以上が必ず1枚以上出現" },
    SR: { label: "SR確定", full: "SR確定パック", desc: "5枚入り・SR以上が必ず1枚以上出現" },
    "?R": { label: "?R確定", full: "?R確定パック", desc: "5枚入り・激レア?Rが必ず出現" },
};

const PACK_DEFS: readonly PackMeta[] = [
    {
        packId: "pack01",
        packName: "通常海パック",
        habitat: "sea",
        bg: "linear-gradient(155deg, #38bdf8 0%, #0284c7 46%, #1e3a8a 100%)",
        glow: "rgba(56, 189, 248, 0.5)",
        accent: "#7cf3ff",
        accent2: "#fef08a",
    },
    {
        packId: "pack02",
        packName: "清流・川パック",
        habitat: "river",
        bg: "linear-gradient(155deg, #34d399 0%, #0d9488 50%, #064e3b 100%)",
        glow: "rgba(52, 211, 153, 0.48)",
        accent: "#6ee7b7",
        accent2: "#bef264",
    },
    {
        packId: "pack03",
        packName: "深海パック",
        habitat: "deepSea",
        bg: "linear-gradient(155deg, #6366f1 0%, #312e81 52%, #090d26 100%)",
        glow: "rgba(129, 140, 248, 0.52)",
        accent: "#c4b5fd",
        accent2: "#38bdf8",
    },
    {
        packId: "pack04",
        packName: "サンゴ礁パック",
        habitat: "sea",
        bg: "linear-gradient(155deg, #fb7185 0%, #0ea5e9 54%, #075985 100%)",
        glow: "rgba(251, 113, 133, 0.5)",
        accent: "#fda4af",
        accent2: "#fde047",
    },
    {
        packId: "pack05",
        packName: "海洋防衛パック",
        habitat: "land",
        bg: "linear-gradient(155deg, #f97316 0%, #b91c1c 50%, #1e293b 100%)",
        glow: "rgba(249, 115, 22, 0.5)",
        accent: "#fdba74",
        accent2: "#fef08a",
    },
];

const RARITY_COLOR: Record<Rarity, string> = {
    C: "#38bdf8",
    R: "#34d399",
    SR: "#fbbf24",
    "?R": "#c084fc",
    "!R": "#f472b6",
};

const RARITY_RANK: Record<Rarity, number> = {
    C: 1,
    R: 2,
    SR: 3,
    "?R": 4,
    "!R": 5,
};

let cleanupActiveScene: (() => void) | undefined;

function escapeHtml(text: string): string {
    return text.replace(/[&<>"']/g, (ch) => {
        switch (ch) {
            case "&": return "&amp;";
            case "<": return "&lt;";
            case ">": return "&gt;";
            case '"': return "&quot;";
            case "'": return "&#39;";
            default: return ch;
        }
    });
}

function getPackCounts(packId: PackId): PackCounts {
    return {
        normal: getUnopenedPackCount(packId, "normal"),
        R: getUnopenedPackCount(packId, "R"),
        SR: getUnopenedPackCount(packId, "SR"),
        "?R": getUnopenedPackCount(packId, "?R"),
    };
}

function getPackTotal(packId: PackId): number {
    const counts = getPackCounts(packId);
    return counts.normal + counts.R + counts.SR + counts["?R"];
}

function rollRarity(weights: readonly [Rarity, number][]): Rarity {
    const r = Math.random();
    let acc = 0;
    for (const [rar, weight] of weights) {
        acc += weight;
        if (r < acc) return rar;
    }
    return weights[weights.length - 1][0];
}

function pickFishIdFromPack(packId: PackId, rarity: Rarity): FishId | undefined {
    const matching = getFishIdsByRarity(packId, rarity);
    const pool = matching.length > 0 ? matching : getFishIdsByPack(packId);
    if (pool.length === 0) return undefined;
    return pool[Math.floor(Math.random() * pool.length)];
}

function rollPackFishIds(packId: PackId, grade: PackRarity): FishId[] {
    const godChance = grade === "normal" ? 0.008 : 0.02;
    const pickedIds: FishId[] = [];

    if (Math.random() < godChance) {
        for (let slot = 0; slot < 5; slot++) {
            const id = pickFishIdFromPack(packId, Math.random() < 0.35 ? "?R" : "SR");
            if (id) pickedIds.push(id);
        }
        return pickedIds;
    }

    for (let slot = 0; slot < 5; slot++) {
        let rarity: Rarity = "C";
        if (grade === "normal") {
            if (slot < 3) rarity = rollRarity([["C", 0.80], ["R", 0.16], ["SR", 0.032], ["?R", 0.008]]);
            else if (slot === 3) rarity = rollRarity([["C", 0.48], ["R", 0.40], ["SR", 0.10], ["?R", 0.02]]);
            else rarity = rollRarity([["R", 0.72], ["SR", 0.22], ["?R", 0.06]]);
        } else if (grade === "R") {
            if (slot < 4) rarity = rollRarity([["C", 0.45], ["R", 0.42], ["SR", 0.10], ["?R", 0.03]]);
            else rarity = rollRarity([["R", 0.65], ["SR", 0.27], ["?R", 0.08]]);
        } else if (grade === "SR") {
            if (slot < 4) rarity = rollRarity([["C", 0.30], ["R", 0.45], ["SR", 0.20], ["?R", 0.05]]);
            else rarity = rollRarity([["SR", 0.82], ["?R", 0.18]]);
        } else {
            if (slot < 4) rarity = rollRarity([["R", 0.55], ["SR", 0.35], ["?R", 0.10]]);
            else rarity = "?R";
        }
        const id = pickFishIdFromPack(packId, rarity);
        if (id) pickedIds.push(id);
    }
    return pickedIds;
}

export const packScene: Scene = {
    enter(container: HTMLElement, changeScene): void {
        cleanupActiveScene?.();
        initSaveData();
        container.innerHTML = html;

        const root = container.querySelector<HTMLElement>("#pkRoot");
        if (!root) return;

        const q = <T extends HTMLElement>(sel: string): T => {
            const el = root.querySelector<T>(sel);
            if (!el) throw new Error(`PackScene missing element: ${sel}`);
            return el;
        };

        root.querySelector("#GoMenu")?.addEventListener("click", () => {
            changeScene("menuScene");
        });

        let selectedIdx = 0;
        let selectedGrade: PackRarity = "normal";
        let muted = false;
        let pendingConfirm: { mode: "single" | "ten" } | null = null;
        let openingSession: OpeningSession | null = null;
        let resultFilter: "all" | "rare" | "high" | "new" = "all";
        let isConsuming = false;
        let svgUid = 0;

        let bgRafId = 0;
        let vfxRafId = 0;
        let ringRafId = 0;
        const activeTimers: number[] = [];

        function scheduleTimer(fn: () => void, ms: number): number {
            const id = window.setTimeout(() => {
                const idx = activeTimers.indexOf(id);
                if (idx >= 0) activeTimers.splice(idx, 1);
                fn();
            }, ms);
            activeTimers.push(id);
            return id;
        }

        function clearAllTimers(): void {
            while (activeTimers.length > 0) {
                const id = activeTimers.pop();
                if (id !== undefined) window.clearTimeout(id);
            }
        }

        // ================= AUDIO SFX =================
        let audioCtx: AudioContext | null = null;
        function ensureAudio(): AudioContext | null {
            if (muted) return null;
            if (!audioCtx) {
                const AudioCtor = window.AudioContext
                    ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
                if (AudioCtor) audioCtx = new AudioCtor();
            }
            if (audioCtx && audioCtx.state === "suspended") {
                void audioCtx.resume().catch(() => {});
            }
            return audioCtx;
        }

        function playTone(
            freq: number,
            dur: number,
            type: OscillatorType = "sine",
            vol = 0.08,
            delay = 0,
        ): void {
            const ctx = ensureAudio();
            if (!ctx) return;
            const now = ctx.currentTime + delay;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, now);
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(vol, now + 0.014);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + dur + 0.02);
        }

        function playClickSfx(): void { playTone(760, 0.05, "triangle", 0.055); }
        function playTickSfx(): void { playTone(1040, 0.025, "sine", 0.035); }
        function playWhooshSfx(): void {
            playTone(380, 0.09, "sine", 0.05);
            playTone(560, 0.08, "triangle", 0.04, 0.03);
        }

        function playRipStepSfx(progress: number): void {
            const ctx = ensureAudio();
            if (!ctx) return;
            const len = Math.floor(ctx.sampleRate * 0.045);
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const data = buf.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
            const src = ctx.createBufferSource();
            src.buffer = buf;
            const filter = ctx.createBiquadFilter();
            filter.type = "bandpass";
            filter.Q.value = 3.2;
            const baseFreq = 2200 + progress * 2400;
            filter.frequency.setValueAtTime(baseFreq, ctx.currentTime);
            filter.frequency.exponentialRampToValueAtTime(baseFreq * 1.25, ctx.currentTime + 0.04);
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0.085, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.045);
            src.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);
            src.start();
        }

        function playTearSnapSfx(): void {
            const ctx = ensureAudio();
            if (!ctx) return;
            const len = Math.floor(ctx.sampleRate * 0.14);
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const data = buf.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.6);
            const src = ctx.createBufferSource();
            src.buffer = buf;
            const filter = ctx.createBiquadFilter();
            filter.type = "highpass";
            filter.frequency.setValueAtTime(2800, ctx.currentTime);
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0.2, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
            src.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);
            src.start();
            playTone(1320, 0.14, "sine", 0.09, 0);
            playTone(1760, 0.18, "triangle", 0.07, 0.02);
        }

        function playBubbleBurstSfx(): void {
            const ctx = ensureAudio();
            if (!ctx) return;
            const freqs = [340, 440, 560, 680, 820, 980, 1180];
            freqs.forEach((f, idx) => {
                const start = ctx.currentTime + idx * 0.032 + Math.random() * 0.015;
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = "sine";
                osc.frequency.setValueAtTime(f * 0.85, start);
                osc.frequency.exponentialRampToValueAtTime(f * 1.65, start + 0.07);
                gain.gain.setValueAtTime(0.0001, start);
                gain.gain.exponentialRampToValueAtTime(0.055, start + 0.014);
                gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.08);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(start);
                osc.stop(start + 0.09);
            });
        }

        function playTearSfx(maxRank: number): void {
            const chord = maxRank >= 4 ? [523, 659, 784, 1046, 1318, 1568] : [523, 659, 784, 1046];
            chord.forEach((f, i) => playTone(f, 0.36, "triangle", 0.09, i * 0.045));
        }

        function playRevealSfx(rarity: Rarity): void {
            if (rarity === "?R" || rarity === "!R") {
                [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => playTone(f, 0.3, "sine", 0.09, i * 0.045));
            } else if (rarity === "SR") {
                [587, 740, 880, 1174].forEach((f, i) => playTone(f, 0.28, "triangle", 0.09, i * 0.05));
            } else if (rarity === "R") {
                playTone(587, 0.16, "triangle", 0.08, 0);
                playTone(880, 0.22, "triangle", 0.08, 0.07);
            } else {
                playTone(523, 0.09, "sine", 0.05, 0);
            }
        }

        // ================= MENU-MATCHED UNDERWATER TANK BACKGROUND =================
        const menuBgCanvas = q<HTMLCanvasElement>("#pkMenuBgCanvas");
        const menuBgCtx = menuBgCanvas.getContext("2d");

        function startMenuBackdropLoop(): void {
            if (!menuBgCtx) return;
            const ctx = menuBgCtx;
            let width = 0;
            let height = 0;
            let lastTime = performance.now();
            let elapsedTotal = 0;

            const bgBubbles = Array.from({ length: 22 }, () => ({
                x: Math.random(),
                y: Math.random(),
                r: 1.4 + Math.random() * 3.8,
                vy: 0.02 + Math.random() * 0.04,
                wobble: Math.random() * Math.PI * 2,
                wobbleAmp: 0.002 + Math.random() * 0.005,
            }));
            const bgMotes = Array.from({ length: 34 }, () => ({
                x: Math.random(),
                y: Math.random(),
                r: 0.9 + Math.random() * 2.1,
                vx: (Math.random() - 0.5) * 0.008,
                vy: -0.003 - Math.random() * 0.007,
                phase: Math.random() * Math.PI * 2,
            }));

            function resizeBg(): void {
                const rect = root!.getBoundingClientRect();
                width = Math.max(1, rect.width);
                height = Math.max(1, rect.height);
                const dpr = Math.min(window.devicePixelRatio || 1, 2);
                menuBgCanvas.width = Math.round(width * dpr);
                menuBgCanvas.height = Math.round(height * dpr);
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            }
            resizeBg();

            function drawBg(now: number): void {
                if (!root!.isConnected) return;
                const rect = root!.getBoundingClientRect();
                if (rect.width > 0 && rect.height > 0 && (Math.abs(rect.width - width) > 2 || Math.abs(rect.height - height) > 2)) {
                    resizeBg();
                }

                const dt = Math.min((now - lastTime) / 1000, 0.05);
                lastTime = now;
                elapsedTotal += dt;
                const t = elapsedTotal;

                // 1. Luminous tank water gradient (matches menuScene)
                const waterGrad = ctx.createLinearGradient(0, 0, 0, height);
                waterGrad.addColorStop(0, "#2b9eb3");
                waterGrad.addColorStop(0.45, "#14617a");
                waterGrad.addColorStop(1, "#093145");
                ctx.fillStyle = waterGrad;
                ctx.fillRect(0, 0, width, height);

                // 2. Snell's window glow, surface caustic ribbons, and diagonal god rays
                const sunOriginX = width * 0.62;
                const surfaceGlow = ctx.createRadialGradient(
                    sunOriginX, -height * 0.08, 10,
                    sunOriginX, height * 0.04, width * 0.65,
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
                for (const mote of bgMotes) {
                    mote.x += mote.vx * dt;
                    mote.y += mote.vy * dt;
                    if (mote.y < -0.02) { mote.y = 1.02; mote.x = Math.random(); }
                    if (mote.x < -0.02) mote.x = 1.02;
                    if (mote.x > 1.02) mote.x = -0.02;
                    const pulse = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.8 + mote.phase));
                    ctx.globalAlpha = pulse;
                    ctx.fillStyle = mote.phase > Math.PI ? "#fde68a" : "#e0f2fe";
                    ctx.beginPath();
                    ctx.arc(mote.x * width, mote.y * height, mote.r, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();

                // 5. Rising translucent ambient bubbles
                ctx.save();
                for (const b of bgBubbles) {
                    b.y -= b.vy * dt;
                    b.wobble += dt * 2.2;
                    if (b.y < -0.03) { b.y = 1.03; b.x = Math.random(); }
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

                bgRafId = requestAnimationFrame(drawBg);
            }
            bgRafId = requestAnimationFrame(drawBg);
        }

        // ================= 60FPS CANVAS VFX ENGINE =================
        const vfxCanvas = q<HTMLCanvasElement>("#pkVfxCanvas");
        const vfxCtx = vfxCanvas.getContext("2d");
        const vfxParticles: VfxParticle[] = [];
        const vfxRings: VfxRing[] = [];

        function resizeVfxCanvas(): void {
            if (!vfxCtx) return;
            const rect = root!.getBoundingClientRect();
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            if (rect.width > 0 && rect.height > 0) {
                vfxCanvas.width = Math.round(rect.width * dpr);
                vfxCanvas.height = Math.round(rect.height * dpr);
                vfxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
            }
        }

        function emitCutSparks(
            clientX: number,
            clientY: number,
            count = 6,
            maxRank = 1,
            dir: "ltr" | "rtl" = "ltr",
        ): void {
            const rect = root!.getBoundingClientRect();
            const x = clientX - rect.left;
            const y = clientY - rect.top;
            const accent = maxRank >= 4 ? "#f0abfc" : maxRank >= 3 ? "#fde047" : "#7dd3fc";
            const dirSign = dir === "rtl" ? 1 : -1;
            for (let i = 0; i < count; i++) {
                const spreadY = (Math.random() - 0.5) * 4.2;
                const spdX = dirSign * (1.4 + Math.random() * 4.5) + (Math.random() - 0.5) * 1.8;
                vfxParticles.push({
                    x, y,
                    vx: spdX,
                    vy: spreadY - 1.2,
                    size: 1.8 + Math.random() * 3.2,
                    color: i % 3 === 0 ? "#ffffff" : i % 3 === 1 ? accent : "#e2e8f0",
                    life: 1,
                    decay: 0.036 + Math.random() * 0.028,
                    shape: i % 2 === 0 ? "diamond" : "spark",
                });
            }
            for (let b = 0; b < 2; b++) {
                vfxParticles.push({
                    x: x + (Math.random() - 0.5) * 10,
                    y: y + (Math.random() - 0.5) * 6,
                    vx: (Math.random() - 0.5) * 1.4,
                    vy: -1.1 - Math.random() * 2.0,
                    size: 2.5 + Math.random() * 4.2,
                    color: "#e0f7ff",
                    tint: accent,
                    life: 1,
                    decay: 0.013 + Math.random() * 0.008,
                    wobble: Math.random() * Math.PI * 2,
                    wobbleSpeed: 0.1 + Math.random() * 0.08,
                    shape: "bubble",
                });
            }
        }

        function emitBubbleBurst(
            packRect: DOMRect,
            maxRank = 1,
            count = 46,
            spreadFullScreen = false,
        ): void {
            const rect = root!.getBoundingClientRect();
            const leftX = packRect.left - rect.left;
            const width = packRect.width;
            const slitY = packRect.top - rect.top + packRect.height * 0.18;
            const tint = maxRank >= 4 ? "#f0abfc" : maxRank >= 3 ? "#fef08a" : "#7dd3fc";

            for (let i = 0; i < count; i++) {
                const fromSlit = !spreadFullScreen || i < count * 0.72;
                const t = Math.random();
                const x = fromSlit
                    ? leftX + width * (0.04 + t * 0.92) + (Math.random() - 0.5) * 26
                    : Math.random() * rect.width;
                const y = fromSlit
                    ? slitY + (Math.random() - 0.5) * 18
                    : rect.height * (0.55 + Math.random() * 0.48);
                const radius = fromSlit
                    ? 3.2 + Math.pow(Math.random(), 1.35) * 15.5
                    : 3.0 + Math.random() * 11.0;
                const vx = fromSlit
                    ? (t - 0.5) * 6.4 + (Math.random() - 0.5) * 2.2
                    : (Math.random() - 0.5) * 1.8;
                const vy = fromSlit
                    ? -1.8 - Math.random() * 6.8
                    : -1.6 - Math.random() * 3.8;

                vfxParticles.push({
                    x, y, vx, vy,
                    size: radius,
                    color: "#e0f7ff",
                    tint: i % 3 === 0 ? tint : "#bae6fd",
                    life: 1,
                    decay: 0.0065 + Math.random() * 0.0065,
                    wobble: Math.random() * Math.PI * 2,
                    wobbleSpeed: 0.08 + Math.random() * 0.09,
                    shape: "bubble",
                });
            }
        }

        function emitSlitLineBurst(packRect: DOMRect, maxRank = 1): void {
            const rect = root!.getBoundingClientRect();
            const leftX = packRect.left - rect.left;
            const width = packRect.width;
            const y = packRect.top - rect.top + packRect.height * 0.18;
            const palette = maxRank >= 4
                ? ["#ffffff", "#f0abfc", "#38bdf8", "#fde047"]
                : maxRank >= 3
                ? ["#ffffff", "#fef08a", "#fbbf24"]
                : ["#ffffff", "#e0f2fe", "#7dd3fc"];
            for (let i = 0; i < 42; i++) {
                const t = i / 41;
                vfxParticles.push({
                    x: leftX + width * t,
                    y: y + (Math.random() - 0.5) * 4,
                    vx: (t - 0.5) * 5.2 + (Math.random() - 0.5) * 1.6,
                    vy: -1.6 - Math.random() * 5.4,
                    size: 2.2 + Math.random() * 4.2,
                    color: palette[i % palette.length],
                    life: 1,
                    decay: 0.022 + Math.random() * 0.018,
                    shape: i % 2 === 0 ? "star" : "diamond",
                });
            }
        }

        function emitBurstExplosion(tier: Rarity): void {
            const rect = root!.getBoundingClientRect();
            const cx = rect.width * 0.5;
            const cy = rect.height * 0.46;
            const palette = tier === "?R" || tier === "!R"
                ? ["#f472b6", "#38bdf8", "#fde047", "#c084fc", "#ffffff"]
                : tier === "SR"
                ? ["#fef08a", "#fbbf24", "#f59e0b", "#ffffff"]
                : tier === "R"
                ? ["#6ee7b7", "#34d399", "#ffffff"]
                : ["#bae6fd", "#38bdf8", "#ffffff"];

            vfxRings.push({ x: cx, y: cy, r: 24, maxR: Math.max(rect.width, rect.height) * 0.55, color: palette[0], life: 1 });
            if (tier === "SR" || tier === "?R" || tier === "!R") {
                vfxRings.push({ x: cx, y: cy, r: 8, maxR: Math.max(rect.width, rect.height) * 0.7, color: palette[1], life: 1 });
            }

            const num = tier === "?R" || tier === "!R" ? 85 : tier === "SR" ? 65 : tier === "R" ? 32 : 20;
            for (let i = 0; i < num; i++) {
                const ang = Math.random() * Math.PI * 2;
                const spd = 3 + Math.random() * (tier === "?R" || tier === "!R" || tier === "SR" ? 11 : 6.5);
                vfxParticles.push({
                    x: cx, y: cy,
                    vx: Math.cos(ang) * spd,
                    vy: Math.sin(ang) * spd,
                    size: 2.5 + Math.random() * 5,
                    color: palette[i % palette.length],
                    life: 1,
                    decay: 0.014 + Math.random() * 0.016,
                    shape: i % 3 === 0 ? "diamond" : "star",
                });
            }
        }

        function startVfxLoop(): void {
            if (!vfxCtx) return;
            const ctx = vfxCtx;
            resizeVfxCanvas();
            function frame(): void {
                if (!root!.isConnected) return;
                const w = vfxCanvas.clientWidth;
                const h = vfxCanvas.clientHeight;
                if (w > 0 && h > 0 && Math.abs(vfxCanvas.width - Math.round(w * Math.min(window.devicePixelRatio || 1, 2))) > 4) {
                    resizeVfxCanvas();
                }
                ctx.clearRect(0, 0, w, h);

                if (root!.classList.contains("is-gacha-mode") && Math.random() < 0.25 && vfxParticles.length < 120) {
                    vfxParticles.push({
                        x: Math.random() * w,
                        y: h + 10,
                        vx: (Math.random() - 0.5) * 0.5,
                        vy: -0.6 - Math.random() * 1.1,
                        size: 2 + Math.random() * 3.5,
                        color: "rgba(255,255,255,0.85)",
                        life: 1,
                        decay: 0.005,
                        shape: "diamond",
                    });
                }

                for (let i = vfxRings.length - 1; i >= 0; i--) {
                    const rg = vfxRings[i];
                    rg.r += (rg.maxR - rg.r) * 0.11;
                    rg.life -= 0.032;
                    if (rg.life <= 0) { vfxRings.splice(i, 1); continue; }
                    ctx.save();
                    ctx.globalAlpha = rg.life * 0.75;
                    ctx.strokeStyle = rg.color;
                    ctx.lineWidth = 5 * rg.life;
                    ctx.beginPath();
                    ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.restore();
                }

                for (let i = vfxParticles.length - 1; i >= 0; i--) {
                    const p = vfxParticles[i];
                    if (p.shape === "bubble") {
                        p.wobble = (p.wobble ?? 0) + (p.wobbleSpeed ?? 0.09);
                        p.vx *= 0.965;
                        p.vy = p.vy * 0.975 - 0.085;
                        p.x += p.vx + Math.sin(p.wobble) * 0.85;
                        p.y += p.vy;
                    } else {
                        p.x += p.vx;
                        p.y += p.vy;
                        if (p.shape === "spark") p.vy += 0.16;
                        else { p.vx *= 0.97; p.vy *= 0.97; }
                    }
                    p.life -= p.decay;
                    if (p.life <= 0 || (p.shape === "bubble" && p.y < -30)) {
                        vfxParticles.splice(i, 1);
                        continue;
                    }

                    ctx.save();
                    ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
                    ctx.translate(p.x, p.y);
                    if (p.shape === "bubble") {
                        const r = p.size;
                        const fillGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
                        fillGrad.addColorStop(0, "rgba(255, 255, 255, 0.42)");
                        fillGrad.addColorStop(0.55, "rgba(186, 230, 253, 0.14)");
                        fillGrad.addColorStop(1, "rgba(224, 247, 255, 0.36)");
                        ctx.fillStyle = fillGrad;
                        ctx.beginPath();
                        ctx.arc(0, 0, r, 0, Math.PI * 2);
                        ctx.fill();

                        ctx.strokeStyle = p.tint ?? "rgba(224, 247, 255, 0.85)";
                        ctx.lineWidth = Math.max(1, r * 0.13);
                        ctx.stroke();

                        ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
                        ctx.beginPath();
                        ctx.ellipse(-r * 0.34, -r * 0.34, Math.max(0.9, r * 0.28), Math.max(0.6, r * 0.17), -Math.PI / 4, 0, Math.PI * 2);
                        ctx.fill();

                        ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
                        ctx.beginPath();
                        ctx.arc(r * 0.32, r * 0.34, Math.max(0.5, r * 0.1), 0, Math.PI * 2);
                        ctx.fill();
                    } else if (p.shape === "diamond") {
                        ctx.fillStyle = p.color;
                        ctx.rotate(Math.PI / 4);
                        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
                    } else if (p.shape === "star") {
                        ctx.fillStyle = p.color;
                        ctx.beginPath();
                        const r1 = p.size;
                        const r2 = p.size * 0.35;
                        for (let k = 0; k < 8; k++) {
                            const rad = k % 2 === 0 ? r1 : r2;
                            const a = (k * Math.PI) / 4;
                            if (k === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
                            else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
                        }
                        ctx.closePath();
                        ctx.fill();
                    } else {
                        ctx.fillStyle = p.color;
                        ctx.beginPath();
                        ctx.arc(0, 0, p.size * 0.65, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    ctx.restore();
                }

                vfxRafId = requestAnimationFrame(frame);
            }
            vfxRafId = requestAnimationFrame(frame);
        }

        // ================= BOOSTER PACK ARTWORKS & SHARED CARD RENDERING =================
        function buildPackCoverSvg(pack: PackMeta): string {
            const uid = ++svgUid;
            if (pack.packId === "pack02") {
                return `<svg class="pk-foil-art-svg" viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
                    <defs>
                        <radialGradient id="pbg${uid}" cx="50%" cy="35%" r="70%"><stop offset="0%" stop-color="#a7f3d0"/><stop offset="48%" stop-color="#0d9488"/><stop offset="100%" stop-color="#042f2e"/></radialGradient>
                        <linearGradient id="pfish${uid}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#ffffff"/><stop offset="45%" stop-color="#6ee7b7"/><stop offset="100%" stop-color="#047857"/></linearGradient>
                    </defs>
                    <rect width="200" height="280" fill="url(#pbg${uid})"/>
                    <polygon points="30,0 75,0 130,280 70,280" fill="rgba(255,255,255,0.14)"/>
                    <polygon points="110,0 150,0 190,280 155,280" fill="rgba(167,243,208,0.16)"/>
                    <circle cx="100" cy="130" r="68" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>
                    <path d="M12 182 Q65 152 105 178 T192 168" fill="none" stroke="#a7f3d0" stroke-width="5" opacity="0.7"/>
                    <path d="M35 155 C62 96, 134 86, 168 124 C144 166, 78 178, 35 155 Z" fill="url(#pfish${uid})" stroke="#022c22" stroke-width="3"/>
                    <path d="M40 152 L14 134 L25 156 L16 178 Z" fill="#6ee7b7" stroke="#022c22" stroke-width="2.5"/>
                    <path d="M84 102 C102 74, 126 78, 124 104 Z" fill="#a7f3d0" stroke="#022c22" stroke-width="2"/>
                    <circle cx="144" cy="122" r="6" fill="#fff"/><circle cx="146" cy="122" r="3" fill="#022c22"/>
                    <circle cx="52" cy="76" r="5" fill="#fff" opacity="0.8"/><circle cx="152" cy="84" r="3.5" fill="#fef08a"/>
                </svg>`;
            }
            if (pack.packId === "pack03") {
                return `<svg class="pk-foil-art-svg" viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
                    <defs>
                        <radialGradient id="pbg${uid}" cx="50%" cy="38%" r="72%"><stop offset="0%" stop-color="#818cf8"/><stop offset="45%" stop-color="#1e1b4b"/><stop offset="100%" stop-color="#030712"/></radialGradient>
                        <linearGradient id="pfish${uid}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#f0abfc"/><stop offset="50%" stop-color="#6366f1"/><stop offset="100%" stop-color="#38bdf8"/></linearGradient>
                    </defs>
                    <rect width="200" height="280" fill="url(#pbg${uid})"/>
                    <circle cx="100" cy="126" r="74" fill="rgba(192,132,252,0.18)" stroke="rgba(196,181,253,0.42)" stroke-width="2"/>
                    <path d="M100 54 C132 76, 136 128, 100 158 C64 128, 68 76, 100 54 Z" fill="url(#pfish${uid})" stroke="#090d26" stroke-width="3"/>
                    <path d="M84 148 Q64 186 48 214 M94 154 Q84 196 76 226 M106 154 Q116 196 124 226 M116 148 Q136 186 152 214" fill="none" stroke="#c4b5fd" stroke-width="5" stroke-linecap="round"/>
                    <circle cx="88" cy="118" r="7" fill="#fef08a"/><circle cx="112" cy="118" r="7" fill="#fef08a"/>
                    <circle cx="88" cy="118" r="3" fill="#090d26"/><circle cx="112" cy="118" r="3" fill="#090d26"/>
                    <circle cx="36" cy="82" r="5" fill="#fef08a"/><circle cx="164" cy="96" r="4" fill="#38bdf8"/><circle cx="152" cy="172" r="6" fill="#f0abfc" opacity="0.7"/>
                </svg>`;
            }
            if (pack.packId === "pack04") {
                return `<svg class="pk-foil-art-svg" viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
                    <defs>
                        <radialGradient id="pbg${uid}" cx="50%" cy="32%" r="72%"><stop offset="0%" stop-color="#fda4af"/><stop offset="48%" stop-color="#0ea5e9"/><stop offset="100%" stop-color="#075985"/></radialGradient>
                        <linearGradient id="pfish${uid}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#e0f2fe"/><stop offset="50%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#0369a1"/></linearGradient>
                    </defs>
                    <rect width="200" height="280" fill="url(#pbg${uid})"/>
                    <path d="M24 230 L24 166 M24 190 L8 172 M176 230 L176 158 M176 184 L192 164" stroke="#fb7185" stroke-width="10" stroke-linecap="round"/>
                    <circle cx="100" cy="128" r="68" fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.45)" stroke-width="2"/>
                    <path d="M28 144 C56 88, 138 86, 174 134 C146 174, 68 178, 28 144 Z" fill="url(#pfish${uid})" stroke="#082f49" stroke-width="3"/>
                    <path d="M32 142 L8 118 L18 144 L10 168 Z" fill="#38bdf8" stroke="#082f49" stroke-width="2.5"/>
                    <circle cx="90" cy="118" r="4" fill="#fff"/><circle cx="106" cy="114" r="3.5" fill="#fff"/><circle cx="118" cy="126" r="4" fill="#fff"/>
                    <circle cx="152" cy="130" r="6" fill="#fff"/><circle cx="154" cy="130" r="3" fill="#082f49"/>
                </svg>`;
            }
            if (pack.packId === "pack05") {
                return `<svg class="pk-foil-art-svg" viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
                    <defs>
                        <radialGradient id="pbg${uid}" cx="50%" cy="35%" r="72%"><stop offset="0%" stop-color="#fef08a"/><stop offset="42%" stop-color="#dc2626"/><stop offset="100%" stop-color="#0f172a"/></radialGradient>
                        <linearGradient id="pfish${uid}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#fef08a"/><stop offset="48%" stop-color="#f97316"/><stop offset="100%" stop-color="#7f1d1d"/></linearGradient>
                    </defs>
                    <rect width="200" height="280" fill="url(#pbg${uid})"/>
                    <polygon points="100,48 164,84 152,174 100,208 48,174 36,84" fill="rgba(15,23,42,0.45)" stroke="#fde047" stroke-width="3"/>
                    <path d="M30 144 C64 88, 144 92, 174 134 L148 144 L168 160 C138 178, 66 178, 30 144 Z" fill="url(#pfish${uid})" stroke="#1e293b" stroke-width="3"/>
                    <path d="M84 102 L106 64 L118 102 Z" fill="#fef08a" stroke="#1e293b" stroke-width="2.5"/>
                    <circle cx="144" cy="124" r="6" fill="#fef08a"/><circle cx="146" cy="124" r="3" fill="#0f172a"/>
                </svg>`;
            }
            return `<svg class="pk-foil-art-svg" viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
                <defs>
                    <radialGradient id="pbg${uid}" cx="50%" cy="30%" r="75%"><stop offset="0%" stop-color="#bae6fd"/><stop offset="44%" stop-color="#0284c7"/><stop offset="100%" stop-color="#0c1d4a"/></radialGradient>
                    <linearGradient id="pfish${uid}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#ffffff"/><stop offset="42%" stop-color="#7cf3ff"/><stop offset="100%" stop-color="#1d4ed8"/></linearGradient>
                </defs>
                <rect width="200" height="280" fill="url(#pbg${uid})"/>
                <polygon points="20,0 74,0 132,280 62,280" fill="rgba(255,255,255,0.16)"/>
                <polygon points="108,0 154,0 198,280 156,280" fill="rgba(124,243,255,0.18)"/>
                <circle cx="100" cy="128" r="70" fill="rgba(255,255,255,0.12)" stroke="rgba(186,230,253,0.55)" stroke-width="2.5"/>
                <path d="M26 146 C58 92, 132 88, 168 122 L192 114 L166 134 C138 172, 66 178, 26 146 Z" fill="url(#pfish${uid})" stroke="#082f49" stroke-width="3"/>
                <path d="M30 144 L6 116 L18 144 L8 174 Z" fill="#7cf3ff" stroke="#082f49" stroke-width="2.5"/>
                <path d="M74 102 C92 64, 128 66, 134 104 Z" fill="#e0f2fe" stroke="#082f49" stroke-width="2.5"/>
                <circle cx="146" cy="122" r="6" fill="#ffffff"/><circle cx="148" cy="122" r="3" fill="#082f49"/>
                <path d="M44 74 L48 82 L56 83 L50 88 L51 96 L44 92 L37 96 L38 88 L32 83 L40 82 Z" fill="#fef08a"/>
                <circle cx="158" cy="78" r="4" fill="#ffffff" opacity="0.85"/>
            </svg>`;
        }

        function renderFoilPackHtml(pack: PackMeta, subText = "5 CARDS"): string {
            return `
                <div class="pk-foil-pack" style="--pack-bg:${pack.bg}; --pack-glow:${pack.glow};">
                    <div class="pk-foil-shell">
                        <div class="pk-crimp-bar is-top"></div>
                        <div class="pk-foil-gloss"></div>
                        <div class="pk-foil-art-layer">
                            ${buildPackCoverSvg(pack)}
                            <div class="pk-pack-header-strip">${escapeHtml(HABITAT_LABELS[pack.habitat])}</div>
                            <div class="pk-pack-title-plate">
                                <div class="pk-pack-title-main">${escapeHtml(pack.packName)}</div>
                                <div class="pk-pack-title-sub">${escapeHtml(subText)}</div>
                            </div>
                        </div>
                        <div class="pk-crimp-bar is-bottom"></div>
                    </div>
                </div>
            `;
        }

        function renderDrawnCardHtml(card: DrawnCard, interactive = true): string {
            const rarity = card.fish.currentRarity;
            const rClass = rarity === "?R" || rarity === "!R"
                ? "rarity-exr"
                : `rarity-${rarity.toLowerCase()}`;
            return `
                <div class="pk-tcg-card ${rClass} ${interactive ? "is-interactive" : ""}">
                    ${renderFishCardHtml(card.fish)}
                    <div class="pk-tcg-holo"></div>
                    ${card.isNew ? `<div class="pk-new-badge">NEW</div>` : ""}
                </div>
            `;
        }

        function attachCardTilt(cardEl: HTMLElement): void {
            cardEl.addEventListener("pointermove", (e) => {
                const rect = cardEl.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;
                const px = (e.clientX - rect.left) / rect.width;
                const py = (e.clientY - rect.top) / rect.height;
                cardEl.style.setProperty("--rx", `${((0.5 - py) * 24).toFixed(1)}deg`);
                cardEl.style.setProperty("--ry", `${((px - 0.5) * 24).toFixed(1)}deg`);
                cardEl.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
                cardEl.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
            });
            cardEl.addEventListener("pointerleave", () => {
                cardEl.style.setProperty("--rx", "0deg");
                cardEl.style.setProperty("--ry", "0deg");
                cardEl.style.setProperty("--mx", "50%");
                cardEl.style.setProperty("--my", "50%");
            });
        }

        // ================= VIEW HELPERS =================
        const coinsEl = q<HTMLElement>("#pkCoinsVal");
        const totalPacksEl = q<HTMLElement>("#pkTotalPacksVal");
        const spotlightEl = q<HTMLElement>("#pkSpotlight");
        const gachaBgEl = q<HTMLElement>("#pkGachaBg");
        const carouselTrackEl = q<HTMLElement>("#pkCarouselTrack");
        const carouselDotsEl = q<HTMLElement>("#pkCarouselDots");
        const gradePillsEl = q<HTMLElement>("#pkGradePills");
        const packDescEl = q<HTMLElement>("#pkPackDescLine");
        const openOneBtn = q<HTMLButtonElement>("#pkOpenOneBtn");
        const openOneSub = q<HTMLElement>("#pkOpenOneSub");
        const openTenBtn = q<HTMLButtonElement>("#pkOpenTenBtn");
        const openTenSub = q<HTMLElement>("#pkOpenTenSub");
        const flashOverlayEl = q<HTMLElement>("#pkFlashOverlay");

        function triggerWhiteFlash(): void {
            flashOverlayEl.classList.remove("is-flashing");
            void flashOverlayEl.offsetWidth;
            flashOverlayEl.classList.add("is-flashing");
        }

        function setGachaMode(active: boolean, maxRank = 1): void {
            root!.classList.toggle("is-gacha-mode", active);
            gachaBgEl.className = "pk-bg-gacha";
            if (active) {
                if (maxRank >= 4) gachaBgEl.classList.add("tier-exr");
                else if (maxRank >= 3) gachaBgEl.classList.add("tier-sr");
            }
        }

        function switchView(viewId: string): void {
            root!.querySelectorAll<HTMLElement>(".pk-view").forEach((el) => {
                el.classList.toggle("is-active", el.id === viewId);
            });
        }

        // ================= VIEW 1: PACK SERIES SELECT =================
        function renderAllSelect(): void {
            coinsEl.textContent = getCoins().toLocaleString();
            totalPacksEl.textContent = getTotalUnopenedPacks().toLocaleString();

            const currentPack = PACK_DEFS[selectedIdx];
            spotlightEl.style.setProperty("--pk-theme-glow", currentPack.glow);

            const counts = getPackCounts(currentPack.packId);
            if (counts[selectedGrade] === 0) {
                const avail = PACK_RARITIES.find((g) => counts[g] > 0);
                if (avail) selectedGrade = avail;
            }

            const n = PACK_DEFS.length;
            carouselTrackEl.innerHTML = PACK_DEFS.map((p, idx) => {
                let offset = idx - selectedIdx;
                if (offset > n / 2) offset -= n;
                if (offset < -n / 2) offset += n;
                let posClass = "is-far-right";
                if (offset === 0) posClass = "is-center";
                else if (offset === -1) posClass = "is-left";
                else if (offset === 1) posClass = "is-right";
                else if (offset < -1) posClass = "is-far-left";

                const total = getPackTotal(p.packId);
                return `
                    <div class="pk-pack-slot ${posClass} ${total === 0 ? "is-empty" : ""}" data-idx="${idx}">
                        <div class="pk-pack-slot-pack">${renderFoilPackHtml(p, "5 CARDS")}</div>
                        <div class="pk-slot-count-pill ${total > 0 ? "has-packs" : ""}">所持 ×${total}</div>
                    </div>
                `;
            }).join("");

            carouselTrackEl.querySelectorAll<HTMLElement>(".pk-pack-slot").forEach((slot) => {
                slot.addEventListener("click", () => {
                    const idx = Number(slot.dataset.idx);
                    if (idx !== selectedIdx) {
                        playClickSfx();
                        selectedIdx = idx;
                        renderAllSelect();
                    }
                });
            });

            carouselDotsEl.innerHTML = PACK_DEFS.map((_, idx) =>
                `<button type="button" class="pk-cdot ${idx === selectedIdx ? "is-active" : ""}" data-idx="${idx}" aria-label="パック ${idx + 1}"></button>`,
            ).join("");
            carouselDotsEl.querySelectorAll<HTMLButtonElement>(".pk-cdot").forEach((dot) => {
                dot.addEventListener("click", () => {
                    playClickSfx();
                    selectedIdx = Number(dot.dataset.idx);
                    renderAllSelect();
                });
            });

            gradePillsEl.innerHTML = PACK_RARITIES.map((g) => {
                const qty = counts[g];
                const gCls = g === "?R" ? "grade-exr" : `grade-${g.toLowerCase()}`;
                return `
                    <button type="button" class="pk-grade-pill ${gCls} ${selectedGrade === g ? "is-selected" : ""} ${qty > 0 ? "has-qty" : ""}" data-grade="${g}">
                        <span>${GRADE_META[g].label}</span>
                        <span class="pk-grade-num">×${qty}</span>
                    </button>
                `;
            }).join("");

            gradePillsEl.querySelectorAll<HTMLButtonElement>(".pk-grade-pill").forEach((btn) => {
                btn.addEventListener("click", () => {
                    playClickSfx();
                    selectedGrade = btn.dataset.grade as PackRarity;
                    renderAllSelect();
                });
            });

            const registeredIds = getFishIdsByPack(currentPack.packId);
            const selectedQty = counts[selectedGrade];
            const seriesTotal = getPackTotal(currentPack.packId);
            const hasCards = registeredIds.length > 0;

            packDescEl.textContent = hasCards
                ? `${currentPack.packName}（${GRADE_META[selectedGrade].full}）｜ ${GRADE_META[selectedGrade].desc}（収録 ${registeredIds.length} 種）`
                : `${currentPack.packName} ｜ 収録カード準備中（cards.ts に未登録）`;

            openOneBtn.disabled = !hasCards || selectedQty < 1;
            openOneSub.textContent = !hasCards
                ? "収録カード準備中"
                : selectedQty >= 1
                ? `${GRADE_META[selectedGrade].label} ×1 消費 / 5枚`
                : "パック不足（音ゲーで獲得）";

            openTenBtn.disabled = !hasCards || seriesTotal < 10;
            openTenSub.textContent = !hasCards
                ? "収録カード準備中"
                : seriesTotal >= 10
                ? "10パック消費 / 50枚"
                : `あと ${10 - seriesTotal} パック必要`;
        }

        // ================= FINAL CONFIRMATION MODAL =================
        const confirmModal = q<HTMLElement>("#pkConfirmModal");
        const confirmOkBtn = q<HTMLButtonElement>("#pkConfirmOkBtn");

        function openConfirmModal(mode: "single" | "ten"): void {
            const pack = PACK_DEFS[selectedIdx];
            if (getFishIdsByPack(pack.packId).length === 0) return;
            const counts = getPackCounts(pack.packId);
            const totalSeriesQty = getPackTotal(pack.packId);
            if (mode === "single" && counts[selectedGrade] < 1) return;
            if (mode === "ten" && totalSeriesQty < 10) return;

            pendingConfirm = { mode };
            q("#pkConfirmPackName").textContent = pack.packName;
            if (mode === "single") {
                q("#pkConfirmCost").textContent = `${GRADE_META[selectedGrade].full} ×1`;
                q("#pkConfirmRemain").textContent = `${counts[selectedGrade]} → ${counts[selectedGrade] - 1} パック`;
                q("#pkConfirmCards").textContent = "5枚";
                confirmOkBtn.classList.remove("is-ten");
            } else {
                const sameGrade = counts[selectedGrade] >= 10;
                q("#pkConfirmCost").textContent = sameGrade
                    ? `${GRADE_META[selectedGrade].full} ×10`
                    : `${pack.packName} 計10パック`;
                q("#pkConfirmRemain").textContent = sameGrade
                    ? `${counts[selectedGrade]} → ${counts[selectedGrade] - 10} パック`
                    : `${totalSeriesQty} → ${totalSeriesQty - 10} パック`;
                q("#pkConfirmCards").textContent = "50枚（10連）";
                confirmOkBtn.classList.add("is-ten");
            }
            confirmModal.classList.add("is-open");
        }

        q("#pkConfirmCancelBtn").addEventListener("click", () => {
            playClickSfx();
            pendingConfirm = null;
            confirmModal.classList.remove("is-open");
        });
        confirmModal.addEventListener("click", (e) => {
            if (e.target === confirmModal) {
                pendingConfirm = null;
                confirmModal.classList.remove("is-open");
            }
        });
        confirmOkBtn.addEventListener("click", () => {
            if (!pendingConfirm || isConsuming) return;
            ensureAudio();
            playClickSfx();
            const { mode } = pendingConfirm;
            pendingConfirm = null;
            confirmModal.classList.remove("is-open");
            consumeAndOpen(mode);
        });

        // ================= CONSUME & DRAW VIA SHARED SAVE API =================
        function consumeAndOpen(mode: "single" | "ten"): void {
            if (isConsuming) return;
            const pack = PACK_DEFS[selectedIdx];
            if (getFishIdsByPack(pack.packId).length === 0) return;

            const counts = getPackCounts(pack.packId);
            const plan: { grade: PackRarity; take: number }[] = [];

            if (mode === "single") {
                if (counts[selectedGrade] < 1) return;
                plan.push({ grade: selectedGrade, take: 1 });
            } else {
                const order: PackRarity[] = [selectedGrade, ...PACK_RARITIES.filter((g) => g !== selectedGrade)];
                let needed = 10;
                for (const grade of order) {
                    const take = Math.min(needed, counts[grade]);
                    if (take > 0) {
                        plan.push({ grade, take });
                        needed -= take;
                    }
                    if (needed <= 0) break;
                }
                if (needed > 0) return;
            }

            isConsuming = true;
            try {
                const usedGrades: PackRarity[] = [];
                for (const step of plan) {
                    if (!consumeUnopenedPacks(pack.packId, step.grade, step.take)) {
                        return;
                    }
                    for (let i = 0; i < step.take; i++) usedGrades.push(step.grade);
                }

                const rolledIds: FishId[] = [];
                for (const grade of usedGrades) {
                    rolledIds.push(...rollPackFishIds(pack.packId, grade));
                }

                const drawn: DrawnCard[] = [];
                for (const id of rolledIds) {
                    const beforeFish = getCards(id.packId, id.fishId);
                    if (!beforeFish) continue;
                    const wasUnowned = !beforeFish.isOwned;
                    const granted = grantFish(id);
                    if (!granted) continue;
                    drawn.push({
                        id,
                        fish: granted,
                        rarity: granted.currentRarity,
                        isNew: wasUnowned,
                        newLevel: granted.level,
                    });
                }

                if (drawn.length === 0) return;

                let maxRank = 1;
                for (const card of drawn) {
                    const rank = RARITY_RANK[card.rarity] ?? 1;
                    if (rank > maxRank) maxRank = rank;
                }

                let revealCards = drawn;
                if (mode === "ten") {
                    const sorted = [...drawn].sort((a, b) => {
                        const rDiff = (RARITY_RANK[b.rarity] ?? 1) - (RARITY_RANK[a.rarity] ?? 1);
                        if (rDiff !== 0) return rDiff;
                        return (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0);
                    });
                    revealCards = sorted.slice(0, 5).reverse();
                }

                openingSession = {
                    pack,
                    mode,
                    gradeLabel: mode === "single" ? GRADE_META[usedGrades[0]].full : "10連プレミアム開封",
                    cards: drawn,
                    revealCards,
                    revealIdx: 0,
                    maxRank,
                };

                triggerWhiteFlash();
                setGachaMode(true, 1);
                startRingStage();
            } finally {
                isConsuming = false;
            }
        }

        // ================= STAGE 2: 3D SPINNING PACK RING =================
        const ringViewEl = q<HTMLElement>("#pkRingView");
        const ringStageEl = q<HTMLElement>("#pkRingStage");
        const RING_COUNT = 10;
        let ringAngle = 0;
        let ringVel = 0;
        let ringDragging = false;
        let ringLastX = 0;
        let ringDragMoved = 0;
        let ringLastFrontIdx = 0;
        let ringItems: HTMLElement[] = [];

        function startRingStage(): void {
            const s = openingSession;
            if (!s) return;
            ringAngle = 0;
            ringVel = 0.045;
            ringDragging = false;
            const ringBentIdx = Math.floor(Math.random() * RING_COUNT);

            q("#pkRingHintPill").textContent = s.mode === "ten"
                ? `${s.pack.packName}（10連）｜ 左右に回してパックを選ぼう`
                : `${s.pack.packName} ｜ 左右にスワイプして好きなパックをタップ！`;

            ringStageEl.innerHTML = "";
            ringItems = [];
            for (let i = 0; i < RING_COUNT; i++) {
                const el = document.createElement("div");
                el.className = `pk-ring-item ${i === ringBentIdx ? "is-bent" : ""}`;
                el.dataset.ridx = String(i);
                el.innerHTML = renderFoilPackHtml(s.pack, s.mode === "ten" ? "10 PACKS" : "5 CARDS");
                el.addEventListener("click", () => {
                    if (ringDragMoved > 10) return;
                    const frontIdx = getFrontRingIndex();
                    if (i === frontIdx) {
                        selectPackFromRing();
                    } else {
                        const targetAngle = -(i / RING_COUNT) * Math.PI * 2;
                        let diff = targetAngle - ringAngle;
                        while (diff > Math.PI) diff -= Math.PI * 2;
                        while (diff < -Math.PI) diff += Math.PI * 2;
                        ringVel = diff * 0.18;
                    }
                });
                ringStageEl.appendChild(el);
                ringItems.push(el);
            }

            switchView("pkRingView");
            cancelAnimationFrame(ringRafId);
            ringLoop();
        }

        function getFrontRingIndex(): number {
            const step = (Math.PI * 2) / RING_COUNT;
            const norm = ((-ringAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
            return Math.round(norm / step) % RING_COUNT;
        }

        function ringLoop(): void {
            if (!root!.isConnected || !ringViewEl.classList.contains("is-active")) return;
            if (!ringDragging) {
                ringAngle += ringVel;
                ringVel *= 0.93;
                if (Math.abs(ringVel) < 0.0008) {
                    const step = (Math.PI * 2) / RING_COUNT;
                    const snapped = Math.round(ringAngle / step) * step;
                    ringAngle += (snapped - ringAngle) * 0.14;
                }
            }

            const frontIdx = getFrontRingIndex();
            if (frontIdx !== ringLastFrontIdx) {
                ringLastFrontIdx = frontIdx;
                playTickSfx();
            }

            const stageW = ringStageEl.clientWidth || 960;
            const radiusX = Math.min(stageW * 0.36, 390);
            const radiusZ = 240;

            for (let i = 0; i < RING_COUNT; i++) {
                const theta = ringAngle + (i / RING_COUNT) * Math.PI * 2;
                const sinT = Math.sin(theta);
                const cosT = Math.cos(theta);
                const x = sinT * radiusX;
                const z = (cosT - 1) * radiusZ;
                const scale = 0.62 + (cosT + 1) * 0.24;
                const y = (1 - cosT) * 18 - (i === frontIdx ? 10 : 0);
                const rotY = -sinT * 28;
                const opacity = 0.35 + (cosT + 1) * 0.325;

                const el = ringItems[i];
                el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) scale(${scale.toFixed(3)}) rotateY(${rotY.toFixed(1)}deg)`;
                el.style.zIndex = String(Math.round((cosT + 1) * 50));
                el.style.opacity = opacity.toFixed(2);
                el.classList.toggle("is-front-highlight", i === frontIdx);
            }

            ringRafId = requestAnimationFrame(ringLoop);
        }

        ringViewEl.addEventListener("pointerdown", (e) => {
            if ((e.target as HTMLElement | null)?.closest("button")) return;
            ringDragging = true;
            ringLastX = e.clientX;
            ringDragMoved = 0;
            ringVel = 0;
        });

        ringViewEl.addEventListener("pointermove", (e) => {
            if (!ringDragging) return;
            const dx = e.clientX - ringLastX;
            ringLastX = e.clientX;
            ringDragMoved += Math.abs(dx);
            ringAngle += dx * 0.0052;
            ringVel = dx * 0.0042;
        });

        ringViewEl.addEventListener("pointerup", () => { ringDragging = false; });

        function selectPackFromRing(): void {
            cancelAnimationFrame(ringRafId);
            playClickSfx();
            emitBurstExplosion("C");
            startTearStage();
        }

        q("#pkRingChooseBtn").addEventListener("click", selectPackFromRing);
        q("#pkRingSkipBtn").addEventListener("click", () => {
            cancelAnimationFrame(ringRafId);
            playClickSfx();
            showResultSummary();
        });

        // ================= STAGE 3: FOIL PACK TEAR =================
        const tearCameraEl = q<HTMLElement>("#pkTearCamera");
        const tearPackWrapEl = q<HTMLElement>("#pkTearPackWrap");
        const tearLightCurtainEl = q<HTMLElement>("#pkTearLightCurtain");
        const tearInnerStackEl = q<HTMLElement>("#pkTearInnerStack");
        const tearTopCapEl = q<HTMLElement>("#pkTearTopCap");
        const tearBottomBodyEl = q<HTMLElement>("#pkTearBottomBody");
        const tearPackContentEl = q<HTMLElement>("#pkTearPackContent");
        const tearSlitLayerEl = q<HTMLElement>("#pkTearSlitLayer");
        const tearSlitCutEl = q<HTMLElement>("#pkTearSlitCut");
        const tearBladeTipEl = q<HTMLElement>("#pkTearBladeTip");
        const tearSnapSlashEl = q<HTMLElement>("#pkTearSnapSlash");
        const tearSeamEl = q<HTMLElement>("#pkTearSeam");
        const tearGuideProgressEl = q<HTMLElement>("#pkTearGuideProgress");
        const tearFingerDotEl = q<HTMLElement>("#pkTearFingerDot");
        const tearHintPillEl = q<HTMLElement>("#pkTearHintPill");

        let tearProgress = 0;
        let tearLastAudioProgress = 0;
        let tearDir: "ltr" | "rtl" = "ltr";
        let isDraggingTear = false;
        let tearCompleted = false;
        let isPackFlippedBack = false;

        function resetSlitVisual(smooth = false): void {
            tearProgress = 0;
            tearLastAudioProgress = 0;
            tearSlitCutEl.classList.toggle("is-resetting", smooth);
            tearSlitCutEl.style.width = "0%";
            tearSlitCutEl.style.opacity = "0";
            tearSlitCutEl.style.setProperty("--slit-open", "3px");
            tearSlitCutEl.style.setProperty("--slit-leak", "0");
            tearBladeTipEl.classList.remove("is-active");
            tearGuideProgressEl.style.width = "0%";
            tearSeamEl.classList.remove("is-slicing");
            tearFingerDotEl.classList.remove("is-hidden");
            tearFingerDotEl.classList.add("is-idle");
            tearFingerDotEl.style.left = "4%";
            tearPackWrapEl.style.transform = "";
            tearPackWrapEl.classList.remove("is-tearing");
        }

        function startTearStage(): void {
            clearAllTimers();
            const s = openingSession;
            if (!s) return;
            tearProgress = 0;
            tearLastAudioProgress = 0;
            tearDir = "ltr";
            isDraggingTear = false;
            tearCompleted = false;
            isPackFlippedBack = false;

            setGachaMode(true, s.maxRank);

            tearCameraEl.classList.remove("is-zoom-out", "is-pullback");
            tearPackWrapEl.classList.remove("is-tearing", "is-cap-off", "is-opened", "is-ten-mode", "is-flipped-back");
            tearPackWrapEl.style.transform = "";
            if (s.mode === "ten") tearPackWrapEl.classList.add("is-ten-mode");

            tearInnerStackEl.className = "pk-tear-inner-stack";
            tearLightCurtainEl.className = "pk-tear-light-curtain";
            tearSlitLayerEl.className = "pk-tear-slit-layer";
            if (s.maxRank >= 4) {
                tearInnerStackEl.classList.add("tier-exr");
                tearLightCurtainEl.classList.add("tier-exr");
                tearSlitLayerEl.classList.add("tier-exr");
            } else if (s.maxRank >= 3) {
                tearInnerStackEl.classList.add("tier-sr");
                tearLightCurtainEl.classList.add("tier-sr");
                tearSlitLayerEl.classList.add("tier-sr");
            }

            tearTopCapEl.classList.remove("is-detaching-ltr", "is-detaching-rtl");
            tearTopCapEl.style.transform = "";
            tearTopCapEl.style.background = s.pack.bg;
            tearBottomBodyEl.style.background = s.pack.bg;
            tearSnapSlashEl.classList.remove("is-firing");
            tearSeamEl.style.display = "flex";
            resetSlitVisual(false);

            tearHintPillEl.textContent = s.mode === "ten"
                ? `${s.pack.packName}（10連）｜ 上部のラインを端までなぞって切り開こう！`
                : `${s.pack.packName} ｜ 上部のラインを端までなぞって切り開こう！`;

            tearPackContentEl.innerHTML = `
                ${buildPackCoverSvg(s.pack)}
                <div class="pk-pack-header-strip">${escapeHtml(HABITAT_LABELS[s.pack.habitat])}</div>
                <div class="pk-pack-title-plate">
                    <div class="pk-pack-title-main">${escapeHtml(s.pack.packName)}</div>
                    <div class="pk-pack-title-sub">${s.mode === "ten" ? "10 PACKS / 50 CARDS" : "5 CARDS"}</div>
                </div>
            `;

            switchView("pkTearView");
        }

        function completeTear(): void {
            if (tearCompleted) return;
            tearCompleted = true;
            isDraggingTear = false;
            clearAllTimers();

            const s = openingSession;
            const maxRank = s ? s.maxRank : 1;
            const packRect = tearPackWrapEl.getBoundingClientRect();

            // Phase 1 (0ms): Slit completes 100% end-to-end + horizontal light slash + bubble burst
            tearSlitCutEl.classList.remove("is-resetting");
            tearSlitCutEl.style.width = "100%";
            tearSlitCutEl.style.opacity = "1";
            tearSlitCutEl.style.setProperty("--slit-open", "7px");
            tearSlitCutEl.style.setProperty("--slit-leak", "1");
            tearBladeTipEl.classList.remove("is-active");
            tearSeamEl.style.display = "none";
            tearPackWrapEl.style.transform = "";
            tearPackWrapEl.classList.remove("is-flipped-back");

            tearSnapSlashEl.classList.remove("is-firing");
            void tearSnapSlashEl.offsetWidth;
            tearSnapSlashEl.classList.add("is-firing");

            playTearSnapSfx();
            playBubbleBurstSfx();
            emitSlitLineBurst(packRect, maxRank);
            emitBubbleBurst(packRect, maxRank, 44, false);

            // Phase 2 (140ms): Pull camera back & detach top cap + bubble torrent
            scheduleTimer(() => {
                if (!root!.isConnected || !openingSession) return;
                tearSlitCutEl.style.opacity = "0";
                tearCameraEl.classList.add("is-pullback");
                tearPackWrapEl.classList.add("is-cap-off");
                tearTopCapEl.classList.add(tearDir === "rtl" ? "is-detaching-rtl" : "is-detaching-ltr");
                emitBubbleBurst(tearPackWrapEl.getBoundingClientRect(), maxRank, 56, true);
                playTearSfx(maxRank);
            }, 140);

            // Phase 3 (560ms): Drop pack body & elevate 5-card stack
            scheduleTimer(() => {
                if (!root!.isConnected || !openingSession) return;
                tearPackWrapEl.classList.add("is-opened");
                emitBurstExplosion(maxRank >= 4 ? "?R" : maxRank >= 3 ? "SR" : "R");
                triggerWhiteFlash();
            }, 560);

            // Phase 4 (1220ms): Transition to edge-peek card stack reveal
            scheduleTimer(() => {
                if (!root!.isConnected || !openingSession) return;
                startRevealStage();
            }, 1220);
        }

        function updateTearPointer(clientX: number): void {
            const packRect = tearPackWrapEl.getBoundingClientRect();
            if (packRect.width <= 0) return;
            const rawX = (clientX - packRect.left) / packRect.width;
            const norm = tearDir === "rtl" ? 1 - rawX : rawX;
            const p = Math.max(0, Math.min(1, norm));
            const prev = tearProgress;
            tearProgress = Math.max(tearProgress, p);

            const pct = `${(tearProgress * 100).toFixed(1)}%`;
            const tipPct = `${((tearDir === "rtl" ? 1 - tearProgress : tearProgress) * 100).toFixed(1)}%`;

            tearSlitCutEl.style.width = pct;
            tearSlitCutEl.style.opacity = tearProgress > 0.01 ? "1" : "0";
            tearSlitCutEl.style.setProperty("--slit-open", `${(2.5 + tearProgress * 3.8).toFixed(1)}px`);
            tearSlitCutEl.style.setProperty("--slit-leak", (0.28 + tearProgress * 0.72).toFixed(2));
            tearGuideProgressEl.style.width = pct;

            tearBladeTipEl.style.left = tipPct;
            tearBladeTipEl.classList.toggle("is-active", tearProgress > 0.01);

            const tilt = (tearDir === "rtl" ? -1 : 1) * (tearProgress * 1.4);
            tearPackWrapEl.style.transform = `rotateZ(${tilt.toFixed(2)}deg)`;

            const delta = tearProgress - prev;
            if (delta > 0.004) {
                const cutClientX = packRect.left + packRect.width * (tearDir === "rtl" ? 1 - tearProgress : tearProgress);
                const cutClientY = packRect.top + packRect.height * 0.18;
                const maxRank = openingSession ? openingSession.maxRank : 1;
                emitCutSparks(cutClientX, cutClientY, Math.min(8, Math.max(2, Math.round(delta * 85))), maxRank, tearDir);
                if (tearProgress - tearLastAudioProgress >= 0.045) {
                    tearLastAudioProgress = tearProgress;
                    playRipStepSfx(tearProgress);
                }
            }

            if (tearProgress >= 0.94) completeTear();
        }

        tearSeamEl.addEventListener("pointerdown", (e) => {
            if (tearCompleted || isPackFlippedBack) return;
            ensureAudio();
            const packRect = tearPackWrapEl.getBoundingClientRect();
            const rawX = (e.clientX - packRect.left) / packRect.width;
            tearDir = rawX > 0.62 ? "rtl" : "ltr";
            tearSlitLayerEl.classList.toggle("is-rtl", tearDir === "rtl");
            tearGuideProgressEl.style.left = tearDir === "rtl" ? "auto" : "0";
            tearGuideProgressEl.style.right = tearDir === "rtl" ? "0" : "auto";

            isDraggingTear = true;
            tearProgress = 0;
            tearLastAudioProgress = 0;
            tearSlitCutEl.classList.remove("is-resetting");
            tearPackWrapEl.classList.add("is-tearing");
            tearSeamEl.classList.add("is-slicing");
            tearFingerDotEl.classList.remove("is-idle");
            tearFingerDotEl.classList.add("is-hidden");
            tearSeamEl.setPointerCapture(e.pointerId);
            updateTearPointer(e.clientX);
        });

        tearSeamEl.addEventListener("pointermove", (e) => {
            if (!isDraggingTear || tearCompleted) return;
            updateTearPointer(e.clientX);
        });

        tearSeamEl.addEventListener("pointerup", () => {
            if (!isDraggingTear || tearCompleted) return;
            isDraggingTear = false;
            if (tearProgress >= 0.88) {
                completeTear();
            } else {
                resetSlitVisual(true);
                tearHintPillEl.textContent = "端まで一気にスライドして切りきろう！";
            }
        });

        tearSeamEl.addEventListener("pointercancel", () => {
            if (!isDraggingTear || tearCompleted) return;
            isDraggingTear = false;
            resetSlitVisual(true);
        });

        q("#pkTearFlipBtn").addEventListener("click", () => {
            if (tearCompleted) return;
            playClickSfx();
            isPackFlippedBack = !isPackFlippedBack;
            tearPackWrapEl.classList.toggle("is-flipped-back", isPackFlippedBack);
            tearCameraEl.classList.toggle("is-zoom-out", isPackFlippedBack);
        });

        q("#pkTearSkipResultBtn").addEventListener("click", () => {
            clearAllTimers();
            playClickSfx();
            showResultSummary();
        });

        // ================= STAGE 4: EDGE-PEEK + CARD STACK SWIPE =================
        const stackDeckEl = q<HTMLElement>("#pkStackDeck");
        const underEls = [
            q<HTMLElement>("#pkUnderU1"),
            q<HTMLElement>("#pkUnderU2"),
            q<HTMLElement>("#pkUnderU3"),
            q<HTMLElement>("#pkUnderU4"),
        ];
        const activeCardHolderEl = q<HTMLElement>("#pkActiveCardHolder");
        const revealCounterPillEl = q<HTMLElement>("#pkRevealCounterPill");

        let dragStart: { x: number; y: number } | null = null;
        let dragDx = 0;
        let dragDy = 0;
        let isAnimatingNext = false;

        function startRevealStage(): void {
            const s = openingSession;
            if (!s) return;
            s.revealIdx = 0;
            isAnimatingNext = false;
            renderCurrentStackCard();
            stackDeckEl.classList.add("is-edge-peek");
            switchView("pkRevealView");
            scheduleTimer(() => {
                if (root!.isConnected) stackDeckEl.classList.remove("is-edge-peek");
            }, 680);
        }

        function renderCurrentStackCard(): void {
            const s = openingSession;
            if (!s) return;
            const total = s.revealCards.length;
            const card = s.revealCards[s.revealIdx];
            const rem = total - 1 - s.revealIdx;

            for (let k = 0; k < underEls.length; k++) {
                const uEl = underEls[k];
                const futureCard = s.revealCards[s.revealIdx + 1 + k];
                uEl.className = `pk-under-card u${k + 1}`;
                if (futureCard) {
                    uEl.style.opacity = String(Math.max(0.55, 1 - k * 0.14));
                    if (futureCard.rarity === "?R" || futureCard.rarity === "!R") uEl.classList.add("edge-exr");
                    else if (futureCard.rarity === "SR") uEl.classList.add("edge-sr");
                    else if (futureCard.rarity === "R") uEl.classList.add("edge-r");
                } else {
                    uEl.style.opacity = "0";
                }
            }

            playRevealSfx(card.rarity);
            if (card.rarity === "?R" || card.rarity === "!R" || card.rarity === "SR" || card.rarity === "R") {
                emitBurstExplosion(card.rarity);
            }

            activeCardHolderEl.className = "pk-active-card-holder is-entering";
            activeCardHolderEl.style.transform = "";
            activeCardHolderEl.innerHTML = renderDrawnCardHtml(card, true);
            const cardEl = activeCardHolderEl.querySelector<HTMLElement>(".pk-tcg-card");
            if (cardEl) attachCardTilt(cardEl);

            const prefix = s.mode === "ten" ? `注目 ${s.revealIdx + 1} / ${total}（全50枚）` : `${s.revealIdx + 1} / ${total}`;
            const actionText = rem > 0 ? "スワイプ・タップで次へ" : "スワイプ・タップで結果一覧へ";
            revealCounterPillEl.textContent = `${prefix} ｜ [${card.rarity}] ${card.fish.name} ｜ ${actionText}`;
        }

        function flickToNextCard(dir: "left" | "right" | "up"): void {
            if (isAnimatingNext || !openingSession) return;
            const s = openingSession;
            isAnimatingNext = true;
            playWhooshSfx();

            activeCardHolderEl.classList.remove("is-dragging", "is-entering");
            activeCardHolderEl.classList.add(
                dir === "right" ? "is-flicked-right" : dir === "up" ? "is-flicked-up" : "is-flicked-left",
            );

            scheduleTimer(() => {
                if (!root!.isConnected || !openingSession) return;
                isAnimatingNext = false;
                if (s.revealIdx + 1 < s.revealCards.length) {
                    s.revealIdx++;
                    renderCurrentStackCard();
                } else {
                    showResultSummary();
                }
            }, 240);
        }

        stackDeckEl.addEventListener("pointerdown", (e) => {
            if (isAnimatingNext) return;
            dragStart = { x: e.clientX, y: e.clientY };
            dragDx = 0;
            dragDy = 0;
            activeCardHolderEl.classList.add("is-dragging");
            stackDeckEl.setPointerCapture(e.pointerId);
        });

        stackDeckEl.addEventListener("pointermove", (e) => {
            if (!dragStart || isAnimatingNext) return;
            dragDx = e.clientX - dragStart.x;
            dragDy = e.clientY - dragStart.y;
            activeCardHolderEl.style.transform = `translate(${dragDx}px, ${dragDy * 0.65}px) rotate(${(dragDx * 0.08).toFixed(1)}deg)`;
        });

        stackDeckEl.addEventListener("pointerup", () => {
            if (!dragStart || isAnimatingNext) return;
            const dx = dragDx;
            const dy = dragDy;
            dragStart = null;
            activeCardHolderEl.classList.remove("is-dragging");
            if (Math.hypot(dx, dy) < 14) flickToNextCard("left");
            else if (dx > 55) flickToNextCard("right");
            else if (dx < -55) flickToNextCard("left");
            else if (dy < -55) flickToNextCard("up");
            else activeCardHolderEl.style.transform = "";
        });

        q("#pkRevealSkipBtn").addEventListener("click", () => {
            playClickSfx();
            showResultSummary();
        });

        // ================= STAGE 5: RESULT SHOWCASE =================
        const resultTitleEl = q<HTMLElement>("#pkResultTitle");
        const resultSubBadgeEl = q<HTMLElement>("#pkResultSubBadge");
        const resultGridWrapEl = q<HTMLElement>("#pkResultGridWrap");
        const resultGridEl = q<HTMLElement>("#pkResultGrid");
        const resultAgainBtn = q<HTMLButtonElement>("#pkResultAgainBtn");

        function showResultSummary(): void {
            const s = openingSession;
            if (!s) return;
            setGachaMode(true, s.maxRank);
            resultFilter = "all";
            root!.querySelectorAll<HTMLButtonElement>(".pk-filter-btn").forEach((b) => {
                b.classList.toggle("is-active", b.dataset.filter === "all");
            });

            resultTitleEl.textContent = `ゲットしたカード（${s.cards.length}枚）`;
            resultSubBadgeEl.textContent = `${s.pack.packName} / ${s.gradeLabel}`;
            renderResultGrid();

            const counts = getPackCounts(s.pack.packId);
            const total = getPackTotal(s.pack.packId);
            if (s.mode === "single") {
                resultAgainBtn.disabled = counts[selectedGrade] < 1;
                resultAgainBtn.textContent = `もう1パック開封 (残${counts[selectedGrade]})`;
            } else {
                resultAgainBtn.disabled = total < 10;
                resultAgainBtn.textContent = `もう10連開封 (残${total})`;
            }
            switchView("pkResultView");
        }

        function renderResultGrid(): void {
            const s = openingSession;
            if (!s) return;
            const filtered = s.cards.filter((c) => {
                if (resultFilter === "rare") return (RARITY_RANK[c.rarity] ?? 1) >= 2;
                if (resultFilter === "high") return (RARITY_RANK[c.rarity] ?? 1) >= 3;
                if (resultFilter === "new") return c.isNew;
                return true;
            });

            const isTenAll = s.mode === "ten" && resultFilter === "all";
            resultGridEl.className = `pk-result-grid ${isTenAll ? "is-ten" : ""}`;
            resultGridWrapEl.classList.toggle("is-scroll-top", filtered.length > 5);

            if (filtered.length === 0) {
                resultGridEl.innerHTML = `<div class="pk-result-empty">該当するカードがありません</div>`;
                return;
            }

            resultGridEl.innerHTML = filtered.map((card, i) => `
                <div class="pk-result-card-slot" style="animation-delay:${Math.min(i * 40, 420)}ms">
                    ${renderDrawnCardHtml(card, true)}
                </div>
            `).join("");

            resultGridEl.querySelectorAll<HTMLElement>(".pk-result-card-slot").forEach((slot, i) => {
                const cardEl = slot.querySelector<HTMLElement>(".pk-tcg-card");
                if (cardEl) attachCardTilt(cardEl);
                slot.addEventListener("click", () => {
                    playClickSfx();
                    openInspector(filtered[i]);
                });
            });
        }

        root.querySelectorAll<HTMLButtonElement>(".pk-filter-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                playClickSfx();
                const filter = btn.dataset.filter;
                if (filter === "all" || filter === "rare" || filter === "high" || filter === "new") {
                    resultFilter = filter;
                }
                root.querySelectorAll<HTMLButtonElement>(".pk-filter-btn").forEach((b) => {
                    b.classList.toggle("is-active", b === btn);
                });
                renderResultGrid();
            });
        });

        q("#pkResultBackSelectBtn").addEventListener("click", () => {
            playClickSfx();
            setGachaMode(false);
            renderAllSelect();
            switchView("pkSelectView");
        });

        resultAgainBtn.addEventListener("click", () => {
            if (!openingSession) return;
            playClickSfx();
            openConfirmModal(openingSession.mode);
        });

        // ================= MODALS =================
        const inspectorModal = q<HTMLElement>("#pkInspectorModal");
        const inspectorCardWrap = q<HTMLElement>("#pkInspectorCardWrap");

        function openInspector(card: DrawnCard): void {
            inspectorCardWrap.innerHTML = renderDrawnCardHtml(card, true);
            const cardEl = inspectorCardWrap.querySelector<HTMLElement>(".pk-tcg-card");
            if (cardEl) attachCardTilt(cardEl);

            const rarityEl = q<HTMLElement>("#pkInspRarity");
            rarityEl.textContent = `RARITY: ${card.rarity}${card.isNew ? " ★ NEW!" : ""}`;
            rarityEl.style.color = RARITY_COLOR[card.rarity] ?? "#fde047";
            q("#pkInspName").textContent = card.fish.name;
            q("#pkInspHabitat").textContent = `生息域：${HABITAT_LABELS[card.fish.habitat]}`;
            q("#pkInspEffect").textContent = `効果：${formatFishEffects(card.fish) || "なし"}`;
            q("#pkInspOwned").textContent = `現在の所持レベル：Lv.${card.fish.level || card.newLevel}`;
            inspectorModal.classList.add("is-open");
        }

        q("#pkInspectorCloseBtn").addEventListener("click", () => {
            playClickSfx();
            inspectorModal.classList.remove("is-open");
        });
        inspectorModal.addEventListener("click", (e) => {
            if (e.target === inspectorModal) inspectorModal.classList.remove("is-open");
        });

        const ratesModal = q<HTMLElement>("#pkRatesModal");
        q("#pkRatesBtn").addEventListener("click", () => {
            playClickSfx();
            const pack = PACK_DEFS[selectedIdx];
            q("#pkRatesTitle").textContent = `${pack.packName} — 提供割合・収録カード`;

            const fishIds = getFishIdsByPack(pack.packId);
            const cardRows = fishIds.length > 0
                ? fishIds.map((id) => {
                    const fish = getCards(id.packId, id.fishId);
                    if (!fish) return "";
                    const rarity = fish.currentRarity;
                    return `<tr>
                        <td style="color:${RARITY_COLOR[rarity]}; font-weight:900;">${escapeHtml(rarity)}</td>
                        <td style="font-weight:800;">${escapeHtml(fish.name)} (${escapeHtml(id.fishId)})</td>
                        <td>${escapeHtml(HABITAT_LABELS[fish.habitat])}</td>
                        <td>${escapeHtml(formatFishEffects(fish) || "なし")}</td>
                        <td>${fish.isOwned ? `Lv.${fish.level}` : "未所持"}</td>
                    </tr>`;
                }).join("")
                : `<tr><td colspan="5" class="pk-rates-empty">このパックにはまだカードが登録されていません</td></tr>`;

            q("#pkRatesBody").innerHTML = `
                <table class="pk-rates-table">
                    <thead><tr><th>パック種別</th><th>1〜4枚目</th><th>5枚目（確定枠）</th></tr></thead>
                    <tbody>
                        <tr><td>通常パック</td><td>C: 48〜80% / R: 16〜40% / SR: 3.2〜10% / ?R: 0.8〜2%</td><td>R: 72% / SR: 22% / ?R: 6%</td></tr>
                        <tr><td>R確定パック</td><td>C: 45% / R: 42% / SR: 10% / ?R: 3%</td><td>R: 65% / SR: 27% / ?R: 8%</td></tr>
                        <tr><td>SR確定パック</td><td>C: 30% / R: 45% / SR: 20% / ?R: 5%</td><td>SR: 82% / ?R: 18%</td></tr>
                        <tr><td>?R確定パック</td><td>R: 55% / SR: 35% / ?R: 10%</td><td>?R: 100%</td></tr>
                    </tbody>
                </table>
                <table class="pk-rates-table">
                    <thead><tr><th>レア</th><th>魚名</th><th>生息域</th><th>効果</th><th>所持状態</th></tr></thead>
                    <tbody>${cardRows}</tbody>
                </table>
            `;
            ratesModal.classList.add("is-open");
        });
        q("#pkRatesCloseBtn").addEventListener("click", () => {
            playClickSfx();
            ratesModal.classList.remove("is-open");
        });
        ratesModal.addEventListener("click", (e) => {
            if (e.target === ratesModal) ratesModal.classList.remove("is-open");
        });

        // ================= NAVIGATION & CONTROLS =================
        q("#pkPrevPackBtn").addEventListener("click", () => {
            playClickSfx();
            selectedIdx = (selectedIdx - 1 + PACK_DEFS.length) % PACK_DEFS.length;
            renderAllSelect();
        });
        q("#pkNextPackBtn").addEventListener("click", () => {
            playClickSfx();
            selectedIdx = (selectedIdx + 1) % PACK_DEFS.length;
            renderAllSelect();
        });
        openOneBtn.addEventListener("click", () => { ensureAudio(); playClickSfx(); openConfirmModal("single"); });
        openTenBtn.addEventListener("click", () => { ensureAudio(); playClickSfx(); openConfirmModal("ten"); });
        q("#pkMuteBtn").addEventListener("click", () => {
            muted = !muted;
            q("#pkMuteBtn").textContent = muted ? "🔇" : "🔊";
            if (!muted) playClickSfx();
        });

        const onKeyDown = (e: KeyboardEvent): void => {
            if (!q("#pkSelectView").classList.contains("is-active") || confirmModal.classList.contains("is-open")) return;
            if (e.key === "ArrowLeft") {
                selectedIdx = (selectedIdx - 1 + PACK_DEFS.length) % PACK_DEFS.length;
                renderAllSelect();
            } else if (e.key === "ArrowRight") {
                selectedIdx = (selectedIdx + 1) % PACK_DEFS.length;
                renderAllSelect();
            }
        };
        window.addEventListener("keydown", onKeyDown);

        cleanupActiveScene = () => {
            clearAllTimers();
            window.removeEventListener("keydown", onKeyDown);
            cancelAnimationFrame(bgRafId);
            cancelAnimationFrame(vfxRafId);
            cancelAnimationFrame(ringRafId);
            if (audioCtx) {
                void audioCtx.close().catch(() => {});
                audioCtx = null;
            }
            cleanupActiveScene = undefined;
        };

        startMenuBackdropLoop();
        startVfxLoop();
        renderAllSelect();
    },

    exit(): void {
        cleanupActiveScene?.();
    },
};
