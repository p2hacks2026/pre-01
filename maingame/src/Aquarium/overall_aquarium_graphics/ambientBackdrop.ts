import type { HabitatType } from "../../fishData/type/habitType.ts";
import { AQUARIUM_FLOOR_DEPTH, createFloorTexture, drawWaveFloor } from "./aquariumFloor.ts";
import { drawUnderwaterBackdrop, UNDERWATER_PALETTES } from "./underwaterBackdrop.ts";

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
    setHabitat(habitat: HabitatType): void;
    stop(): void;
}

/**
 * Draws the aquarium background, including the river and deep sea from the title screen.
 */
export function createAmbientBackdrop(canvas: HTMLCanvasElement, { showFloor = false } = {}): AmbientBackdropController | undefined {
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    let width = 0;
    let height = 0;
    let rafId = 0;
    let lastTime = performance.now();
    let elapsedTotal = 0;
    let habitat: HabitatType = "sea";
    let floorTexture: HTMLCanvasElement | undefined;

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
        floorTexture = undefined;
    };

    resize();
    const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    resizeObserver?.observe(canvas);

    const drawSea = (t: number): void => {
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
        ctx.fillRect(0, 0, width, height);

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
        ctx.globalAlpha = 0.58;
        if (!showFloor) {
            ctx.fillStyle = "#0b384c";
            ctx.beginPath();
            ctx.moveTo(0, height);
            ctx.quadraticCurveTo(width * 0.48, height * 0.92, width, height * 0.96);
            ctx.lineTo(width, height);
            ctx.closePath();
            ctx.fill();
        }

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
    };

    const renderFrame = (now: number): void => {
        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;
        elapsedTotal += dt;
        const t = elapsedTotal;
        const stage = habitat === "deepSea" ? "deep" : habitat === "river" ? "river" : undefined;
        if (stage) drawUnderwaterBackdrop(ctx, width, height, stage, t);
        else drawSea(t);
        const stageMoteColor = stage ? UNDERWATER_PALETTES[stage].moteColor : undefined;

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
            ctx.fillStyle = stageMoteColor ?? (mote.phase > Math.PI ? "#fde68a" : "#e0f2fe");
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

        if (showFloor) {
            const top = height * AQUARIUM_FLOOR_DEPTH;
            if (habitat !== "extra") {
                floorTexture ??= createFloorTexture(habitat, width, height - top, Math.min(window.devicePixelRatio || 1, 2));
                ctx.drawImage(floorTexture, 0, top, width, height - top);
            }
            drawWaveFloor(ctx, habitat, width, top, height, t);
        }
        rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return {
        setHabitat(nextHabitat): void {
            if (habitat === nextHabitat) return;
            habitat = nextHabitat;
            floorTexture = undefined;
            ripples.length = 0;
        },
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
