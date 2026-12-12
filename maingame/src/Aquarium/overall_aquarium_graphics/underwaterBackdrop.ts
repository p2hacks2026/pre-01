import "./underwaterBackdrop.css";

type UnderwaterStage = "ocean" | "deep" | "river";

interface UnderwaterPalette {
    top: string;
    mid: string;
    bottom: string;
    surfaceGlow: string;
    rayColor: string;
    rayCore: string;
    rayCount: number;
    rayStrength: number;
    moteColor: string;
    silhouette: string;
}

export const UNDERWATER_PALETTES: Record<UnderwaterStage, UnderwaterPalette> = {
    // 朝〜夕方（5:00〜17:59）: 朝の光が差し込む海
    ocean: {
        top: "#2ba4c7",
        mid: "#0e5c82",
        bottom: "#05233d",
        surfaceGlow: "rgba(255, 250, 232, 0.92)",
        rayColor: "rgba(186, 244, 255, 0.22)",
        rayCore: "rgba(254, 243, 199, 0.24)",
        rayCount: 9,
        rayStrength: 1.12,
        moteColor: "#fef9c3",
        silhouette: "#062a42",
    },
    // 夜（18:00〜4:59）: 星降る深海
    deep: {
        top: "#0b2545",
        mid: "#06142e",
        bottom: "#020714",
        surfaceGlow: "rgba(125, 211, 252, 0.42)",
        rayColor: "rgba(96, 165, 250, 0.11)",
        rayCore: "rgba(165, 243, 252, 0.09)",
        rayCount: 6,
        rayStrength: 0.65,
        moteColor: "#67e8f9",
        silhouette: "#030a1a",
    },
    river: {
        top: "#2ca58d",
        mid: "#126666",
        bottom: "#08333a",
        surfaceGlow: "rgba(254, 252, 232, 0.88)",
        rayColor: "rgba(204, 251, 241, 0.2)",
        rayCore: "rgba(253, 230, 138, 0.22)",
        rayCount: 9,
        rayStrength: 1.15,
        moteColor: "#fef08a",
        silhouette: "#092e33",
    },
};

// --- Draw Underwater Backdrop & Piercing Sunbeams (God Rays) ---
function drawUnderwaterLight(
    ctx: CanvasRenderingContext2D, W: number, H: number, s: UnderwaterPalette, t: number, rayBoost: number,
): void {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, s.top);
    grad.addColorStop(0.45, s.mid);
    grad.addColorStop(1, s.bottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Bright Underside of Water Surface (Snell's Window Glow at Top)
    const sunOriginX = W * 0.62;
    const surfaceGlow = ctx.createRadialGradient(
        sunOriginX,
        -H * 0.08,
        10,
        sunOriginX,
        H * 0.04,
        W * 0.65,
    );
    surfaceGlow.addColorStop(0, s.surfaceGlow);
    surfaceGlow.addColorStop(0.35, s.rayCore);
    surfaceGlow.addColorStop(1, "rgba(0,0,0,0)");

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = surfaceGlow;
    ctx.fillRect(0, 0, W, H);

    // Undulating bright surface caustic ribbons right under top edge
    for (let r = 0; r < 3; r++) {
        ctx.beginPath();
        const yBase = H * (0.025 + r * 0.026);
        ctx.moveTo(0, 0);
        for (let x = 0; x <= W + 16; x += 16) {
            const wave =
                Math.sin(x * 0.015 + t * (1.2 + r * 0.35) + r * 2) * (5 + r * 2) +
                Math.cos(x * 0.028 - t * 0.9) * 3;
            ctx.lineTo(x, yBase + wave);
        }
        ctx.lineTo(W, 0);
        ctx.closePath();
        ctx.fillStyle = s.surfaceGlow;
        ctx.globalAlpha = (0.28 - r * 0.08) * s.rayStrength;
        ctx.fill();
    }

    // Volumetric Diagonal Sunbeams
    for (let i = 0; i < s.rayCount; i++) {
        const frac = i / (s.rayCount - 1);
        const topX = W * (0.14 + frac * 0.78) + Math.sin(t * 0.42 + i * 1.3) * 22;
        const spreadAngle = (frac - 0.52) * 0.48 - 0.16;
        const topW = W * (0.028 + (i % 3) * 0.015);
        const botW = topW * (2.6 + (i % 2) * 0.9);
        const rayLen = H * (0.78 + (i % 3) * 0.14);
        const botX = topX + Math.sin(spreadAngle) * rayLen;

        const shimmer = 0.55 + 0.45 * Math.sin(t * 0.75 + i * 1.9);
        const rayGrad = ctx.createLinearGradient(topX, 0, botX, rayLen);
        rayGrad.addColorStop(0, i % 2 === 0 ? s.rayCore : s.rayColor);
        rayGrad.addColorStop(0.55, s.rayColor);
        rayGrad.addColorStop(1, "rgba(255,255,255,0)");

        ctx.fillStyle = rayGrad;
        ctx.globalAlpha = shimmer * s.rayStrength * rayBoost;
        ctx.beginPath();
        ctx.moveTo(topX - topW * 0.5, -10);
        ctx.lineTo(topX + topW * 0.5, -10);
        ctx.lineTo(botX + botW * 0.5, rayLen);
        ctx.lineTo(botX - botW * 0.5, rayLen);
        ctx.closePath();
        ctx.fill();
    }
    ctx.restore();
}

// --- Draw Stage-Specific Foreground/Midground Silhouettes ---
function drawStageEnvironment(
    ctx: CanvasRenderingContext2D, W: number, H: number, stage: UnderwaterStage, s: UnderwaterPalette, t: number,
): void {
    ctx.save();
    ctx.fillStyle = s.silhouette;

    if (stage === "ocean") {
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.moveTo(0, H);
        ctx.quadraticCurveTo(W * 0.14, H * 0.84, W * 0.28, H);
        ctx.moveTo(W * 0.72, H);
        ctx.quadraticCurveTo(W * 0.88, H * 0.8, W, H * 0.88);
        ctx.lineTo(W, H);
        ctx.closePath();
        ctx.fill();
    } else if (stage === "deep") {
        ctx.globalAlpha = 0.8;
        ctx.beginPath();
        ctx.moveTo(0, H);
        ctx.lineTo(W * 0.18, H * 0.87);
        ctx.lineTo(W * 0.34, H);
        ctx.moveTo(W * 0.66, H);
        ctx.lineTo(W * 0.86, H * 0.84);
        ctx.lineTo(W, H * 0.92);
        ctx.lineTo(W, H);
        ctx.closePath();
        ctx.fill();

        ctx.save();
        ctx.globalCompositeOperation = "screen";
        [0.24, 0.86].forEach((jx, idx) => {
            const x = jx * W;
            const y = H * (0.64 + idx * 0.08) + Math.sin(t * 1.1 + idx * 3) * 8;
            const g = ctx.createRadialGradient(x, y, 2, x, y, 24);
            g.addColorStop(0, "rgba(103, 232, 249, 0.45)");
            g.addColorStop(1, "rgba(56, 189, 248, 0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, y, 24, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.restore();
    } else {
        ctx.globalAlpha = 0.72;
        for (let i = 0; i < 9; i++) {
            const rx = W * (0.04 + i * 0.12);
            const ry = H * (0.96 + (i % 2) * 0.03);
            ctx.beginPath();
            ctx.ellipse(rx, ry, 42 + (i % 3) * 18, 16 + (i % 2) * 8, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.strokeStyle = s.silhouette;
        ctx.lineWidth = 3.2;
        ctx.lineCap = "round";
        [0.06, 0.1, 0.88, 0.92, 0.95].forEach((gx, idx) => {
            const baseX = gx * W;
            const h = H * (0.24 + (idx % 3) * 0.08);
            const sway = Math.sin(t * 1.7 + idx) * 18;
            ctx.beginPath();
            ctx.moveTo(baseX, H + 4);
            ctx.quadraticCurveTo(baseX + sway * 0.5, H - h * 0.5, baseX + sway, H - h);
            ctx.stroke();
        });
    }

    ctx.restore();
}

export function drawUnderwaterBackdrop(
    ctx: CanvasRenderingContext2D, width: number, height: number, stage: UnderwaterStage, time: number, rayBoost = 1,
): void {
    const palette = UNDERWATER_PALETTES[stage];
    drawUnderwaterLight(ctx, width, height, palette, time, rayBoost);
    drawStageEnvironment(ctx, width, height, stage, palette, time);
}
