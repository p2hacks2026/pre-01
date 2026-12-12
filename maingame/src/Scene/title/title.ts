import type { Scene } from "../../SceneChanger/Scene.ts";
import { getMasterVolume, isSoundMuted, setSoundMuted } from "../../settings/audioSettings.ts";
import { prepareGameDisplay, setTitleScreenActive } from "../../ui/gameDisplay.ts";
import {
    TitleBgmPlayer,
    getSharedAudioContext,
    type BgmStageKey,
} from "./bgmPlayer.ts";
import { drawUnderwaterBackdrop, UNDERWATER_PALETTES } from "../../Aquarium/overall_aquarium_graphics/underwaterBackdrop.ts";
import html from "./index.html?raw";
import dayLogoUrl from "./image/logo.png";
import nightLogoUrl from "./image/logo-night.png";
import "./style.css";

type StageKey = Extract<BgmStageKey, "ocean" | "deep">;
type FishType = "betta" | "lumi" | "school" | "manta";

const TITLE_FISH_STORAGE_KEY = "rhythmFishing_titleFish_v1";

interface SchoolFishMember {
    ox: number;
    oy: number;
    phase: number;
    size: number;
}

interface StagePalette {
    moteColor: string;
    accentGlow: string;
    fishBodyA: string;
    fishBodyB: string;
    fishFin: string;
}

interface Ripple {
    nx: number;
    ny: number;
    age: number;
    maxAge: number;
    maxR: number;
}

interface Bubble {
    x: number;
    y: number;
    r: number;
    vy: number;
    wobble: number;
    wobbleAmp: number;
}

interface Mote {
    x: number;
    y: number;
    r: number;
    vx: number;
    vy: number;
    phase: number;
}

const STAGES: Record<StageKey, StagePalette> = {
    // 朝〜夕方（5:00〜17:59）: 朝の光が差し込む海
    ocean: {
        moteColor: UNDERWATER_PALETTES.ocean.moteColor,
        accentGlow: "#fde68a",
        fishBodyA: "#ffedd5",
        fishBodyB: "#fb923c",
        fishFin: "rgba(254, 215, 170, 0.76)",
    },
    // 夜（18:00〜4:59）: 星降る深海
    deep: {
        moteColor: UNDERWATER_PALETTES.deep.moteColor,
        accentGlow: "#38bdf8",
        fishBodyA: "#cffafe",
        fishBodyB: "#38bdf8",
        fishFin: "rgba(103, 232, 249, 0.78)",
    },
};

const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
const START_ARPEGGIO = [523.25, 659.25, 783.99, 1046.5, 1318.5];

let cleanupScene: (() => void) | null = null;
let preferredBgmOn = true;
let preferredSfxOn = true;

function getStageByTimeOfDay(date = new Date()): StageKey {
    const hour = date.getHours();
    return hour >= 5 && hour < 18 ? "ocean" : "deep";
}

function isFishType(value: string | undefined | null): value is FishType {
    return value === "betta" || value === "lumi" || value === "school" || value === "manta";
}

function loadSavedFishType(): FishType {
    try {
        const saved = localStorage.getItem(TITLE_FISH_STORAGE_KEY);
        if (isFishType(saved)) return saved;
    } catch {
        // Ignore storage errors
    }
    return "betta";
}

function saveFishType(next: FishType): void {
    try {
        localStorage.setItem(TITLE_FISH_STORAGE_KEY, next);
    } catch {
        // Ignore storage errors
    }
}

export const titleScene: Scene = {
    enter(container: HTMLElement, changeScene): void {
        cleanupScene?.();
        cleanupScene = null;

        setTitleScreenActive(true);
        container.innerHTML = html;

        let stage = getStageByTimeOfDay();
        const titleLogo = container.querySelector<HTMLImageElement>("#rfish-logo");
        const syncTitleLogo = (): void => {
            if (titleLogo) titleLogo.src = stage === "ocean" ? dayLogoUrl : nightLogoUrl;
        };
        syncTitleLogo();

        const viewport = container.querySelector<HTMLElement>("#title-viewport");
        const canvas = container.querySelector<HTMLCanvasElement>("#scene-canvas");
        const titleUI = container.querySelector<HTMLElement>("#title-ui");
        const startedOverlay = container.querySelector<HTMLElement>("#started-overlay");
        const btnStart = container.querySelector<HTMLButtonElement>("#btn-start");
        const btnSettings = container.querySelector<HTMLButtonElement>("#btn-settings");
        const settingsModal = container.querySelector<HTMLElement>("#title-settings-modal");
        const btnSettingsClose = container.querySelector<HTMLButtonElement>("#btn-settings-close");
        const btnBgm = container.querySelector<HTMLButtonElement>("#btn-bgm");
        const dotBgm = container.querySelector<HTMLElement>("#dot-bgm");
        const labelBgm = container.querySelector<HTMLElement>("#label-bgm");
        const btnSfx = container.querySelector<HTMLButtonElement>("#btn-sfx");
        const dotSfx = container.querySelector<HTMLElement>("#dot-sfx");
        const labelSfx = container.querySelector<HTMLElement>("#label-sfx");
        const fishButtons = Array.from(container.querySelectorAll<HTMLButtonElement>(".fish-btn"));

        if (!viewport || !canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        // --- Scene State ---
        const events = new AbortController();
        const { signal } = events;

        const initialMuted = isSoundMuted();
        const initialVolume = getMasterVolume();
        const audible = !initialMuted && initialVolume > 0;
        let fishType: FishType = loadSavedFishType();
        let masterVolume = initialVolume;
        let bgmOn = audible ? preferredBgmOn : false;
        let sfxOn = audible ? preferredSfxOn : false;
        if (audible && !bgmOn && !sfxOn) {
            bgmOn = true;
            sfxOn = true;
            preferredBgmOn = true;
            preferredSfxOn = true;
        }
        let started = false;
        let startBloom = 0;
        let suspendedByVisibility = false;

        const syncAudioButtons = (): void => {
            btnBgm?.setAttribute("aria-pressed", String(bgmOn));
            dotBgm?.classList.toggle("is-on", bgmOn);
            if (labelBgm) labelBgm.textContent = bgmOn ? "ON" : "OFF";

            btnSfx?.setAttribute("aria-pressed", String(sfxOn));
            dotSfx?.classList.toggle("is-on", sfxOn);
            if (labelSfx) labelSfx.textContent = sfxOn ? "ON" : "OFF";
        };
        syncAudioButtons();

        const syncFishButtons = (): void => {
            fishButtons.forEach((b) => {
                const active = b.dataset.fish === fishType;
                b.classList.toggle("is-active", active);
                b.setAttribute("aria-pressed", String(active));
            });
        };
        syncFishButtons();

        const bgmPlayer = new TitleBgmPlayer();
        bgmPlayer.setStage(stage);
        bgmPlayer.setMasterVolume(masterVolume, 0.01);
        if (bgmOn) {
            bgmPlayer.preload();
            bgmPlayer.tryAutoStartIfUnlocked();
        } else {
            bgmPlayer.setEnabled(false);
        }

        const syncSharedMuteState = (): void => {
            preferredBgmOn = bgmOn;
            preferredSfxOn = sfxOn;
            if (!bgmOn && !sfxOn) {
                setSoundMuted(true);
                masterVolume = 0;
                bgmPlayer.setMasterVolume(0);
                return;
            }
            if (isSoundMuted()) {
                setSoundMuted(false);
            }
            masterVolume = getMasterVolume();
            bgmPlayer.setMasterVolume(masterVolume);
        };

        const timeSyncInterval = window.setInterval(() => {
            const nextStage = getStageByTimeOfDay();
            if (nextStage !== stage) {
                stage = nextStage;
                syncTitleLogo();
                bgmPlayer.setStage(stage);
            }
        }, 30_000);

        let attractX: number | null = null;
        let attractY: number | null = null;
        let attractTimer = 0;
        let noteIdx = 0;

        const ripples: Ripple[] = [];

        const bubbles: Bubble[] = Array.from({ length: 32 }, () => ({
            x: Math.random(),
            y: Math.random(),
            r: 1.2 + Math.random() * 3.8,
            vy: 0.03 + Math.random() * 0.055,
            wobble: Math.random() * Math.PI * 2,
            wobbleAmp: 0.002 + Math.random() * 0.005,
        }));

        const motes: Mote[] = Array.from({ length: 48 }, () => ({
            x: Math.random(),
            y: Math.random(),
            r: 0.8 + Math.random() * 2.1,
            vx: -0.004 + Math.random() * 0.008,
            vy: -0.005 + Math.random() * 0.01,
            phase: Math.random() * Math.PI * 2,
        }));

        const hero = {
            x: 0.66,
            y: 0.48,
            vx: -0.025,
            vy: 0.004,
            angle: Math.PI,
            swimPhase: 0,
        };

        const schoolFish: SchoolFishMember[] = Array.from({ length: 9 }, (_, i) => ({
            ox: ((i % 3) - 1) * 0.055 + (Math.random() - 0.5) * 0.02,
            oy: (Math.floor(i / 3) - 1) * 0.055 + (Math.random() - 0.5) * 0.02,
            phase: i * 0.85,
            size: 0.78 + (i % 3) * 0.16,
        }));

        const timers: number[] = [];

        function scheduleTimer(fn: () => void, delayMs: number): void {
            const id = window.setTimeout(fn, delayMs);
            timers.push(id);
        }

        // --- Soothing Underwater Pentatonic Synth (Web Audio API) ---
        function getAudio(): AudioContext | null {
            if (!sfxOn || masterVolume <= 0) return null;
            const ac = getSharedAudioContext();
            if (ac && ac.state === "suspended") {
                ac.resume().catch(() => {});
            }
            return ac;
        }

        function playWaterChime(freq: number, duration = 0.75, vol = 0.05): void {
            const effectiveVol = vol * masterVolume;
            if (effectiveVol <= 0.0001) return;
            const ac = getAudio();
            if (!ac) return;
            const now = ac.currentTime;
            const osc = ac.createOscillator();
            const overtone = ac.createOscillator();
            const gain = ac.createGain();
            osc.type = "sine";
            overtone.type = "triangle";
            osc.frequency.setValueAtTime(freq, now);
            overtone.frequency.setValueAtTime(freq * 2, now);

            const overGain = ac.createGain();
            overGain.gain.setValueAtTime(0.18, now);

            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(effectiveVol, now + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

            osc.connect(gain);
            overtone.connect(overGain);
            overGain.connect(gain);
            gain.connect(ac.destination);

            osc.start(now);
            overtone.start(now);
            osc.stop(now + duration + 0.03);
            overtone.stop(now + duration + 0.03);
        }

        function playTapRippleNote(): void {
            const freq = PENTATONIC[noteIdx % PENTATONIC.length];
            noteIdx = (noteIdx + 1 + Math.floor(Math.random() * 2)) % PENTATONIC.length;
            playWaterChime(freq, 0.85, 0.05);
        }

        function playStartArpeggio(): void {
            START_ARPEGGIO.forEach((f, idx) => {
                scheduleTimer(() => playWaterChime(f, 1.15, 0.048), idx * 75);
            });
        }

        // --- HiDPI Resize ---
        let W = 960;
        let H = 540;
        const resize = (): void => {
            const rect = viewport.getBoundingClientRect();
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            W = Math.max(320, Math.round(rect.width));
            H = Math.max(180, Math.round(rect.height));
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };
        resize();
        window.addEventListener("resize", resize, { signal });

        const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
        resizeObserver?.observe(viewport);

        // --- Update & Draw Hero Fish (4 Silhouette Concepts) ---
        function updateHeroFish(dt: number, t: number): void {
            let goalX = 0.64 + Math.cos(t * 0.34) * 0.14;
            let goalY = 0.48 + Math.sin(t * 0.58) * 0.12;

            if (attractTimer > 0 && attractX !== null && attractY !== null) {
                attractTimer -= dt;
                goalX = attractX;
                goalY = attractY;
            }
            if (started) {
                goalX = 0.58;
                goalY = 0.18;
            }

            const dx = goalX - hero.x;
            const dy = goalY - hero.y;
            const speedMul = started ? 1.8 : attractTimer > 0 ? 1.35 : 0.72;
            hero.vx += (dx * 0.65 - hero.vx) * Math.min(1, dt * 1.8 * speedMul);
            hero.vy += (dy * 0.65 - hero.vy) * Math.min(1, dt * 1.8 * speedMul);

            hero.x += hero.vx * dt * 0.85;
            hero.y += hero.vy * dt * 0.85;

            const targetAngle = Math.atan2(hero.vy, hero.vx);
            let diff = targetAngle - hero.angle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            hero.angle += diff * Math.min(1, dt * 4.5);

            const speed = Math.hypot(hero.vx, hero.vy);
            hero.swimPhase += dt * (4.2 + speed * 26);
        }

        function drawBettaFish(
            s: StagePalette,
            x: number,
            y: number,
            angle: number,
            phase: number,
            scale: number,
        ): void {
            if (!ctx) return;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(angle);
            if (Math.cos(angle) < 0) ctx.scale(1, -1);

            const wag = Math.sin(phase) * 8 * scale;
            const wag2 = Math.sin(phase - 1.1) * 14 * scale;

            ctx.save();
            ctx.globalCompositeOperation = "screen";
            const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 68 * scale);
            aura.addColorStop(0, s.accentGlow);
            aura.addColorStop(0.45, "rgba(186, 230, 253, 0.16)");
            aura.addColorStop(1, "rgba(0,0,0,0)");
            ctx.globalAlpha = 0.42;
            ctx.fillStyle = aura;
            ctx.beginPath();
            ctx.arc(0, 0, 68 * scale, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            const tailGrad = ctx.createLinearGradient(-12 * scale, 0, -68 * scale, wag2);
            tailGrad.addColorStop(0, s.fishBodyB);
            tailGrad.addColorStop(0.55, s.fishFin);
            tailGrad.addColorStop(1, "rgba(255,255,255,0.08)");
            ctx.fillStyle = tailGrad;
            ctx.beginPath();
            ctx.moveTo(-14 * scale, 0);
            ctx.bezierCurveTo(
                -34 * scale,
                -26 * scale + wag,
                -56 * scale,
                -30 * scale + wag2,
                -66 * scale,
                -6 * scale + wag2,
            );
            ctx.quadraticCurveTo(-58 * scale, wag2 * 1.1, -64 * scale, 16 * scale + wag2);
            ctx.bezierCurveTo(
                -50 * scale,
                30 * scale + wag2,
                -30 * scale,
                22 * scale + wag,
                -14 * scale,
                0,
            );
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = s.fishFin;
            ctx.beginPath();
            ctx.moveTo(6 * scale, -7 * scale);
            ctx.bezierCurveTo(
                -6 * scale,
                -32 * scale + wag * 0.4,
                -32 * scale,
                -34 * scale + wag,
                -42 * scale,
                -12 * scale + wag,
            );
            ctx.quadraticCurveTo(-22 * scale, -8 * scale, -12 * scale, -3 * scale);
            ctx.closePath();
            ctx.fill();

            ctx.beginPath();
            ctx.moveTo(4 * scale, 7 * scale);
            ctx.bezierCurveTo(
                -8 * scale,
                28 * scale + wag * 0.4,
                -32 * scale,
                30 * scale + wag,
                -44 * scale,
                10 * scale + wag,
            );
            ctx.quadraticCurveTo(-22 * scale, 8 * scale, -12 * scale, 3 * scale);
            ctx.closePath();
            ctx.fill();

            const bodyGrad = ctx.createLinearGradient(26 * scale, -6 * scale, -18 * scale, 6 * scale);
            bodyGrad.addColorStop(0, s.fishBodyA);
            bodyGrad.addColorStop(0.6, s.fishBodyB);
            bodyGrad.addColorStop(1, s.fishFin);
            ctx.fillStyle = bodyGrad;
            ctx.beginPath();
            ctx.moveTo(26 * scale, 0);
            ctx.quadraticCurveTo(10 * scale, -12 * scale, -18 * scale, -2 * scale);
            ctx.quadraticCurveTo(-20 * scale, 0, -18 * scale, 2 * scale);
            ctx.quadraticCurveTo(10 * scale, 11 * scale, 26 * scale, 0);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = "#071a2b";
            ctx.beginPath();
            ctx.arc(16 * scale, -2.2 * scale, 2.2 * scale, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.arc(16.7 * scale, -2.9 * scale, 0.85 * scale, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();
        }

        function drawLumiFish(
            x: number,
            y: number,
            angle: number,
            phase: number,
            scale: number,
        ): void {
            if (!ctx) return;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(angle);
            if (Math.cos(angle) < 0) ctx.scale(1, -1);

            const wag = Math.sin(phase) * 9 * scale;
            const wag2 = Math.sin(phase - 1.2) * 14 * scale;

            ctx.save();
            ctx.globalCompositeOperation = "screen";
            const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, 74 * scale);
            aura.addColorStop(0, "rgba(103, 232, 249, 0.55)");
            aura.addColorStop(0.5, "rgba(253, 224, 71, 0.16)");
            aura.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = aura;
            ctx.beginPath();
            ctx.arc(0, 0, 74 * scale, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            ctx.strokeStyle = "rgba(165, 243, 252, 0.72)";
            ctx.lineWidth = 1.6 * scale;
            [-1, 1].forEach((dir) => {
                ctx.beginPath();
                ctx.moveTo(-14 * scale, dir * 3 * scale);
                ctx.bezierCurveTo(
                    -34 * scale,
                    dir * 16 * scale + wag,
                    -54 * scale,
                    dir * 8 * scale + wag2,
                    -76 * scale,
                    dir * 18 * scale + wag2,
                );
                ctx.stroke();
            });

            const bodyGrad = ctx.createLinearGradient(24 * scale, 0, -24 * scale, 0);
            bodyGrad.addColorStop(0, "#ffffff");
            bodyGrad.addColorStop(0.4, "#67e8f9");
            bodyGrad.addColorStop(1, "rgba(56, 189, 248, 0.25)");
            ctx.fillStyle = bodyGrad;
            ctx.beginPath();
            ctx.moveTo(25 * scale, 0);
            ctx.quadraticCurveTo(6 * scale, -14 * scale, -24 * scale, 0);
            ctx.quadraticCurveTo(6 * scale, 14 * scale, 25 * scale, 0);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = "#fef08a";
            for (let i = 0; i < 4; i++) {
                ctx.beginPath();
                ctx.arc((10 - i * 8) * scale, 0, (2.2 - i * 0.3) * scale, 0, Math.PI * 2);
                ctx.fill();
            }

            ctx.strokeStyle = "#fde68a";
            ctx.lineWidth = 1.2 * scale;
            ctx.beginPath();
            ctx.moveTo(20 * scale, -4 * scale);
            ctx.quadraticCurveTo(32 * scale, -16 * scale, 36 * scale, -8 * scale + wag * 0.25);
            ctx.stroke();
            ctx.fillStyle = "#fef9c3";
            ctx.beginPath();
            ctx.arc(36 * scale, -8 * scale + wag * 0.25, 2.8 * scale, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();
        }

        function drawSchoolFish(
            s: StagePalette,
            baseX: number,
            baseY: number,
            angle: number,
            phase: number,
            scale: number,
        ): void {
            if (!ctx) return;
            schoolFish.forEach((f, idx) => {
                const fx = baseX + f.ox * W + Math.sin(phase * 0.35 + f.phase) * 10;
                const fy = baseY + f.oy * H + Math.cos(phase * 0.42 + f.phase) * 8;
                const sc = scale * 0.44 * f.size;

                ctx.save();
                ctx.translate(fx, fy);
                ctx.rotate(angle + Math.sin(phase * 0.5 + f.phase) * 0.08);
                if (Math.cos(angle) < 0) ctx.scale(1, -1);

                const wag = Math.sin(phase * 1.4 + f.phase) * 6 * sc;

                ctx.fillStyle = s.fishFin;
                ctx.beginPath();
                ctx.moveTo(-14 * sc, 0);
                ctx.lineTo(-28 * sc, -10 * sc + wag);
                ctx.lineTo(-24 * sc, wag * 0.5);
                ctx.lineTo(-28 * sc, 10 * sc + wag);
                ctx.closePath();
                ctx.fill();

                const g = ctx.createLinearGradient(18 * sc, 0, -16 * sc, 0);
                g.addColorStop(0, "#ffffff");
                g.addColorStop(0.5, idx % 3 === 0 ? s.accentGlow : s.fishBodyB);
                g.addColorStop(1, s.fishFin);
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.moveTo(18 * sc, 0);
                ctx.quadraticCurveTo(2 * sc, -9 * sc, -16 * sc, 0);
                ctx.quadraticCurveTo(2 * sc, 9 * sc, 18 * sc, 0);
                ctx.closePath();
                ctx.fill();

                ctx.restore();
            });
        }

        function drawManta(
            s: StagePalette,
            x: number,
            y: number,
            angle: number,
            phase: number,
            scale: number,
        ): void {
            if (!ctx) return;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(angle);
            if (Math.cos(angle) < 0) ctx.scale(1, -1);

            const flap = Math.sin(phase * 0.55) * 14 * scale;

            ctx.save();
            ctx.globalCompositeOperation = "screen";
            const aura = ctx.createRadialGradient(0, 0, 6, 0, 0, 76 * scale);
            aura.addColorStop(0, "rgba(186, 230, 253, 0.35)");
            aura.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = aura;
            ctx.beginPath();
            ctx.arc(0, 0, 76 * scale, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            ctx.strokeStyle = s.fishFin;
            ctx.lineWidth = 1.8 * scale;
            ctx.beginPath();
            ctx.moveTo(-22 * scale, 0);
            ctx.quadraticCurveTo(-48 * scale, flap * 0.3, -72 * scale, -flap * 0.25);
            ctx.stroke();

            const wingGrad = ctx.createLinearGradient(28 * scale, 0, -26 * scale, 0);
            wingGrad.addColorStop(0, s.fishBodyA);
            wingGrad.addColorStop(0.55, s.fishBodyB);
            wingGrad.addColorStop(1, s.fishFin);
            ctx.fillStyle = wingGrad;
            ctx.beginPath();
            ctx.moveTo(26 * scale, -5 * scale);
            ctx.quadraticCurveTo(32 * scale, -9 * scale, 22 * scale, -10 * scale);
            ctx.quadraticCurveTo(6 * scale, -44 * scale + flap, -16 * scale, -36 * scale + flap * 1.1);
            ctx.quadraticCurveTo(-12 * scale, -14 * scale, -24 * scale, 0);
            ctx.quadraticCurveTo(-12 * scale, 14 * scale, -16 * scale, 36 * scale - flap * 0.9);
            ctx.quadraticCurveTo(6 * scale, 44 * scale - flap, 22 * scale, 10 * scale);
            ctx.quadraticCurveTo(32 * scale, 9 * scale, 26 * scale, 5 * scale);
            ctx.quadraticCurveTo(20 * scale, 0, 26 * scale, -5 * scale);
            ctx.closePath();
            ctx.fill();

            ctx.restore();
        }

        // --- Draw Ambient Bubbles, Light Motes & Rhythm Tap Ripples ---
        function drawParticlesAndRipples(s: StagePalette, t: number, dt: number): void {
            if (!ctx) return;
            ctx.save();
            ctx.globalCompositeOperation = "screen";
            motes.forEach((m) => {
                m.x += m.vx * dt;
                m.y += m.vy * dt;
                if (m.x < -0.02) m.x = 1.02;
                if (m.x > 1.02) m.x = -0.02;
                if (m.y < -0.02) m.y = 1.02;
                if (m.y > 1.02) m.y = -0.02;

                const twinkle = 0.22 + 0.65 * Math.abs(Math.sin(t * 1.3 + m.phase));
                ctx.fillStyle = s.moteColor;
                ctx.globalAlpha = twinkle;
                ctx.beginPath();
                ctx.arc(m.x * W, m.y * H, m.r, 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.restore();

            bubbles.forEach((b) => {
                b.y -= b.vy * dt;
                if (b.y < -0.04) {
                    b.y = 1.04;
                    b.x = Math.random();
                }
                const bx = (b.x + Math.sin(t * 2 + b.wobble) * b.wobbleAmp) * W;
                const by = b.y * H;

                ctx.strokeStyle = "rgba(224, 242, 254, 0.45)";
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.arc(bx, by, b.r, 0, Math.PI * 2);
                ctx.stroke();

                ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
                ctx.beginPath();
                ctx.arc(bx - b.r * 0.3, by - b.r * 0.3, b.r * 0.25, 0, Math.PI * 2);
                ctx.fill();
            });

            // Subtle rhythmic aura pulse around hero fish synced to current BGM BPM
            const beatHz = bgmPlayer.getBpm() / 120;
            const beatCycle = (t * beatHz) % 1;
            ctx.save();
            ctx.globalCompositeOperation = "screen";
            ctx.strokeStyle = s.accentGlow;
            ctx.globalAlpha = (1 - beatCycle) * 0.26;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(hero.x * W, hero.y * H, 18 + beatCycle * 74, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();

            // Interactive Rhythm-Note Ripples on Tap
            for (let i = ripples.length - 1; i >= 0; i--) {
                const rp = ripples[i];
                rp.age += dt;
                if (rp.age >= rp.maxAge) {
                    ripples.splice(i, 1);
                    continue;
                }
                const prog = rp.age / rp.maxAge;
                const ease = 1 - Math.pow(1 - prog, 3);
                const rad = 10 + ease * rp.maxR;
                const rx = rp.nx * W;
                const ry = rp.ny * H;

                ctx.save();
                ctx.globalCompositeOperation = "screen";
                ctx.strokeStyle = s.accentGlow;
                ctx.globalAlpha = (1 - prog) * 0.85;
                ctx.lineWidth = 2.2 * (1 - prog * 0.5);
                ctx.beginPath();
                ctx.arc(rx, ry, rad, 0, Math.PI * 2);
                ctx.stroke();

                ctx.strokeStyle = "#e0f2fe";
                ctx.globalAlpha = (1 - prog) * 0.55;
                ctx.lineWidth = 1.1;
                ctx.beginPath();
                ctx.arc(rx, ry, rad * 0.64, 0, Math.PI * 2);
                ctx.stroke();

                ctx.fillStyle = "#fef9c3";
                ctx.globalAlpha = (1 - prog) * 0.9;
                ctx.beginPath();
                ctx.arc(rx, ry - prog * 28, 2.5 * (1 - prog * 0.4), 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        }

        // --- Animation Loop ---
        let last = performance.now();
        let rafId = 0;
        let disposed = false;

        const loop = (now: number): void => {
            if (disposed) return;
            const dt = Math.min((now - last) / 1000, 0.05);
            last = now;
            const t = now / 1000;

            if (started && startBloom < 1) {
                startBloom = Math.min(1, startBloom + dt * 0.8);
            }

            const s = STAGES[stage];
            updateHeroFish(dt, t);

            ctx.clearRect(0, 0, W, H);
            drawUnderwaterBackdrop(ctx, W, H, stage, t, started ? 1 + startBloom * 0.55 : 1);

            const scale = Math.max(0.68, Math.min(1.45, H / 410));
            const hx = hero.x * W;
            const hy = hero.y * H;
            if (fishType === "betta") {
                drawBettaFish(s, hx, hy, hero.angle, hero.swimPhase, scale);
            } else if (fishType === "lumi") {
                drawLumiFish(hx, hy, hero.angle, hero.swimPhase, scale);
            } else if (fishType === "school") {
                drawSchoolFish(s, hx, hy, hero.angle, hero.swimPhase, scale);
            } else {
                drawManta(s, hx, hy, hero.angle, hero.swimPhase, scale);
            }

            drawParticlesAndRipples(s, t, dt);
            rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);

        // Unlock AudioContext on first user interaction so BGM fades in smoothly
        const unlockBgmOnGesture = (e: Event): void => {
            if (!bgmOn || started || masterVolume <= 0) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest("#btn-bgm, #btn-start")) return;
            void bgmPlayer.startOrResume();
        };
        viewport.addEventListener("pointerdown", unlockBgmOnGesture, { capture: true, signal });

        document.addEventListener(
            "visibilitychange",
            () => {
                const ac = getSharedAudioContext();
                if (!ac || ac.state === "closed") return;
                if (document.hidden) {
                    if (ac.state === "running") {
                        suspendedByVisibility = true;
                        void ac.suspend().catch(() => {});
                    }
                } else if (suspendedByVisibility) {
                    suspendedByVisibility = false;
                    if (!disposed && !started && (bgmOn || sfxOn) && masterVolume > 0) {
                        void ac.resume().catch(() => {});
                    }
                }
            },
            { signal },
        );

        // --- Settings Modal Helpers ---
        const isSettingsOpen = (): boolean => Boolean(settingsModal && !settingsModal.hidden);

        const openSettings = (): void => {
            if (started || !settingsModal) return;
            settingsModal.hidden = false;
            btnSettings?.setAttribute("aria-expanded", "true");
            playWaterChime(783.99, 0.3, 0.036);
            btnSettingsClose?.focus();
        };

        const closeSettings = (restoreFocus = false): void => {
            if (!settingsModal || settingsModal.hidden) return;
            settingsModal.hidden = true;
            btnSettings?.setAttribute("aria-expanded", "false");
            if (restoreFocus) btnSettings?.focus();
        };
        btnSettings?.setAttribute("aria-expanded", "false");

        btnSettings?.addEventListener(
            "click",
            (e) => {
                e.stopPropagation();
                openSettings();
            },
            { signal },
        );

        btnSettingsClose?.addEventListener(
            "click",
            (e) => {
                e.stopPropagation();
                closeSettings(true);
            },
            { signal },
        );

        settingsModal?.addEventListener(
            "click",
            (e) => {
                if (e.target === settingsModal) {
                    closeSettings(true);
                }
            },
            { signal },
        );

        document.addEventListener(
            "keydown",
            (e) => {
                if (e.key === "Escape" && isSettingsOpen()) {
                    closeSettings(true);
                }
            },
            { signal },
        );

        btnBgm?.addEventListener(
            "click",
            (e) => {
                e.stopPropagation();
                if (started) return;
                bgmOn = !bgmOn;
                syncAudioButtons();
                syncSharedMuteState();
                bgmPlayer.setEnabled(bgmOn);
            },
            { signal },
        );

        btnSfx?.addEventListener(
            "click",
            (e) => {
                e.stopPropagation();
                if (started) return;
                sfxOn = !sfxOn;
                syncAudioButtons();
                syncSharedMuteState();
                if (sfxOn) playWaterChime(880, 0.3, 0.04);
            },
            { signal },
        );

        fishButtons.forEach((btn) => {
            btn.addEventListener(
                "click",
                (e) => {
                    e.stopPropagation();
                    if (started) return;
                    const nextFish = btn.dataset.fish;
                    if (!isFishType(nextFish)) return;
                    fishType = nextFish;
                    saveFishType(fishType);
                    syncFishButtons();
                    playWaterChime(783.99, 0.35, 0.038);
                },
                { signal },
            );
        });

        // --- Event Handlers ---
        const onCanvasClick = (e: MouseEvent): void => {
            if (started || isSettingsOpen()) return;
            const rect = canvas.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return;
            const nx = (e.clientX - rect.left) / rect.width;
            const ny = (e.clientY - rect.top) / rect.height;
            ripples.push({ nx, ny, age: 0, maxAge: 1.25, maxR: 62 });
            attractX = nx;
            attractY = ny;
            attractTimer = 3.2;
            playTapRippleNote();
        };
        canvas.addEventListener("click", onCanvasClick, { signal });

        const onStartClick = (e: MouseEvent): void => {
            e.stopPropagation();
            if (started) return;
            closeSettings(false);
            // Unlock AudioContext synchronously inside the user gesture before scheduled arpeggio
            getAudio();
            const displayReady = prepareGameDisplay();
            ripples.push({
                nx: 0.5,
                ny: 0.82,
                age: 0,
                maxAge: 1.4,
                maxR: 130,
            });
            playStartArpeggio();
            bgmPlayer.fadeOutAndLock(0.6);
            started = true;
            startBloom = 0;
            if (btnStart) {
                btnStart.disabled = true;
            }
            if (btnSettings) {
                btnSettings.disabled = true;
            }
            titleUI?.classList.add("is-hidden");
            scheduleTimer(() => {
                startedOverlay?.classList.add("is-visible");
            }, 250);
            scheduleTimer(async () => {
                await displayReady;
                if (!signal.aborted) changeScene("menuScene");
            }, 900);
        };
        btnStart?.addEventListener("click", onStartClick, { signal });

        cleanupScene = () => {
            disposed = true;
            suspendedByVisibility = false;
            cancelAnimationFrame(rafId);
            window.clearInterval(timeSyncInterval);
            events.abort();
            resizeObserver?.disconnect();
            timers.forEach((id) => window.clearTimeout(id));
            timers.length = 0;
            bgmPlayer.dispose();
        };
    },

    exit(): void {
        cleanupScene?.();
        cleanupScene = null;
        setTitleScreenActive(false);
    },
};

if (import.meta.hot) {
    import.meta.hot.dispose(() => {
        cleanupScene?.();
        cleanupScene = null;
    });
}
