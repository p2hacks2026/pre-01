import type { PackRarity } from "../../SaveData/rewards.ts";
import type { Rarity } from "../../fishData/type/rarity.ts";
import type { SongAudioTrack, SongInfo } from "../rhythmSelect/songs.ts";
import type { ChartNote, EnemyKind, TrackSide } from "./chartGenerator.ts";
import { getHoldNoteLaneAt } from "./chartGenerator.ts";
import oceanBgUrl from "./bg_ocean_aerial.jpg";
import seijakuBgUrl from "./bg_seijaku.jpg";
import unmeiBgUrl from "./bg_unmei.jpg";
import canvasBgUrl from "./bg_canvas.jpg";
import tokoyoBgUrl from "./bg_tokoyo.jpg";
import geometricBgUrl from "./bg_geometric.jpg";

// Preload per-song stylized 3D ocean backgrounds
const SONG_BG_URLS: Record<SongAudioTrack, string> = {
    main: oceanBgUrl,
    seijaku: seijakuBgUrl,
    unmei: unmeiBgUrl,
    packC: canvasBgUrl,
    tokoyo: tokoyoBgUrl,
    geometricTides: geometricBgUrl,
};

const SONG_BG_IMAGES: Record<SongAudioTrack, HTMLImageElement> = {
    main: new Image(),
    seijaku: new Image(),
    unmei: new Image(),
    packC: new Image(),
    tokoyo: new Image(),
    geometricTides: new Image(),
};

(Object.entries(SONG_BG_URLS) as [SongAudioTrack, string][]).forEach(([track, url]) => {
    SONG_BG_IMAGES[track].src = url;
});

export interface ActiveEnemyState {
    id: number;
    kind: EnemyKind;
    side: TrackSide;
    disguiseLane: 0 | 1 | 2 | 3;
    phase: "disguised" | "revealed";
    hp: number;
    maxHp: number;
    progress: number; // 0 (top) -> 1.0 (hits aquarium)
    hitFlash: number; // 0..1
    transformFlash: number; // 1 -> 0 right after sudden reveal
    defeated: boolean;
}

export interface SplashEffect {
    lane: number;
    age: number; // seconds
    duration: number;
    color: string;
    label: string;
}

export interface CaughtFishAnim {
    lane: number;
    side: TrackSide;
    age: number;
    duration: number;
    itemKind: "fish" | "pack" | "card";
    packRarity?: PackRarity;
    cardRarity?: Rarity;
    bodyColor: string;
    bellyColor: string;
    finColor: string;
    targetTankRatioX: number; // 0.15..0.85 landing spot
    landedSplashTriggered?: boolean;
}

export interface TankSplashAnim {
    ratioX: number; // 0.15..0.85 along tank top
    age: number;
    duration: number;
}

export interface ShotBeam {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    age: number;
    duration: number;
}

export interface RodVisualState {
    targetLane: number; // 0 or 1 for left, 2 or 3 for right
    currentLanePos: number; // smoothed lane float
    whipAge: number; // 1 -> 0 (1 = just hit, animates hook-snap -> pull-up -> settle)
    pullStrength: number; // 0..1 (stronger for note catch vs empty tap)
    hp: number;
    maxHp: number;
    reviveTimer: number; // seconds remaining until automatic revival when broken
    reviveDuration: number; // total seconds for automatic revival (40s)
    brokenFlash: number; // 1 -> 0 right when rod breaks
    reviveFlash: number; // 1 -> 0 right when rod revives to full HP
}

export interface RenderFrameState {
    song: SongInfo;
    songTime: number;
    visualTime: number;
    approachTime: number;
    beatOffsetSec?: number;
    notes: ChartNote[];
    lanePressed: [boolean, boolean, boolean, boolean];
    lanePressFlash: [number, number, number, number];
    leftRod: RodVisualState;
    rightRod: RodVisualState;
    activeEnemies: ActiveEnemyState[];
    splashes: SplashEffect[];
    caughtFishes: CaughtFishAnim[];
    tankSplashes: TankSplashAnim[];
    shotBeams: ShotBeam[];
    tankHp: number; // 0..maxTankHp
    maxTankHp: number;
    tankDamageFlash: number; // 0..1
    combo: number;
    suppressedSide: TrackSide | null;
}

export interface TrackGeometry {
    w: number;
    h: number;
    topY: number;
    judgeY: number;
    tankTopY: number;
    topLeftX: number;
    topRightX: number;
    judgeLeftX: number;
    judgeRightX: number;
}

export function computeTrackGeometry(w: number, h: number): TrackGeometry {
    // Rhythm Hive-scale 4-lane perspective highway:
    // 78% judge-line span (11%..89% -> 19.5% per lane) for effortless readability & touch accuracy!
    const topY = h * 0.115;
    const judgeY = h * 0.76;
    const tankTopY = h * 0.855;
    const topW = w * 0.125;
    const judgeW = w * 0.78;
    return {
        w,
        h,
        topY,
        judgeY,
        tankTopY,
        topLeftX: (w - topW) * 0.5,
        topRightX: (w + topW) * 0.5,
        judgeLeftX: (w - judgeW) * 0.5,
        judgeRightX: (w + judgeW) * 0.5,
    };
}

// True 3D perspective projection matching the oblique ocean plane receding toward the horizon
export function projectDepth(g: TrackGeometry, p: number): { y: number; leftX: number; rightX: number; scale: number } {
    const clamped = Math.max(0, p);
    // Perspective foreshortening (1/z projection): k controls horizon compression
    const k = 3.1;
    const curved = clamped <= 1 ? clamped / (k - (k - 1) * clamped) : 1 + (clamped - 1) * k;
    const y = g.topY + (g.judgeY - g.topY) * curved;
    const leftX = g.topLeftX + (g.judgeLeftX - g.topLeftX) * curved;
    const rightX = g.topRightX + (g.judgeRightX - g.topRightX) * curved;
    const minScale = (g.topRightX - g.topLeftX) / (g.judgeRightX - g.judgeLeftX);
    const scale = minScale + (1 - minScale) * curved;
    return { y, leftX, rightX, scale };
}

export function getLaneCenterAtJudge(g: TrackGeometry, lanePos: number): { x: number; y: number } {
    const laneW = (g.judgeRightX - g.judgeLeftX) / 4;
    return {
        x: g.judgeLeftX + (lanePos + 0.5) * laneW,
        y: g.judgeY,
    };
}

export function renderRhythmFrame(ctx: CanvasRenderingContext2D, w: number, h: number, state: RenderFrameState): void {
    const g = computeTrackGeometry(w, h);
    const t = state.visualTime;

    ctx.save();

    // Screen shake on tank impact or sudden ambush
    const ambushShake = state.activeEnemies.reduce(
        (acc, e) => (!e.defeated && e.phase === "revealed" ? Math.max(acc, e.transformFlash) : acc),
        0
    );
    const shakePower = Math.max(state.tankDamageFlash * 10, ambushShake * 7);
    if (shakePower > 0.2) {
        ctx.translate((Math.random() - 0.5) * shakePower, (Math.random() - 0.5) * shakePower);
    }

    drawAerialOceanBackground(ctx, w, h, state.song, t);
    drawTrack(ctx, g, state, t);
    drawNotes(ctx, g, state, t);
    drawEnemies(ctx, g, state, t);
    drawJudgmentBar(ctx, g, state, t);
    drawSplashes(ctx, g, state);
    drawShotBeams(ctx, state);
    drawAquarium(ctx, g, state, t);
    drawCaughtFishes(ctx, g, state, t);
    drawFishingRods(ctx, g, state, t);
    drawDangerVignette(ctx, w, h, state, t);

    ctx.restore();
}

// ============================================================================
// High-Angle Aerial Ocean & Island (2.5D realistic look from above)
// ============================================================================

function drawAerialOceanBackground(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    song: SongInfo,
    t: number
): void {
    // 1. Draw per-song stylized 3D oblique ocean background
    const bgImg = SONG_BG_IMAGES[song.audioTrack] ?? SONG_BG_IMAGES.main;
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
        ctx.save();
        if (song.audioTrack === "main") {
            const scale = 1.03;
            const drawW = w * scale;
            const drawH = h * scale;
            const shiftRight = w * 0.145;
            const offsetX = -(drawW - w) * 0.5 + shiftRight + Math.sin(t * 0.35) * (w * 0.006);
            const offsetY = -(drawH - h) * 0.5 + Math.cos(t * 0.28) * (h * 0.005);

            if (offsetX > 0) {
                ctx.save();
                ctx.translate(offsetX, offsetY);
                ctx.scale(-1, 1);
                ctx.drawImage(bgImg, 0, 0, drawW, drawH);
                ctx.restore();
            }
            ctx.drawImage(bgImg, offsetX, offsetY, drawW, drawH);
        } else {
            // Cover-fit centered custom song artwork with gentle ocean sway
            const coverScale = Math.max(w / bgImg.naturalWidth, h / bgImg.naturalHeight) * 1.03;
            const drawW = bgImg.naturalWidth * coverScale;
            const drawH = bgImg.naturalHeight * coverScale;
            const offsetX = (w - drawW) * 0.5 + Math.sin(t * 0.35) * (w * 0.005);
            const offsetY = (h - drawH) * 0.5 + Math.cos(t * 0.28) * (h * 0.004);
            ctx.drawImage(bgImg, offsetX, offsetY, drawW, drawH);

            // Subtle dark glaze so lanes & notes stay crisp without washing out the artwork
            ctx.fillStyle = "rgba(4, 14, 28, 0.14)";
            ctx.fillRect(0, 0, w, h);
        }
        ctx.restore();
    } else {
        // Fallback gradient while image loads
        const seaGrad = ctx.createLinearGradient(0, 0, 0, h);
        seaGrad.addColorStop(0, song.theme.skyTop);
        seaGrad.addColorStop(0.25, song.theme.waterTop);
        seaGrad.addColorStop(0.65, song.theme.waterMid);
        seaGrad.addColorStop(1, song.theme.waterBottom);
        ctx.fillStyle = seaGrad;
        ctx.fillRect(0, 0, w, h);
    }

    // 2. Live animated shadows of fish schools swimming beneath the crystal-clear water
    ctx.save();
    ctx.fillStyle = "rgba(4, 34, 62, 0.24)";
    for (let i = 0; i < 6; i++) {
        const fx = ((w * 0.14 * i + t * (13 + i * 3)) % (w * 0.82)) - w * 0.05;
        const fy = h * (0.22 + (i % 3) * 0.19) + Math.sin(t * 0.9 + i * 1.4) * 7;
        const sz = w * 0.013 * (0.75 + (i % 3) * 0.22);
        ctx.beginPath();
        ctx.ellipse(fx, fy, sz, sz * 0.34, 0.06, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(fx - sz * 0.85, fy);
        ctx.lineTo(fx - sz * 1.42, fy - sz * 0.34);
        ctx.lineTo(fx - sz * 1.42, fy + sz * 0.34);
        ctx.closePath();
        ctx.fill();
    }
    ctx.restore();

    // 3. Live twinkling sunlight glints sparkling across the photorealistic waves
    ctx.save();
    for (let i = 0; i < 32; i++) {
        const seed = i * 97.31;
        const gx = ((seed * 13.7) % (w * 0.72));
        const gy = ((seed * 7.3) % (h * 0.74)) + h * 0.02;
        const twinkle = Math.max(0, Math.sin(t * (2.6 + (i % 4) * 0.75) + seed));
        if (twinkle < 0.42) continue;
        const alpha = (twinkle - 0.42) * 1.3;
        const sw = (4 + (gy / h) * 10) * twinkle;
        ctx.fillStyle = `rgba(255, 255, 248, ${alpha * 0.72})`;
        ctx.beginPath();
        ctx.ellipse(gx, gy, sw, 1.5, -0.15, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

// ============================================================================
// 2.5D Perspective Track
// ============================================================================

function drawTrack(ctx: CanvasRenderingContext2D, g: TrackGeometry, state: RenderFrameState, t: number): void {
    const extY = g.tankTopY;
    const extFactor = (extY - g.topY) / (g.judgeY - g.topY);
    const extLeftX = g.topLeftX + (g.judgeLeftX - g.topLeftX) * extFactor;
    const extRightX = g.topRightX + (g.judgeRightX - g.topRightX) * extFactor;

    // Soft drop shadow cast by the elevated track onto the ocean below
    ctx.save();
    ctx.fillStyle = "rgba(3, 22, 44, 0.34)";
    ctx.beginPath();
    ctx.moveTo(g.topLeftX - 8, g.topY);
    ctx.lineTo(g.topRightX + 8, g.topY);
    ctx.lineTo(extRightX + 18, extY + 8);
    ctx.lineTo(extLeftX - 18, extY + 8);
    ctx.closePath();
    ctx.fill();

    // Frosted marine-glass lane deck lying flat on the ocean surface (fades gently into distant horizon)
    const trackGrad = ctx.createLinearGradient(0, g.topY, 0, extY);
    trackGrad.addColorStop(0, "rgba(14, 74, 118, 0.08)");
    trackGrad.addColorStop(0.2, "rgba(10, 58, 98, 0.34)");
    trackGrad.addColorStop(0.6, "rgba(8, 46, 82, 0.48)");
    trackGrad.addColorStop(1, "rgba(8, 56, 98, 0.62)");

    ctx.fillStyle = trackGrad;
    ctx.beginPath();
    ctx.moveTo(g.topLeftX, g.topY);
    ctx.lineTo(g.topRightX, g.topY);
    ctx.lineTo(extRightX, extY);
    ctx.lineTo(extLeftX, extY);
    ctx.closePath();
    ctx.fill();

    // Beat-synced perspective grid lines streaming down at the EXACT same speed & beat offset as notes
    const beatSec = 60 / Math.max(40, state.song.bpm);
    const beatOffset = state.beatOffsetSec ?? 0;
    const approach = Math.max(0.2, state.approachTime);
    const firstBeat = Math.floor((state.songTime - beatOffset - approach * 0.04) / beatSec);
    const lastBeat = Math.ceil((state.songTime - beatOffset + approach) / beatSec);
    for (let k = firstBeat; k <= lastBeat; k++) {
        const lineTime = beatOffset + k * beatSec;
        const p = 1 - (lineTime - state.songTime) / approach;
        if (p <= 0.002 || p > 1.04) continue;
        const d = projectDepth(g, p);
        const isMeasure = ((k % 4) + 4) % 4 === 0;
        const edgeFade = Math.min(1, p * 4) * (p > 1 ? Math.max(0, 1 - (p - 1) / 0.04) : 1);
        const alpha = edgeFade * (isMeasure ? 0.30 : 0.15);
        ctx.strokeStyle = `rgba(186, 248, 255, ${alpha})`;
        ctx.lineWidth = (isMeasure ? 1.4 : 0.9) + p * (isMeasure ? 1.4 : 0.8);
        ctx.beginPath();
        ctx.moveTo(d.leftX, d.y);
        ctx.lineTo(d.rightX, d.y);
        ctx.stroke();
    }

    // Active lane highlight & danger zone
    for (let lane = 0; lane < 4; lane++) {
        const tL = g.topLeftX + ((g.topRightX - g.topLeftX) * lane) / 4;
        const tR = g.topLeftX + ((g.topRightX - g.topLeftX) * (lane + 1)) / 4;
        const bL = extLeftX + ((extRightX - extLeftX) * lane) / 4;
        const bR = extLeftX + ((extRightX - extLeftX) * (lane + 1)) / 4;

        const isSuppressed =
            (state.suppressedSide === "left" && lane < 2) ||
            (state.suppressedSide === "right" && lane >= 2);

        if (isSuppressed) {
            ctx.fillStyle = `rgba(239, 68, 68, ${0.18 + Math.sin(t * 10) * 0.08})`;
            ctx.beginPath();
            ctx.moveTo(tL, g.topY);
            ctx.lineTo(tR, g.topY);
            ctx.lineTo(bR, extY);
            ctx.lineTo(bL, extY);
            ctx.closePath();
            ctx.fill();
        }

        const flash = state.lanePressFlash[lane];
        if (flash > 0.01 || state.lanePressed[lane]) {
            const alpha = Math.max(flash * 0.45, state.lanePressed[lane] ? 0.25 : 0);
            const laneGrad = ctx.createLinearGradient(0, g.topY, 0, g.judgeY);
            laneGrad.addColorStop(0, "rgba(124, 243, 255, 0)");
            laneGrad.addColorStop(0.55, `rgba(124, 243, 255, ${alpha * 0.45})`);
            laneGrad.addColorStop(1, `rgba(253, 224, 71, ${alpha})`);
            ctx.fillStyle = laneGrad;
            ctx.beginPath();
            ctx.moveTo(tL, g.topY);
            ctx.lineTo(tR, g.topY);
            ctx.lineTo(bR, extY);
            ctx.lineTo(bL, extY);
            ctx.closePath();
            ctx.fill();
        }
    }

    // Inner lane dividers
    ctx.strokeStyle = "rgba(186, 248, 255, 0.36)";
    ctx.lineWidth = 1.6;
    for (let i = 1; i <= 3; i++) {
        const tx = g.topLeftX + ((g.topRightX - g.topLeftX) * i) / 4;
        const bx = extLeftX + ((extRightX - extLeftX) * i) / 4;
        ctx.beginPath();
        ctx.moveTo(tx, g.topY);
        ctx.lineTo(bx, extY);
        ctx.stroke();
    }

    // Glowing metallic-cyan beveled outer rails + animated light pulses gliding down
    ctx.shadowColor = state.song.theme.noteGlow;
    ctx.shadowBlur = 18;
    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(g.topLeftX, g.topY);
    ctx.lineTo(extLeftX, extY);
    ctx.moveTo(g.topRightX, g.topY);
    ctx.lineTo(extRightX, extY);
    ctx.stroke();

    // Gliding rail energy sparks
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 3; i++) {
        const p = (t * 0.55 + i / 3) % 1;
        const d = projectDepth(g, p);
        const r = 2 + p * 3;
        ctx.globalAlpha = Math.sin(p * Math.PI) * 0.9;
        ctx.beginPath();
        ctx.arc(d.leftX, d.y, r, 0, Math.PI * 2);
        ctx.arc(d.rightX, d.y, r, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // Floating musical notes drifting upward along track borders
    ctx.save();
    ctx.font = `bold ${Math.round(g.w * 0.022)}px sans-serif`;
    ctx.fillStyle = "rgba(224, 248, 255, 0.78)";
    const symbols = ["♪", "♫", "♪", "♫"];
    for (let i = 0; i < 4; i++) {
        const isLeft = i % 2 === 0;
        const progress = (t * 0.14 + i * 0.27) % 1;
        const depth = projectDepth(g, 1 - progress * 0.85);
        const nx = isLeft ? depth.leftX - g.w * 0.032 : depth.rightX + g.w * 0.02;
        const ny = depth.y + Math.sin(t * 3 + i) * 6;
        ctx.globalAlpha = Math.sin(progress * Math.PI) * 0.78;
        ctx.fillText(symbols[i], nx, ny);
    }
    ctx.restore();
}

// ============================================================================
// 3D Glossy Fish-Capsule Notes
// ============================================================================

function drawNotes(ctx: CanvasRenderingContext2D, g: TrackGeometry, state: RenderFrameState, t: number): void {
    const approach = state.approachTime;
    const now = state.songTime;

    // Pass 1: Draw Hold Note ribbons (straight, diagonal, and curved) & tail caps behind note heads
    for (const note of state.notes) {
        if (!note.duration || note.duration <= 0) continue;
        if (note.hit || note.suppressed) continue;
        if (note.missed && !note.holdBroken) continue;

        const endTime = note.time + note.duration;
        const headDt = note.time - now;
        const tailDt = endTime - now;
        if (headDt > approach || tailDt < -0.14) continue;

        const rawHeadP = note.holding ? 1.0 : 1 - headDt / approach;
        const rawTailP = 1 - tailDt / approach;
        const pTop = Math.max(0.002, rawTailP);
        const pBot = Math.min(1.06, rawHeadP);
        if (pBot <= pTop) continue;

        // Sample 14 smooth perspective slices so diagonal & curved holds bend cleanly in 3D
        const SEGMENTS = 14;
        const leftPts: { x: number; y: number }[] = [];
        const rightPts: { x: number; y: number }[] = [];
        const centerPts: { x: number; y: number; laneW: number; scale: number }[] = [];

        for (let s = 0; s <= SEGMENTS; s++) {
            const frac = s / SEGMENTS;
            const p = pTop + (pBot - pTop) * frac;
            const sampleTime = now + (1 - p) * approach;
            const lanePos = getHoldNoteLaneAt(note, sampleTime);
            const d = projectDepth(g, p);
            const laneW = (d.rightX - d.leftX) / 4;
            const cx = d.leftX + (lanePos + 0.5) * laneW;
            const halfW = laneW * 0.3;
            leftPts.push({ x: cx - halfW, y: d.y });
            rightPts.push({ x: cx + halfW, y: d.y });
            centerPts.push({ x: cx, y: d.y, laneW, scale: d.scale });
        }

        const topCenter = centerPts[0];
        const botCenter = centerPts[centerPts.length - 1];

        ctx.save();
        const ribbonGrad = ctx.createLinearGradient(0, topCenter.y, 0, botCenter.y);
        if (note.holdBroken) {
            ribbonGrad.addColorStop(0, "rgba(100, 116, 139, 0.22)");
            ribbonGrad.addColorStop(1, "rgba(71, 85, 105, 0.35)");
        } else if (note.holding) {
            ribbonGrad.addColorStop(0, "rgba(192, 132, 252, 0.74)");
            ribbonGrad.addColorStop(0.5, "rgba(244, 211, 126, 0.9)");
            ribbonGrad.addColorStop(1, "rgba(255, 248, 220, 0.96)");
        } else {
            ribbonGrad.addColorStop(0, "rgba(168, 85, 247, 0.42)");
            ribbonGrad.addColorStop(0.55, "rgba(192, 132, 252, 0.68)");
            ribbonGrad.addColorStop(1, "rgba(244, 211, 126, 0.8)");
        }

        ctx.fillStyle = ribbonGrad;
        ctx.beginPath();
        ctx.moveTo(leftPts[0].x, leftPts[0].y);
        for (let s = 1; s <= SEGMENTS; s++) {
            ctx.lineTo(leftPts[s].x, leftPts[s].y);
        }
        for (let s = SEGMENTS; s >= 0; s--) {
            ctx.lineTo(rightPts[s].x, rightPts[s].y);
        }
        ctx.closePath();
        ctx.fill();

        // Bright glowing ribbon borders following the curve
        ctx.strokeStyle = note.holdBroken
            ? "rgba(148, 163, 184, 0.45)"
            : note.holding
            ? "#fff8dc"
            : "rgba(244, 211, 126, 0.92)";
        ctx.lineWidth = note.holding ? 2.8 : 1.9;
        ctx.beginPath();
        ctx.moveTo(leftPts[0].x, leftPts[0].y);
        for (let s = 1; s <= SEGMENTS; s++) {
            ctx.lineTo(leftPts[s].x, leftPts[s].y);
        }
        ctx.moveTo(rightPts[0].x, rightPts[0].y);
        for (let s = 1; s <= SEGMENTS; s++) {
            ctx.lineTo(rightPts[s].x, rightPts[s].y);
        }
        ctx.stroke();

        // Tail cap pill at the curved end lane
        if (rawTailP >= 0.002 && rawTailP <= 1.06) {
            const capW = topCenter.laneW * 0.72;
            const capH = Math.max(5, g.h * 0.022 * topCenter.scale);
            ctx.fillStyle = note.holdBroken ? "#94a3b8" : "#f4d37e";
            roundRectPath(ctx, topCenter.x - capW * 0.5, topCenter.y - capH * 0.5, capW, capH, capH * 0.5);
            ctx.fill();
        }

        // Active holding aura gliding along the curve at the judge line
        if (note.holding) {
            const pulse = 0.85 + Math.sin(t * 24) * 0.15;
            const auraR = botCenter.laneW * 0.52 * pulse;
            const auraGrad = ctx.createRadialGradient(botCenter.x, botCenter.y, 2, botCenter.x, botCenter.y, auraR);
            auraGrad.addColorStop(0, "rgba(255, 250, 220, 0.98)");
            auraGrad.addColorStop(0.45, "rgba(244, 211, 126, 0.7)");
            auraGrad.addColorStop(1, "rgba(192, 132, 252, 0)");
            ctx.fillStyle = auraGrad;
            ctx.beginPath();
            ctx.arc(botCenter.x, botCenter.y, auraR, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    // Pass 2: Draw swimming fish silhouettes underneath all visible notes
    for (const note of state.notes) {
        if (note.hit || note.missed || note.suppressed || note.holding) continue;

        const dt = note.time - now;
        if (dt > approach || dt < -0.18) continue;

        const progress = 1 - dt / approach;
        const depth = projectDepth(g, Math.max(0.001, progress));
        const laneW = (depth.rightX - depth.leftX) / 4;
        const noteW = laneW * 0.86;

        drawSwimmingFishUnderNote(
            ctx,
            g,
            note.lane,
            progress,
            noteW,
            depth.scale,
            false,
            t + note.id * 0.55
        );
    }

    // Pass 3: Draw semi-transparent note capsules on top of the fish silhouettes
    for (const note of state.notes) {
        if (note.hit || note.missed || note.suppressed || note.holding) continue;

        const dt = note.time - now;
        if (dt > approach || dt < -0.18) continue;

        const progress = 1 - dt / approach;
        const depth = projectDepth(g, Math.max(0.001, progress));
        const trackW = depth.rightX - depth.leftX;
        const laneW = trackW / 4;
        const cx = depth.leftX + (note.lane + 0.5) * laneW;
        const noteW = laneW * 0.86;
        const noteH = Math.max(12, g.h * 0.068 * depth.scale);
        const isHoldHead = Boolean(note.duration && note.duration > 0);

        drawTranslucentNoteCapsule(
            ctx,
            cx,
            depth.y,
            noteW,
            noteH,
            depth.scale,
            isHoldHead ? "#f4d37e" : state.song.theme.noteGlow,
            false,
            t + note.id * 0.4
        );

        // Distinctive gold-violet rim on Hold Note heads so players spot them instantly
        if (isHoldHead) {
            ctx.save();
            const r = Math.min(noteH * 0.34, 12);
            ctx.strokeStyle = "#f4d37e";
            ctx.lineWidth = Math.max(2, 3 * depth.scale);
            roundRectPath(ctx, cx - noteW * 0.5, depth.y - noteH * 0.5, noteW, noteH, r);
            ctx.stroke();
            ctx.restore();
        }
    }
}

function drawFishCapsuleNote(
    ctx: CanvasRenderingContext2D,
    g: TrackGeometry,
    lane: number,
    progress: number,
    cx: number,
    cy: number,
    noteW: number,
    noteH: number,
    scale: number,
    noteGlow: string,
    dangerHint: boolean,
    t = 0
): void {
    drawSwimmingFishUnderNote(ctx, g, lane, progress, noteW, scale, dangerHint, t);
    drawTranslucentNoteCapsule(ctx, cx, cy, noteW, noteH, scale, noteGlow, dangerHint, t);
}

function drawSwimmingFishUnderNote(
    ctx: CanvasRenderingContext2D,
    g: TrackGeometry,
    lane: number,
    progress: number,
    noteW: number,
    scale: number,
    dangerHint: boolean,
    t: number
): void {
    if (progress <= 0.015) return;
    ctx.save();
    // Smoothly surface from the horizon at the far end of the track
    ctx.globalAlpha = Math.min(1, progress / 0.10);

    // Exact 3D lane center and tangent angle at this depth so the fish swims straight along its lane
    const curDepth = projectDepth(g, Math.max(0.002, progress));
    const curLaneW = (curDepth.rightX - curDepth.leftX) / 4;
    const cx = curDepth.leftX + (lane + 0.5) * curLaneW;
    const cy = curDepth.y;

    const aheadDepth = projectDepth(g, Math.max(0.003, progress + 0.025));
    const aheadLaneW = (aheadDepth.rightX - aheadDepth.leftX) / 4;
    const ax = aheadDepth.leftX + (lane + 0.5) * aheadLaneW;
    const ay = aheadDepth.y;

    const behindDepth = projectDepth(g, Math.max(0.001, progress - 0.025));
    const behindLaneW = (behindDepth.rightX - behindDepth.leftX) / 4;
    const bx = behindDepth.leftX + (lane + 0.5) * behindLaneW;
    const by = behindDepth.y;

    // Rotation so local +Y aligns with the lane direction toward the judgment line
    const laneAngle = Math.atan2(ay - by, ax - bx) - Math.PI * 0.5;
    ctx.translate(cx, cy);
    ctx.rotate(laneAngle);

    // Sleek, slender fish whose total length (~0.92 * noteW) stays well-proportioned at every depth
    const len = noteW * 0.92;
    const phase = t * 11.5;

    // Head extends forward (+Y) ahead of the note, tail trails behind (-Y)
    const headY = len * 0.42;
    const shoulderY = len * 0.16;
    const midY = -len * 0.14;
    const peduncleY = -len * 0.40;
    const tailTipY = -len * 0.58;
    const tailNotchY = -len * 0.49;

    // Traveling S-wave left/right along the spine as the fish swims forward
    const headX = Math.sin(phase) * len * 0.018;
    const shoulderX = Math.sin(phase - 0.75) * len * 0.032;
    const midX = Math.sin(phase - 1.6) * len * 0.062;
    const peduncleX = Math.sin(phase - 2.4) * len * 0.11;
    const tailTipX = Math.sin(phase - 3.15) * len * 0.18;

    // Slender, streamlined fish widths (with subtle perspective taper toward the tail)
    const shoulderHalfW = len * 0.105;
    const midHalfW = len * 0.066;
    const peduncleHalfW = len * 0.022;
    const tailSpread = len * 0.125;

    // Subtle underwater wake ripple trailing behind the wagging tail
    ctx.strokeStyle = dangerHint ? "rgba(248, 113, 113, 0.16)" : "rgba(186, 248, 255, 0.13)";
    ctx.lineWidth = Math.max(1, 1.4 * scale);
    ctx.beginPath();
    ctx.moveTo(peduncleX, peduncleY);
    ctx.quadraticCurveTo(tailTipX, tailTipY - len * 0.05, -Math.sin(phase - 3.4) * len * 0.11, tailTipY - len * 0.15);
    ctx.stroke();

    const traceBodyPath = (): void => {
        ctx.beginPath();
        // Sleek pointed snout
        ctx.moveTo(headX, headY);
        // Right flank: snout -> shoulder -> mid -> slender tail peduncle
        ctx.bezierCurveTo(
            headX + shoulderHalfW * 0.55,
            headY - len * 0.06,
            shoulderX + shoulderHalfW * 1.02,
            shoulderY + len * 0.11,
            shoulderX + shoulderHalfW,
            shoulderY
        );
        ctx.quadraticCurveTo(midX + midHalfW * 1.04, midY, peduncleX + peduncleHalfW, peduncleY);
        // Right lobe of forked tail fin
        ctx.quadraticCurveTo(
            (peduncleX + tailTipX) * 0.5 + tailSpread * 0.72,
            (peduncleY + tailTipY) * 0.5,
            tailTipX + tailSpread,
            tailTipY
        );
        // V-notch in center of tail fin
        ctx.quadraticCurveTo(
            tailTipX + tailSpread * 0.2,
            tailNotchY,
            peduncleX * 0.35 + tailTipX * 0.65,
            tailNotchY
        );
        // Left lobe of forked tail fin
        ctx.quadraticCurveTo(
            tailTipX - tailSpread * 0.2,
            tailNotchY,
            tailTipX - tailSpread,
            tailTipY
        );
        ctx.quadraticCurveTo(
            (peduncleX + tailTipX) * 0.5 - tailSpread * 0.72,
            (peduncleY + tailTipY) * 0.5,
            peduncleX - peduncleHalfW,
            peduncleY
        );
        // Left flank: peduncle -> mid -> shoulder -> snout
        ctx.quadraticCurveTo(midX - midHalfW * 1.04, midY, shoulderX - shoulderHalfW, shoulderY);
        ctx.bezierCurveTo(
            shoulderX - shoulderHalfW * 1.02,
            shoulderY + len * 0.11,
            headX - shoulderHalfW * 0.55,
            headY - len * 0.06,
            headX,
            headY
        );
        ctx.closePath();
    };

    // Soft underwater fish silhouette that blends naturally beneath the note
    ctx.save();
    ctx.shadowColor = "rgba(2, 14, 30, 0.24)";
    ctx.shadowBlur = Math.max(3, 6 * scale);
    ctx.shadowOffsetY = Math.max(1, 2 * scale);

    const bodyGrad = ctx.createLinearGradient(0, headY, 0, tailTipY);
    if (dangerHint) {
        bodyGrad.addColorStop(0, "rgba(69, 10, 10, 0.58)");
        bodyGrad.addColorStop(0.55, "rgba(127, 29, 29, 0.48)");
        bodyGrad.addColorStop(1, "rgba(69, 10, 10, 0.34)");
    } else {
        bodyGrad.addColorStop(0, "rgba(2, 20, 42, 0.48)");
        bodyGrad.addColorStop(0.5, "rgba(6, 46, 78, 0.42)");
        bodyGrad.addColorStop(1, "rgba(4, 28, 54, 0.30)");
    }
    ctx.fillStyle = bodyGrad;

    // Sleek swept-back pectoral fins
    const finFlutter = Math.sin(phase - 0.5) * len * 0.02;
    ctx.beginPath();
    ctx.moveTo(shoulderX - shoulderHalfW * 0.85, shoulderY + len * 0.02);
    ctx.quadraticCurveTo(
        shoulderX - len * 0.18,
        shoulderY - len * 0.04 + finFlutter,
        shoulderX - len * 0.19,
        shoulderY - len * 0.13 + finFlutter
    );
    ctx.quadraticCurveTo(
        shoulderX - len * 0.11,
        shoulderY - len * 0.10,
        shoulderX - shoulderHalfW * 0.75,
        shoulderY - len * 0.08
    );
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(shoulderX + shoulderHalfW * 0.85, shoulderY + len * 0.02);
    ctx.quadraticCurveTo(
        shoulderX + len * 0.18,
        shoulderY - len * 0.04 - finFlutter,
        shoulderX + len * 0.19,
        shoulderY - len * 0.13 - finFlutter
    );
    ctx.quadraticCurveTo(
        shoulderX + len * 0.11,
        shoulderY - len * 0.10,
        shoulderX + shoulderHalfW * 0.75,
        shoulderY - len * 0.08
    );
    ctx.closePath();
    ctx.fill();

    // Main fish body & forked tail
    traceBodyPath();
    ctx.fill();
    ctx.restore();

    // Whisper-subtle cyan rim so the silhouette stays gently visible without standing out too strongly
    ctx.strokeStyle = dangerHint ? "rgba(252, 165, 165, 0.20)" : "rgba(165, 235, 255, 0.15)";
    ctx.lineWidth = Math.max(0.8, 1.0 * scale);
    traceBodyPath();
    ctx.stroke();

    // Faint dorsal spine glint
    ctx.strokeStyle = dangerHint ? "rgba(254, 202, 202, 0.12)" : "rgba(186, 230, 253, 0.10)";
    ctx.lineWidth = Math.max(0.8, 1.1 * scale);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(shoulderX, shoulderY + len * 0.04);
    ctx.quadraticCurveTo(midX, midY, peduncleX, peduncleY + len * 0.05);
    ctx.stroke();

    ctx.restore();
}

function drawTranslucentNoteCapsule(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    noteW: number,
    noteH: number,
    scale: number,
    noteGlow: string,
    dangerHint: boolean,
    t = 0
): void {
    ctx.save();

    const x0 = cx - noteW * 0.5;
    const y0 = cy - noteH * 0.5;
    const r = Math.min(noteH * 0.34, 12);

    // Clear semi-transparent marine-glass body so the fish silhouette shows right through
    ctx.shadowColor = dangerHint ? "#ef4444" : noteGlow;
    ctx.shadowBlur = (dangerHint ? 18 : 12) * scale;

    const bodyGrad = ctx.createLinearGradient(x0, y0, x0, y0 + noteH);
    bodyGrad.addColorStop(0, "rgba(224, 249, 255, 0.46)");
    bodyGrad.addColorStop(0.24, "rgba(103, 232, 249, 0.24)");
    bodyGrad.addColorStop(0.55, "rgba(14, 165, 233, 0.16)");
    bodyGrad.addColorStop(0.84, "rgba(7, 89, 133, 0.22)");
    bodyGrad.addColorStop(1, "rgba(125, 211, 252, 0.44)");

    roundRectPath(ctx, x0, y0, noteW, noteH, r);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Animated diagonal specular shimmer sweep across the translucent glass surface
    const sweep = ((t * 1.4) % 1.8) - 0.4;
    if (sweep >= 0 && sweep <= 1) {
        ctx.save();
        roundRectPath(ctx, x0, y0, noteW, noteH, r);
        ctx.clip();
        const sx = x0 + sweep * noteW;
        const shimmerGrad = ctx.createLinearGradient(sx - noteW * 0.18, y0, sx + noteW * 0.18, y0 + noteH);
        shimmerGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
        shimmerGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.28)");
        shimmerGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = shimmerGrad;
        ctx.fillRect(x0, y0, noteW, noteH);
        ctx.restore();
    }

    // Subtle top specular glass gloss strip
    ctx.fillStyle = "rgba(255, 255, 255, 0.26)";
    roundRectPath(ctx, x0 + noteW * 0.09, y0 + noteH * 0.1, noteW * 0.82, noteH * 0.18, r * 0.5);
    ctx.fill();

    // Semi-translucent brushed chrome 3D endcaps
    const capW = Math.max(5, noteW * 0.082);
    const capGrad = ctx.createLinearGradient(0, y0, 0, y0 + noteH);
    capGrad.addColorStop(0, "rgba(255, 255, 255, 0.78)");
    capGrad.addColorStop(0.4, "rgba(148, 163, 184, 0.65)");
    capGrad.addColorStop(0.75, "rgba(226, 232, 240, 0.72)");
    capGrad.addColorStop(1, "rgba(51, 65, 85, 0.65)");
    ctx.fillStyle = capGrad;
    roundRectPath(ctx, x0, y0, capW, noteH, r * 0.7);
    ctx.fill();
    roundRectPath(ctx, x0 + noteW - capW, y0, capW, noteH, r * 0.7);
    ctx.fill();

    // Crisp outer rim highlight for clear timing readability
    roundRectPath(ctx, x0, y0, noteW, noteH, r);
    ctx.strokeStyle = dangerHint ? "#fca5a5" : "rgba(240, 249, 255, 0.95)";
    ctx.lineWidth = Math.max(1.5, 2.3 * scale);
    ctx.stroke();

    ctx.restore();
}

// ============================================================================
// Enemies (Disguised -> Ambush Reveal -> 3D Shaded Shark & Plastic Monster)
// ============================================================================

function drawEnemies(ctx: CanvasRenderingContext2D, g: TrackGeometry, state: RenderFrameState, t: number): void {
    for (const enemy of state.activeEnemies) {
        if (enemy.defeated) continue;
        const depth = projectDepth(g, Math.min(1.06, Math.max(0.02, enemy.progress)));
        const trackW = depth.rightX - depth.leftX;
        const laneW = trackW / 4;

        if (enemy.phase === "disguised") {
            const cx = depth.leftX + (enemy.disguiseLane + 0.5) * laneW;
            const noteW = laneW * 0.86;
            const noteH = Math.max(12, g.h * 0.068 * depth.scale);
            const aboutToReveal = enemy.progress > 0.4;
            ctx.save();
            if (aboutToReveal) {
                ctx.translate(Math.sin(t * 70) * 3, 0);
            }
            drawFishCapsuleNote(
                ctx,
                g,
                enemy.disguiseLane,
                Math.min(1.06, Math.max(0.02, enemy.progress)),
                cx,
                depth.y,
                noteW,
                noteH,
                depth.scale,
                state.song.theme.noteGlow,
                aboutToReveal,
                t + enemy.id * 0.7
            );
            ctx.restore();
            continue;
        }

        const laneX = depth.leftX + (enemy.disguiseLane + 0.5) * laneW;
        const sideCenterX = enemy.side === "left" ? depth.leftX + trackW * 0.25 : depth.leftX + trackW * 0.75;
        const blend = Math.max(0, Math.min(1, 1 - enemy.transformFlash * 1.4));
        const cx = laneX + (sideCenterX - laneX) * blend;
        const cy = depth.y;
        const popScale = 1 + enemy.transformFlash * 0.42;
        const sz = g.w * 0.11 * depth.scale * popScale;

        ctx.save();
        ctx.translate(cx, cy);

        // Sudden transformation shockwave + shattered note fragments
        if (enemy.transformFlash > 0.02) {
            const tf = 1 - enemy.transformFlash;
            ctx.save();
            ctx.globalAlpha = enemy.transformFlash;
            ctx.strokeStyle = enemy.kind === "shark" ? "#ff3b3b" : "#d946ef";
            ctx.lineWidth = 6 * enemy.transformFlash;
            ctx.beginPath();
            ctx.arc(0, 0, sz * (0.65 + tf * 1.8), 0, Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = "#7cf3ff";
            for (let i = 0; i < 10; i++) {
                const ang = (i / 10) * Math.PI * 2 + 0.3;
                const dist = sz * (0.4 + tf * 1.65);
                ctx.save();
                ctx.translate(Math.cos(ang) * dist, Math.sin(ang) * dist);
                ctx.rotate(ang + tf * 4);
                ctx.fillRect(-7, -3, 14, 6);
                ctx.restore();
            }
            ctx.restore();
        }

        // Menacing pulsing danger aura
        const auraGrad = ctx.createRadialGradient(0, 0, sz * 0.2, 0, 0, sz * 1.28);
        if (enemy.kind === "shark") {
            auraGrad.addColorStop(0, "rgba(239, 68, 68, 0.52)");
            auraGrad.addColorStop(1, "rgba(239, 68, 68, 0)");
        } else {
            auraGrad.addColorStop(0, "rgba(192, 38, 211, 0.52)");
            auraGrad.addColorStop(1, "rgba(192, 38, 211, 0)");
        }
        ctx.fillStyle = auraGrad;
        ctx.beginPath();
        ctx.arc(0, 0, sz * (1.15 + Math.sin(t * 16) * 0.1), 0, Math.PI * 2);
        ctx.fill();

        // Foaming bow-wave cutting through the ocean surface
        ctx.strokeStyle = "rgba(240, 249, 255, 0.78)";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, sz * 0.25, sz * 0.85, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();

        // Speed wake lines
        ctx.strokeStyle = "rgba(254, 202, 202, 0.65)";
        ctx.lineWidth = 2.5;
        for (let i = -2; i <= 2; i++) {
            ctx.beginPath();
            ctx.moveTo(i * sz * 0.24, -sz * 0.55);
            ctx.lineTo(i * sz * 0.3, -sz * (1.18 + (i % 2 === 0 ? 0.25 : 0)));
            ctx.stroke();
        }

        if (enemy.kind === "shark") {
            drawSharkGraphic(ctx, sz, t, enemy.hitFlash);
        } else {
            drawPlasticMonsterGraphic(ctx, sz, t, enemy.hitFlash);
        }

        // HP bar
        const barW = sz * 1.5;
        const barH = Math.max(8, sz * 0.14);
        const barY = -sz * 0.96;
        ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
        roundRectPath(ctx, -barW * 0.5, barY, barW, barH, 4);
        ctx.fill();

        const hpRatio = Math.max(0, enemy.hp / enemy.maxHp);
        ctx.fillStyle = hpRatio > 0.4 ? "#ef4444" : "#f97316";
        roundRectPath(ctx, -barW * 0.5 + 1.5, barY + 1.5, (barW - 3) * hpRatio, barH - 3, 3);
        ctx.fill();

        ctx.font = `900 ${Math.max(12, Math.round(sz * 0.23))}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillStyle = "#fef08a";
        ctx.strokeStyle = "rgba(127, 29, 29, 0.95)";
        ctx.lineWidth = 4;
        const label = enemy.kind === "shark" ? "⚠ サメ急襲!! 連打!" : "⚠ プラ怪人急襲!! 連打!";
        ctx.strokeText(label, 0, barY - 7);
        ctx.fillText(label, 0, barY - 7);

        ctx.restore();
    }
}

function drawSharkGraphic(ctx: CanvasRenderingContext2D, sz: number, t: number, hitFlash: number): void {
    const wobble = Math.sin(t * 11) * sz * 0.04;
    ctx.translate(wobble, 0);

    // Shadow in water beneath shark
    ctx.fillStyle = "rgba(2, 18, 36, 0.45)";
    ctx.beginPath();
    ctx.ellipse(0, sz * 0.22, sz * 0.78, sz * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3D Shaded dorsal fin
    const finGrad = ctx.createLinearGradient(-sz * 0.2, -sz * 0.75, sz * 0.2, -sz * 0.1);
    finGrad.addColorStop(0, hitFlash > 0.1 ? "#ffffff" : "#94a3b8");
    finGrad.addColorStop(1, hitFlash > 0.1 ? "#fecaca" : "#1e293b");
    ctx.fillStyle = finGrad;
    ctx.beginPath();
    ctx.moveTo(0, -sz * 0.78);
    ctx.quadraticCurveTo(-sz * 0.18, -sz * 0.45, -sz * 0.26, -sz * 0.12);
    ctx.lineTo(sz * 0.26, -sz * 0.12);
    ctx.closePath();
    ctx.fill();

    // 3D Shaded head & snout
    const bodyGrad = ctx.createRadialGradient(-sz * 0.18, -sz * 0.12, sz * 0.08, 0, sz * 0.05, sz * 0.72);
    bodyGrad.addColorStop(0, hitFlash > 0.1 ? "#ffffff" : "#94a3b8");
    bodyGrad.addColorStop(0.55, hitFlash > 0.1 ? "#fca5a5" : "#475569");
    bodyGrad.addColorStop(1, "#1e293b");
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, sz * 0.05, sz * 0.68, sz * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Wet specular highlight on snout
    ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
    ctx.beginPath();
    ctx.ellipse(-sz * 0.14, -sz * 0.14, sz * 0.26, sz * 0.1, -0.25, 0, Math.PI * 2);
    ctx.fill();

    // Belly & open jaws
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.ellipse(0, sz * 0.25, sz * 0.48, sz * 0.22, 0, 0, Math.PI);
    ctx.fill();

    ctx.fillStyle = "#7f1d1d";
    ctx.beginPath();
    ctx.ellipse(0, sz * 0.26, sz * 0.37, sz * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(i * sz * 0.092 - sz * 0.036, sz * 0.13);
        ctx.lineTo(i * sz * 0.092, sz * 0.26);
        ctx.lineTo(i * sz * 0.092 + sz * 0.036, sz * 0.13);
        ctx.closePath();
        ctx.fill();
    }

    // Fierce glowing eyes
    ctx.fillStyle = "#fef08a";
    ctx.shadowColor = "#ef4444";
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(-sz * 0.29, -sz * 0.05, sz * 0.075, 0, Math.PI * 2);
    ctx.arc(sz * 0.29, -sz * 0.05, sz * 0.075, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
}

function drawPlasticMonsterGraphic(ctx: CanvasRenderingContext2D, sz: number, t: number, hitFlash: number): void {
    const bounce = Math.sin(t * 9) * sz * 0.05;
    ctx.translate(0, bounce);

    // Water shadow
    ctx.fillStyle = "rgba(18, 6, 36, 0.48)";
    ctx.beginPath();
    ctx.ellipse(0, sz * 0.28, sz * 0.82, sz * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3D glossy toxic sludge & tangled plastic body
    const blobGrad = ctx.createRadialGradient(-sz * 0.2, -sz * 0.2, sz * 0.08, 0, 0, sz * 0.72);
    blobGrad.addColorStop(0, hitFlash > 0.1 ? "#ffffff" : "#c084fc");
    blobGrad.addColorStop(0.5, hitFlash > 0.1 ? "#f0abfc" : "#7e22ce");
    blobGrad.addColorStop(1, "#3b0764");
    ctx.fillStyle = blobGrad;
    ctx.beginPath();
    ctx.arc(0, 0, sz * 0.58, 0, Math.PI * 2);
    ctx.arc(-sz * 0.43, sz * 0.12, sz * 0.34, 0, Math.PI * 2);
    ctx.arc(sz * 0.43, sz * 0.12, sz * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fb923c";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Crushed PET bottle & cap protruding from monster
    ctx.fillStyle = "rgba(186, 230, 253, 0.8)";
    ctx.fillRect(-sz * 0.38, -sz * 0.56, sz * 0.22, sz * 0.24);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(-sz * 0.34, -sz * 0.63, sz * 0.14, sz * 0.08);
    ctx.fillStyle = "#fb923c";
    ctx.fillRect(sz * 0.16, -sz * 0.5, sz * 0.22, sz * 0.2);

    // Toxic glowing eyes
    ctx.fillStyle = "#bef264";
    ctx.shadowColor = "#84cc16";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.ellipse(-sz * 0.2, -sz * 0.04, sz * 0.11, sz * 0.08, -0.2, 0, Math.PI * 2);
    ctx.ellipse(sz * 0.2, -sz * 0.04, sz * 0.11, sz * 0.08, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Jagged mouth
    ctx.strokeStyle = "#fef08a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-sz * 0.28, sz * 0.22);
    ctx.lineTo(-sz * 0.12, sz * 0.14);
    ctx.lineTo(0, sz * 0.26);
    ctx.lineTo(sz * 0.12, sz * 0.14);
    ctx.lineTo(sz * 0.28, sz * 0.22);
    ctx.stroke();
}

// ============================================================================
// Judgment Bar, Splashes, Shot Beams
// ============================================================================

function drawJudgmentBar(ctx: CanvasRenderingContext2D, g: TrackGeometry, state: RenderFrameState, t: number): void {
    const barH = g.h * 0.072;
    const x0 = g.judgeLeftX - g.w * 0.012;
    const barW = g.judgeRightX - g.judgeLeftX + g.w * 0.024;
    const y0 = g.judgeY - barH * 0.5;
    const beatPulse = 0.5 + 0.5 * Math.sin(t * 16.5); // subtle 158 BPM pulse

    ctx.save();
    // 3D drop shadow under receptor bar
    ctx.fillStyle = "rgba(2, 16, 36, 0.52)";
    roundRectPath(ctx, x0 + 2, y0 + 5, barW, barH, 11);
    ctx.fill();

    // Frosted dark marine-glass receptor base
    const fillGrad = ctx.createLinearGradient(x0, y0, x0, y0 + barH);
    fillGrad.addColorStop(0, "rgba(14, 52, 88, 0.72)");
    fillGrad.addColorStop(0.5, "rgba(8, 34, 62, 0.64)");
    fillGrad.addColorStop(1, "rgba(18, 74, 114, 0.78)");
    roundRectPath(ctx, x0, y0, barW, barH, 10);
    ctx.fillStyle = fillGrad;
    ctx.fill();

    // Individual 3D recessed receptor key pads (depress & glow when tapped!)
    const keys = ["D", "F", "J", "K"];
    const laneW = (g.judgeRightX - g.judgeLeftX) / 4;
    for (let i = 0; i < 4; i++) {
        const padX = g.judgeLeftX + i * laneW + 4;
        const padW = laneW - 8;
        const pressed = state.lanePressed[i];
        const flash = state.lanePressFlash[i];
        const pressY = pressed ? 2.5 : 0;

        const padGrad = ctx.createLinearGradient(padX, y0 + 4, padX, y0 + barH - 4);
        if (pressed || flash > 0.15) {
            padGrad.addColorStop(0, `rgba(254, 240, 138, ${0.42 + flash * 0.38})`);
            padGrad.addColorStop(1, `rgba(56, 189, 248, ${0.35 + flash * 0.35})`);
        } else {
            padGrad.addColorStop(0, "rgba(186, 230, 253, 0.16)");
            padGrad.addColorStop(1, "rgba(15, 23, 42, 0.32)");
        }
        roundRectPath(ctx, padX, y0 + 4 + pressY, padW, barH - 8, 7);
        ctx.fillStyle = padGrad;
        ctx.fill();

        ctx.strokeStyle = pressed || flash > 0.15 ? "#fef08a" : "rgba(186, 230, 253, 0.35)";
        ctx.lineWidth = pressed ? 2.2 : 1.2;
        ctx.stroke();

        ctx.font = `900 ${Math.round(g.h * 0.026)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = pressed || flash > 0.2 ? "#fef08a" : "rgba(224, 242, 254, 0.82)";
        ctx.fillText(keys[i], padX + padW * 0.5, g.judgeY + pressY);
    }

    // Outer metallic-cyan-to-gold glowing bevel border
    const borderGrad = ctx.createLinearGradient(x0, y0, x0 + barW, y0);
    borderGrad.addColorStop(0, "#7cf3ff");
    borderGrad.addColorStop(0.5, "#e0f2fe");
    borderGrad.addColorStop(1, "#fde047");

    ctx.shadowColor = "rgba(124, 243, 255, 0.85)";
    ctx.shadowBlur = 12 + beatPulse * 8;
    ctx.strokeStyle = borderGrad;
    ctx.lineWidth = 3.2;
    roundRectPath(ctx, x0, y0, barW, barH, 10);
    ctx.stroke();
    ctx.restore();
}

function drawSplashes(ctx: CanvasRenderingContext2D, g: TrackGeometry, state: RenderFrameState): void {
    for (const sp of state.splashes) {
        const ratio = sp.age / sp.duration;
        if (ratio >= 1) continue;
        const alpha = 1 - ratio;
        const pos = getLaneCenterAtJudge(g, sp.lane);

        ctx.save();
        ctx.globalAlpha = alpha;

        // Concentric water ripple rings on the ocean surface
        ctx.strokeStyle = "#e0f2fe";
        ctx.lineWidth = 3 * (1 - ratio * 0.5);
        ctx.beginPath();
        ctx.ellipse(pos.x, pos.y, g.w * (0.028 + ratio * 0.062), g.h * (0.013 + ratio * 0.028), 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = sp.color;
        ctx.lineWidth = 2 * (1 - ratio * 0.5);
        ctx.beginPath();
        ctx.ellipse(pos.x, pos.y, g.w * (0.015 + ratio * 0.04), g.h * (0.008 + ratio * 0.018), 0, 0, Math.PI * 2);
        ctx.stroke();

        // Splash crown & flying water droplets
        ctx.fillStyle = "#f0f9ff";
        for (let i = 0; i < 9; i++) {
            const ang = -Math.PI * 0.12 - (i / 8) * Math.PI * 0.76;
            const dist = g.h * (0.022 + ratio * 0.095);
            const dx = Math.cos(ang) * dist * 1.25;
            const dy = Math.sin(ang) * dist + ratio * ratio * g.h * 0.05;
            ctx.beginPath();
            ctx.arc(pos.x + dx, pos.y + dy, Math.max(1.5, 4.8 * (1 - ratio)), 0, Math.PI * 2);
            ctx.fill();
        }

        // Judgment text
        const lift = ratio * g.h * 0.08;
        const scale = 1 + Math.sin(Math.min(1, ratio * 3) * Math.PI) * 0.18;
        ctx.translate(pos.x, pos.y - g.h * 0.07 - lift);
        ctx.scale(scale, scale);
        ctx.font = `900 ${Math.round(g.h * 0.042)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.strokeStyle = "rgba(5, 25, 48, 0.88)";
        ctx.lineWidth = 5;
        ctx.strokeText(sp.label, 0, 0);
        ctx.fillStyle = sp.color;
        ctx.fillText(sp.label, 0, 0);

        ctx.restore();
    }
}

function drawShotBeams(ctx: CanvasRenderingContext2D, state: RenderFrameState): void {
    for (const beam of state.shotBeams) {
        const ratio = beam.age / beam.duration;
        if (ratio >= 1) continue;
        ctx.save();
        ctx.globalAlpha = 1 - ratio;
        ctx.strokeStyle = "#fef08a";
        ctx.shadowColor = "#38bdf8";
        ctx.shadowBlur = 14;
        ctx.lineWidth = 5 * (1 - ratio * 0.6);
        ctx.beginPath();
        ctx.moveTo(beam.fromX, beam.fromY);
        ctx.lineTo(beam.toX, beam.toY);
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(beam.toX, beam.toY, 11 * (1 - ratio), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

// ============================================================================
// Caught Fish Leap Animation (pulled out of the ocean & arcing into Aquarium!)
// ============================================================================

function computeCaughtFishPos(
    g: TrackGeometry,
    cf: CaughtFishAnim
): { x: number; y: number; angle: number; scale: number; alpha: number } {
    const u = Math.min(1, cf.age / cf.duration);
    const start = getLaneCenterAtJudge(g, cf.lane);
    const tankTopL = g.w * 0.24;
    const tankTopR = g.w * 0.76;
    const endX = tankTopL + (tankTopR - tankTopL) * cf.targetTankRatioX;
    const endY = g.tankTopY + g.h * 0.085;

    // High graceful parabolic arc upward as the rod yanks the fish out of the water, then drops into tank
    const x = start.x + (endX - start.x) * u;
    const arcPeak = g.h * 0.26;
    const y = start.y + (endY - start.y) * u - Math.sin(u * Math.PI) * arcPeak;

    const dx = endX - start.x;
    const dy = (endY - start.y) - Math.cos(u * Math.PI) * Math.PI * arcPeak;
    const angle = Math.atan2(dy, dx);
    const scale = 0.85 + Math.sin(u * Math.PI) * 0.45;
    const alpha = u > 0.85 ? (1 - u) / 0.15 : 1;

    return { x, y, angle, scale, alpha };
}

function drawCaughtFishes(ctx: CanvasRenderingContext2D, g: TrackGeometry, state: RenderFrameState, t: number): void {
    for (const cf of state.caughtFishes) {
        const u = cf.age / cf.duration;
        if (u >= 1) continue;
        const pos = computeCaughtFishPos(g, cf);
        const sz = g.w * 0.025 * pos.scale;

        ctx.save();
        ctx.globalAlpha = pos.alpha;

        // Trailing droplets or sparkles depending on caught item
        const trailColor =
            cf.itemKind === "card"
                ? "rgba(254, 240, 138, 0.92)"
                : cf.itemKind === "pack"
                  ? "rgba(124, 243, 255, 0.9)"
                  : "rgba(224, 248, 255, 0.85)";
        ctx.fillStyle = trailColor;
        for (let i = 1; i <= 5; i++) {
            const backU = Math.max(0, u - i * 0.032);
            const bp = computeCaughtFishPos(g, { ...cf, age: backU * cf.duration });
            ctx.beginPath();
            ctx.arc(bp.x, bp.y + i * 2, Math.max(1.2, 4.0 - i * 0.55), 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.translate(pos.x, pos.y);

        if (cf.itemKind === "pack") {
            drawReeledPack(ctx, sz * 1.45, cf.packRarity ?? "normal", u, t);
        } else if (cf.itemKind === "card") {
            drawReeledCard(ctx, sz * 1.6, cf.cardRarity ?? "R", u, t);
        } else {
            ctx.rotate(pos.angle);
            drawRealisticFish(
                ctx,
                0,
                0,
                sz,
                1,
                cf.bodyColor,
                cf.bellyColor,
                cf.finColor,
                Math.sin(t * 28 + cf.lane) * 0.32
            );
            ctx.fillStyle = "#fef08a";
            ctx.beginPath();
            ctx.arc(sz * 0.2, -sz * 0.35, 3.2 * (1 - u * 0.5), 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.restore();
    }
}

function drawReeledPack(
    ctx: CanvasRenderingContext2D,
    size: number,
    rarity: PackRarity,
    u: number,
    t: number
): void {
    const w = size * 0.86;
    const h = size * 1.24;
    const tilt = Math.sin(u * Math.PI * 2.5) * 0.28;

    ctx.save();
    ctx.rotate(tilt);

    const isRare = rarity !== "normal";
    const glowColor =
        rarity === "?R" ? "#c084fc" :
        rarity === "SR" ? "#fbbf24" :
        rarity === "R" ? "#34d399" : "#38bdf8";

    ctx.shadowColor = glowColor;
    ctx.shadowBlur = isRare ? 22 : 14;

    const grad = ctx.createLinearGradient(-w * 0.5, -h * 0.5, w * 0.5, h * 0.5);
    if (rarity === "?R") {
        grad.addColorStop(0, "#e9d5ff");
        grad.addColorStop(0.5, "#9333ea");
        grad.addColorStop(1, "#4c1d95");
    } else if (rarity === "SR") {
        grad.addColorStop(0, "#fef08a");
        grad.addColorStop(0.5, "#f59e0b");
        grad.addColorStop(1, "#b45309");
    } else if (rarity === "R") {
        grad.addColorStop(0, "#a7f3d0");
        grad.addColorStop(0.5, "#10b981");
        grad.addColorStop(1, "#047857");
    } else {
        grad.addColorStop(0, "#bae6fd");
        grad.addColorStop(0.5, "#0ea5e9");
        grad.addColorStop(1, "#0369a1");
    }

    roundRectPath(ctx, -w * 0.5, -h * 0.5, w, h, 6);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
    ctx.fillRect(-w * 0.48, -h * 0.5, w * 0.96, h * 0.11);
    ctx.fillRect(-w * 0.48, h * 0.39, w * 0.96, h * 0.11);

    roundRectPath(ctx, -w * 0.5, -h * 0.5, w, h, 6);
    ctx.strokeStyle = isRare ? "#fef08a" : "#ffffff";
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = "#fffbeb";
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = "#b45309";
    ctx.font = `900 ${Math.round(w * 0.42)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(rarity === "normal" ? "!" : rarity, 0, 1);

    const sx = Math.cos(t * 14) * w * 0.65;
    const sy = Math.sin(t * 14) * h * 0.5;
    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
}

function drawReeledCard(
    ctx: CanvasRenderingContext2D,
    size: number,
    rarity: Rarity,
    u: number,
    t: number
): void {
    const w = size * 0.92;
    const h = w * 1.48;
    const spinX = 0.72 + 0.28 * Math.cos(u * Math.PI * 3);
    const tilt = Math.sin(u * Math.PI * 2) * 0.2;

    ctx.save();
    ctx.rotate(tilt);
    ctx.scale(spinX, 1);

    // Lightweight unified "?" mystery card (avoids heavy PNG decoding stutter during 60fps gameplay)
    const isHigh = rarity === "?R" || rarity === "!R";
    ctx.shadowColor = isHigh ? "#d946ef" : "#fde047";
    ctx.shadowBlur = 18;

    const cardGrad = ctx.createLinearGradient(-w * 0.5, -h * 0.5, w * 0.5, h * 0.5);
    cardGrad.addColorStop(0, isHigh ? "#4c1d95" : "#1e3a8a");
    cardGrad.addColorStop(0.5, isHigh ? "#701a75" : "#0f294d");
    cardGrad.addColorStop(1, "#0b1930");
    roundRectPath(ctx, -w * 0.5, -h * 0.5, w, h, 7);
    ctx.fillStyle = cardGrad;
    ctx.fill();

    ctx.shadowBlur = 0;
    // Inner golden frame
    roundRectPath(ctx, -w * 0.42, -h * 0.43, w * 0.84, h * 0.86, 5);
    ctx.strokeStyle = "rgba(254, 240, 138, 0.72)";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Outer bright rim
    roundRectPath(ctx, -w * 0.5, -h * 0.5, w, h, 7);
    ctx.strokeStyle = "#fffbeb";
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Bold "?" emblem in the center
    ctx.font = `900 ${Math.max(14, Math.round(w * 0.68))}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fef08a";
    ctx.fillText("?", 0, 1);

    ctx.fillStyle = "#fef08a";
    for (let i = 0; i < 4; i++) {
        const ang = t * 9 + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * w * 0.72, Math.sin(ang) * h * 0.52, 3.2, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.restore();
}

// ============================================================================
// Realistic 3D-Shaded Fishing Rods with Yank-Up / Reel-Up Animation!
// ============================================================================

function drawFishingRods(ctx: CanvasRenderingContext2D, g: TrackGeometry, state: RenderFrameState, t: number): void {
    drawSingleRod(ctx, g, "left", state.leftRod, state.caughtFishes, t);
    drawSingleRod(ctx, g, "right", state.rightRod, state.caughtFishes, t);
}

function drawSingleRod(
    ctx: CanvasRenderingContext2D,
    g: TrackGeometry,
    side: TrackSide,
    rod: RodVisualState,
    caughtFishes: CaughtFishAnim[],
    t: number
): void {
    const isLeft = side === "left";
    const baseX = isLeft ? g.w * 0.055 : g.w * 0.945;
    const baseY = g.h * 0.76;

    // If rod HP is 0: hide the rod completely and show a broken-rod status pill!
    if (rod.hp <= 0) {
        ctx.save();
        if (rod.brokenFlash > 0.02) {
            const bf = 1 - rod.brokenFlash;
            ctx.globalAlpha = rod.brokenFlash;
            ctx.strokeStyle = "#f87171";
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(baseX, baseY - g.h * 0.1, 16 + bf * 55, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
        drawRodHpBadge(ctx, g, side, baseX, baseY, rod);
        ctx.restore();
        return;
    }

    // Animation progress: u = 0 right at hit -> u = 1 settled
    const u = 1 - rod.whipAge;
    const active = rod.whipAge > 0.001;
    const strength = rod.pullStrength;

    // 2-stage realistic fishing yank-up curve:
    // 0.00..0.16: quick hook-set dip downward & rod bends taut
    // 0.16..0.62: dramatic YANK UPWARD & BACKWARD pulling the fish into the air!
    // 0.62..1.00: smooth elastic settle back to ready stance
    let pullLiftY = 0;
    let pullBackX = 0;
    let bendFlex = 0;
    if (active) {
        if (u < 0.16) {
            const p = u / 0.16;
            pullLiftY = p * g.h * 0.035 * strength; // brief downward hook snap
            bendFlex = p * g.h * 0.07 * strength;
        } else if (u < 0.62) {
            const p = (u - 0.16) / 0.46;
            const easeOut = 1 - Math.pow(1 - p, 2.5);
            pullLiftY = (g.h * 0.035 - easeOut * g.h * 0.19) * strength; // strong upward yank!
            pullBackX = easeOut * g.w * 0.042 * (isLeft ? -1 : 1) * strength;
            bendFlex = (1 - p * 0.5) * g.h * 0.08 * strength;
        } else {
            const p = (u - 0.62) / 0.38;
            const easeInOut = p * p * (3 - 2 * p);
            const peakLift = -g.h * 0.155 * strength;
            const peakBack = g.w * 0.042 * (isLeft ? -1 : 1) * strength;
            pullLiftY = peakLift * (1 - easeInOut);
            pullBackX = peakBack * (1 - easeInOut);
            bendFlex = (1 - easeInOut) * g.h * 0.03 * strength;
        }
    }

    const idleBob = Math.sin(t * 2.2 + (isLeft ? 0 : 1.5)) * 3;
    const tipX =
        (isLeft
            ? g.w * 0.245 + rod.currentLanePos * g.w * 0.045
            : g.w * 0.755 - (3 - rod.currentLanePos) * g.w * 0.045) + pullBackX;
    const tipY = g.h * 0.42 + pullLiftY + idleBob;

    // Mid control point bows outward/upward under fish tension
    const ctrlX = (baseX + tipX) * 0.5 + (isLeft ? -g.w * 0.018 : g.w * 0.018);
    const ctrlY = (baseY + tipY) * 0.5 - g.h * 0.06 - bendFlex * 0.7;

    // Attach line to the newest leaping fish on this side while it's rising, otherwise to the water surface bobber
    const risingFish = caughtFishes.find((cf) => cf.side === side && cf.age / cf.duration < 0.58);
    const lineEnd = risingFish
        ? computeCaughtFishPos(g, risingFish)
        : getLaneCenterAtJudge(g, rod.currentLanePos);

    ctx.save();

    // Soft cast shadow of rod
    ctx.strokeStyle = "rgba(4, 22, 42, 0.32)";
    ctx.lineWidth = Math.max(6, g.w * 0.007);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(baseX + 6, baseY + 10);
    ctx.quadraticCurveTo(ctrlX + 8, ctrlY + 14, tipX + 8, tipY + 16);
    ctx.stroke();

    // Cork/wood ergonomic handle grip
    const handleEndX = baseX + (tipX - baseX) * 0.2;
    const handleEndY = baseY + (tipY - baseY) * 0.2;
    const gripGrad = ctx.createLinearGradient(baseX, baseY, handleEndX, handleEndY);
    gripGrad.addColorStop(0, "#451a03");
    gripGrad.addColorStop(0.5, "#92400e");
    gripGrad.addColorStop(1, "#78350f");
    ctx.strokeStyle = gripGrad;
    ctx.lineWidth = Math.max(9, g.w * 0.01);
    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.lineTo(handleEndX, handleEndY);
    ctx.stroke();

    // Tapered metallic/carbon rod shaft
    const shaftGrad = ctx.createLinearGradient(baseX, baseY, tipX, tipY);
    if (isLeft) {
        shaftGrad.addColorStop(0, "#b45309");
        shaftGrad.addColorStop(0.5, "#f59e0b");
        shaftGrad.addColorStop(1, "#fef08a");
    } else {
        shaftGrad.addColorStop(0, "#1e3a8a");
        shaftGrad.addColorStop(0.5, "#2563eb");
        shaftGrad.addColorStop(1, "#93c5fd");
    }
    ctx.strokeStyle = shaftGrad;
    ctx.lineWidth = Math.max(4.5, g.w * 0.0052);
    ctx.beginPath();
    ctx.moveTo(baseX + (tipX - baseX) * 0.16, baseY + (tipY - baseY) * 0.16);
    ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
    ctx.stroke();

    // Specular metallic highlight along shaft
    ctx.strokeStyle = "rgba(255, 255, 255, 0.65)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(baseX + (tipX - baseX) * 0.2, baseY + (tipY - baseY) * 0.2);
    ctx.quadraticCurveTo(ctrlX, ctrlY - 2, tipX, tipY);
    ctx.stroke();

    // Metallic line-guide rings spaced along the rod shaft
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1.6;
    for (const frac of [0.42, 0.64, 0.84]) {
        const omt = 1 - frac;
        const gx = omt * omt * baseX + 2 * omt * frac * ctrlX + frac * frac * tipX;
        const gy = omt * omt * baseY + 2 * omt * frac * ctrlY + frac * frac * tipY;
        ctx.beginPath();
        ctx.arc(gx, gy - 2, 2.8, 0, Math.PI * 2);
        ctx.stroke();
    }

    // Metallic spinning reel with spool & crank handle
    const reelX = baseX + (tipX - baseX) * 0.21;
    const reelY = baseY + (tipY - baseY) * 0.21 + g.h * 0.018;
    const reelR = g.w * 0.012;
    const reelGrad = ctx.createRadialGradient(reelX - 3, reelY - 3, 2, reelX, reelY, reelR);
    reelGrad.addColorStop(0, "#f8fafc");
    reelGrad.addColorStop(0.55, "#94a3b8");
    reelGrad.addColorStop(1, "#334155");
    ctx.fillStyle = reelGrad;
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(reelX, reelY, reelR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Spinning crank handle (rotates fast during reel-up!)
    const crankAngle = active ? u * Math.PI * 6 : t * 0.5;
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(reelX, reelY);
    ctx.lineTo(reelX + Math.cos(crankAngle) * reelR * 1.15, reelY + Math.sin(crankAngle) * reelR * 1.15);
    ctx.stroke();

    // Taut glistening fishing line
    ctx.strokeStyle = risingFish ? "rgba(255, 255, 240, 0.95)" : "rgba(240, 249, 255, 0.85)";
    ctx.lineWidth = risingFish ? 2.0 : 1.5;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    if (risingFish) {
        // Straight taut line when pulling a leaping fish!
        ctx.lineTo(lineEnd.x, lineEnd.y);
    } else {
        ctx.quadraticCurveTo(
            (tipX + lineEnd.x) * 0.5 + (isLeft ? 8 : -8),
            (tipY + lineEnd.y) * 0.5 + 16,
            lineEnd.x,
            lineEnd.y
        );
    }
    ctx.stroke();

    // Floating bobber on the water surface (when not pulling a fish mid-air)
    if (!risingFish) {
        ctx.fillStyle = isLeft ? "#f59e0b" : "#38bdf8";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(lineEnd.x, lineEnd.y, 4.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    }

    // Golden revival burst ring when rod comes back to full HP
    if (rod.reviveFlash > 0.02) {
        const rf = 1 - rod.reviveFlash;
        ctx.globalAlpha = rod.reviveFlash;
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 4.5 * rod.reviveFlash;
        ctx.beginPath();
        ctx.arc(baseX, baseY - g.h * 0.12, 18 + rf * 64, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
    }

    // Compact Rod HP bar anchored cleanly under each rod handle
    drawRodHpBadge(ctx, g, side, baseX, baseY, rod);

    ctx.restore();
}

function drawRodHpBadge(
    ctx: CanvasRenderingContext2D,
    g: TrackGeometry,
    side: TrackSide,
    baseX: number,
    _baseY: number,
    rod: RodVisualState
): void {
    const isBroken = rod.hp <= 0;
    const badgeW = g.w * 0.105;
    const badgeH = Math.max(20, g.h * 0.052);
    const bx = Math.max(6, Math.min(g.w - badgeW - 6, baseX - badgeW * 0.5));
    const by = Math.min(g.h - badgeH - 6, g.h * 0.885);

    ctx.save();
    ctx.fillStyle = isBroken ? "rgba(92, 24, 32, 0.92)" : "rgba(25, 46, 64, 0.92)";
    roundRectPath(ctx, bx, by, badgeW, badgeH, 8);
    ctx.fill();
    ctx.strokeStyle = isBroken ? "#fda4af" : "rgba(213, 190, 143, 0.65)";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.font = `800 ${Math.max(8, Math.round(g.h * 0.0165))}px "Hiragino Kaku Gothic ProN", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = isBroken ? "#fecdd3" : "#f6f1e3";
    const secLeft = Math.ceil(rod.reviveTimer);
    const hpDisplay = Number.isInteger(rod.hp) ? String(rod.hp) : rod.hp.toFixed(1);
    const label = isBroken
        ? `${side === "left" ? "左竿" : "右竿"} 復活 ${secLeft}s`
        : `${side === "left" ? "左竿" : "右竿"} ${hpDisplay}/${rod.maxHp}`;
    ctx.fillText(label, bx + badgeW * 0.5, by + badgeH * 0.36);

    const barW = badgeW * 0.82;
    const barH = Math.max(5, badgeH * 0.22);
    const barX = bx + (badgeW - barW) * 0.5;
    const barY = by + badgeH * 0.64;

    ctx.fillStyle = "rgba(10, 24, 38, 0.85)";
    roundRectPath(ctx, barX, barY, barW, barH, barH * 0.5);
    ctx.fill();

    if (isBroken) {
        const recoverRatio =
            rod.reviveDuration > 0
                ? Math.max(0, Math.min(1, 1 - rod.reviveTimer / rod.reviveDuration))
                : 0;
        ctx.fillStyle = "#f4d37e";
        roundRectPath(ctx, barX, barY, barW * recoverRatio, barH, barH * 0.5);
        ctx.fill();
    } else {
        const ratio = Math.max(0, Math.min(1, rod.hp / rod.maxHp));
        ctx.fillStyle = ratio > 0.5 ? "#56dfd0" : ratio > 0.25 ? "#f4d37e" : "#fb7185";
        roundRectPath(ctx, barX, barY, barW * ratio, barH, barH * 0.5);
        ctx.fill();
    }
    ctx.restore();
}

// ============================================================================
// Aquarium HP Bar Only (clean cozy pill at bottom center)
// ============================================================================

function drawAquarium(ctx: CanvasRenderingContext2D, g: TrackGeometry, state: RenderFrameState, _t: number): void {
    ctx.save();

    const hpRatio = state.maxTankHp > 0 ? Math.max(0, Math.min(1, state.tankHp / state.maxTankHp)) : 0;
    const hpPct = Math.round(hpRatio * 100);
    const pillW = g.w * 0.34;
    const pillH = Math.max(36, g.h * 0.072);
    const pillX = (g.w - pillW) * 0.5;
    const pillY = g.h * 0.875;

    // Soft drop shadow
    ctx.fillStyle = "rgba(6, 20, 32, 0.45)";
    roundRectPath(ctx, pillX, pillY + 4, pillW, pillH, pillH * 0.5);
    ctx.fill();

    // Aquarium dark-marine glass pill background (flashes red on damage)
    ctx.fillStyle =
        state.tankDamageFlash > 0.1
            ? "rgba(110, 28, 36, 0.94)"
            : "rgba(25, 46, 64, 0.92)";
    roundRectPath(ctx, pillX, pillY, pillW, pillH, pillH * 0.5);
    ctx.fill();

    ctx.strokeStyle = state.tankDamageFlash > 0.1 ? "#fda4af" : "rgba(213, 190, 143, 0.65)";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    const barW = pillW * 0.86;
    const barH = Math.max(10, pillH * 0.28);
    const barX = (g.w - barW) * 0.5;
    const barY = pillY + pillH * 0.57;

    ctx.font = `800 ${Math.round(g.h * 0.022)}px "Hiragino Kaku Gothic ProN", sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = hpPct <= 25 ? "#fecdd3" : "#f6f1e3";
    const hpLabel =
        state.maxTankHp > 100
            ? `飼育場 HP: ${Math.max(0, Math.round(state.tankHp))} / ${Math.round(state.maxTankHp)}`
            : `飼育場 HP: ${hpPct}%`;
    ctx.fillText(hpLabel, g.w * 0.5, pillY + pillH * 0.43);

    ctx.fillStyle = "rgba(10, 24, 38, 0.88)";
    roundRectPath(ctx, barX, barY, barW, barH, barH * 0.5);
    ctx.fill();

    const hpGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
    if (hpPct > 50) {
        hpGrad.addColorStop(0, "#38c6b6");
        hpGrad.addColorStop(1, "#9ef2df");
    } else if (hpPct > 25) {
        hpGrad.addColorStop(0, "#d9a438");
        hpGrad.addColorStop(1, "#f4d37e");
    } else {
        hpGrad.addColorStop(0, "#dc2626");
        hpGrad.addColorStop(1, "#fb7185");
    }
    ctx.fillStyle = hpGrad;
    roundRectPath(ctx, barX + 1, barY + 1, Math.max(0, (barW - 2) * hpRatio), barH - 2, barH * 0.5);
    ctx.fill();

    ctx.restore();
}

function drawRealisticFish(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    sz: number,
    dir: 1 | -1,
    bodyColor: string,
    bellyColor: string,
    finColor: string,
    tailWag = 0
): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);

    // Dorsal fin
    ctx.fillStyle = finColor;
    ctx.beginPath();
    ctx.moveTo(-sz * 0.25, -sz * 0.42);
    ctx.quadraticCurveTo(sz * 0.05, -sz * 0.82, sz * 0.35, -sz * 0.38);
    ctx.closePath();
    ctx.fill();

    // Animated wagging forked tail fin
    const wagY = tailWag * sz;
    ctx.beginPath();
    ctx.moveTo(-sz * 0.72, 0);
    ctx.lineTo(-sz * 1.32, -sz * 0.46 + wagY);
    ctx.lineTo(-sz * 1.1, wagY * 0.5);
    ctx.lineTo(-sz * 1.32, sz * 0.46 + wagY);
    ctx.closePath();
    ctx.fill();

    // 3D shaded fish body (top back -> bright silvery belly)
    const bodyGrad = ctx.createLinearGradient(0, -sz * 0.52, 0, sz * 0.52);
    bodyGrad.addColorStop(0, bodyColor);
    bodyGrad.addColorStop(0.55, bodyColor);
    bodyGrad.addColorStop(1, bellyColor);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, sz, sz * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(15, 23, 42, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Glossy scale sheen highlight
    ctx.fillStyle = "rgba(255, 255, 255, 0.38)";
    ctx.beginPath();
    ctx.ellipse(sz * 0.1, -sz * 0.22, sz * 0.45, sz * 0.12, -0.1, 0, Math.PI * 2);
    ctx.fill();

    // Pectoral fin
    ctx.fillStyle = finColor;
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.ellipse(sz * 0.05, sz * 0.18, sz * 0.26, sz * 0.12, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Eye
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(sz * 0.52, -sz * 0.1, sz * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(sz * 0.56, -sz * 0.1, sz * 0.075, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(sz * 0.53, -sz * 0.13, sz * 0.03, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
}

function drawDangerVignette(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    state: RenderFrameState,
    t: number
): void {
    const revealed = state.activeEnemies.find((e) => !e.defeated && e.phase === "revealed");
    if (!revealed) return;

    const pulse = 0.22 + Math.sin(t * 14) * 0.1 + revealed.transformFlash * 0.28;
    const vig = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.3,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.68
    );
    vig.addColorStop(0, "rgba(220, 38, 38, 0)");
    vig.addColorStop(
        1,
        revealed.kind === "shark" ? `rgba(220, 38, 38, ${pulse})` : `rgba(147, 51, 234, ${pulse})`
    );

    ctx.save();
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
}

function roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
): void {
    const radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}
