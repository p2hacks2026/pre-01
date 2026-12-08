import type { Rarity } from "../../fishData/type/rarity.ts";

interface VfxParticle {
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    color: string;
    tint?: string;
    rainbow?: boolean;
    huePhase?: number;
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

export interface PackVfxController {
    emitCutSparks(clientX: number, clientY: number, count?: number, maxRank?: number, dir?: "ltr" | "rtl"): void;
    emitBubbleBurst(packRect: DOMRect, maxRank?: number, count?: number, spreadFullScreen?: boolean): void;
    emitSlitLineBurst(packRect: DOMRect, maxRank?: number): void;
    emitBurstExplosion(tier: Rarity): void;
    dispose(): void;
}

/**
 * Renders the luminous underwater atmosphere matching the AQUA NOTE menu scene.
 */
export function startMenuBackdropLoop(root: HTMLElement, canvas: HTMLCanvasElement): () => void {
    const ctx = canvas.getContext("2d");
    if (!ctx) return () => {};

    let rafId = 0;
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
        const rect = root.getBoundingClientRect();
        width = Math.max(1, rect.width);
        height = Math.max(1, rect.height);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resizeBg();

    function drawBg(now: number): void {
        if (!root.isConnected) return;
        const rect = root.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && (Math.abs(rect.width - width) > 2 || Math.abs(rect.height - height) > 2)) {
            resizeBg();
        }

        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;
        elapsedTotal += dt;
        const t = elapsedTotal;

        // 1. Luminous tank water gradient
        const waterGrad = ctx!.createLinearGradient(0, 0, 0, height);
        waterGrad.addColorStop(0, "#2b9eb3");
        waterGrad.addColorStop(0.45, "#14617a");
        waterGrad.addColorStop(1, "#093145");
        ctx!.fillStyle = waterGrad;
        ctx!.fillRect(0, 0, width, height);

        // 2. Snell's window glow, surface caustic ribbons, and diagonal god rays
        const sunOriginX = width * 0.62;
        const surfaceGlow = ctx!.createRadialGradient(
            sunOriginX, -height * 0.08, 10,
            sunOriginX, height * 0.04, width * 0.65,
        );
        surfaceGlow.addColorStop(0, "rgba(240, 253, 255, 0.9)");
        surfaceGlow.addColorStop(0.35, "rgba(255, 251, 235, 0.17)");
        surfaceGlow.addColorStop(1, "rgba(0, 0, 0, 0)");

        ctx!.save();
        ctx!.globalCompositeOperation = "screen";
        ctx!.fillStyle = surfaceGlow;
        ctx!.fillRect(0, 0, width, height * 0.65);

        for (let r = 0; r < 3; r++) {
            ctx!.beginPath();
            const yBase = height * (0.024 + r * 0.025);
            ctx!.moveTo(0, 0);
            for (let x = 0; x <= width + 16; x += 16) {
                const wave =
                    Math.sin(x * 0.015 + t * (1.2 + r * 0.35) + r * 2) * (5 + r * 2) +
                    Math.cos(x * 0.028 - t * 0.9) * 3;
                ctx!.lineTo(x, yBase + wave);
            }
            ctx!.lineTo(width, 0);
            ctx!.closePath();
            ctx!.fillStyle = "rgba(240, 253, 255, 0.92)";
            ctx!.globalAlpha = (0.27 - r * 0.08) * 1.05;
            ctx!.fill();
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
            const rayGrad = ctx!.createLinearGradient(topX, 0, botX, rayLen);
            rayGrad.addColorStop(0, i % 2 === 0 ? "rgba(255, 251, 235, 0.17)" : "rgba(207, 250, 254, 0.19)");
            rayGrad.addColorStop(0.55, "rgba(207, 250, 254, 0.15)");
            rayGrad.addColorStop(1, "rgba(255, 255, 255, 0)");

            ctx!.fillStyle = rayGrad;
            ctx!.globalAlpha = shimmer * 1.05;
            ctx!.beginPath();
            ctx!.moveTo(topX - topW * 0.5, -10);
            ctx!.lineTo(topX + topW * 0.5, -10);
            ctx!.lineTo(botX + botW * 0.5, rayLen);
            ctx!.lineTo(botX - botW * 0.5, rayLen);
            ctx!.closePath();
            ctx!.fill();
        }
        ctx!.restore();

        // 3. Soft tank floor contour, swaying aquatic plants, and glass sheen
        ctx!.save();
        ctx!.fillStyle = "#0b384c";
        ctx!.globalAlpha = 0.58;
        ctx!.beginPath();
        ctx!.moveTo(0, height);
        ctx!.quadraticCurveTo(width * 0.48, height * 0.92, width, height * 0.96);
        ctx!.lineTo(width, height);
        ctx!.closePath();
        ctx!.fill();

        ctx!.strokeStyle = "#0d4a5e";
        ctx!.lineWidth = Math.max(2.5, width * 0.003);
        ctx!.lineCap = "round";
        [0.06, 0.1, 0.84, 0.89, 0.94].forEach((px, idx) => {
            const x = px * width;
            const plantH = height * (0.18 + (idx % 3) * 0.07);
            const sway = Math.sin(t * 1.35 + idx * 1.15) * 10;
            ctx!.beginPath();
            ctx!.moveTo(x, height + 2);
            ctx!.quadraticCurveTo(x + sway * 0.4, height - plantH * 0.55, x + sway, height - plantH);
            ctx!.stroke();
        });

        ctx!.globalCompositeOperation = "screen";
        const glassGrad = ctx!.createLinearGradient(width * 0.86, 0, width * 0.96, height);
        glassGrad.addColorStop(0, "rgba(255, 255, 255, 0.09)");
        glassGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.02)");
        glassGrad.addColorStop(1, "rgba(255, 255, 255, 0.07)");
        ctx!.fillStyle = glassGrad;
        ctx!.globalAlpha = 1;
        ctx!.beginPath();
        ctx!.moveTo(width * 0.88, 0);
        ctx!.lineTo(width * 0.93, 0);
        ctx!.lineTo(width * 0.84, height);
        ctx!.lineTo(width * 0.79, height);
        ctx!.closePath();
        ctx!.fill();
        ctx!.restore();

        // 4. Floating luminous motes
        ctx!.save();
        ctx!.globalCompositeOperation = "screen";
        for (const mote of bgMotes) {
            mote.x += mote.vx * dt;
            mote.y += mote.vy * dt;
            if (mote.y < -0.02) { mote.y = 1.02; mote.x = Math.random(); }
            if (mote.x < -0.02) mote.x = 1.02;
            if (mote.x > 1.02) mote.x = -0.02;
            const pulse = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.8 + mote.phase));
            ctx!.globalAlpha = pulse;
            ctx!.fillStyle = mote.phase > Math.PI ? "#fde68a" : "#e0f2fe";
            ctx!.beginPath();
            ctx!.arc(mote.x * width, mote.y * height, mote.r, 0, Math.PI * 2);
            ctx!.fill();
        }
        ctx!.restore();

        // 5. Rising translucent ambient bubbles
        ctx!.save();
        for (const b of bgBubbles) {
            b.y -= b.vy * dt;
            b.wobble += dt * 2.2;
            if (b.y < -0.03) { b.y = 1.03; b.x = Math.random(); }
            const bx = (b.x + Math.sin(b.wobble) * b.wobbleAmp) * width;
            const by = b.y * height;
            ctx!.strokeStyle = "rgba(224, 247, 255, 0.42)";
            ctx!.lineWidth = 1;
            ctx!.beginPath();
            ctx!.arc(bx, by, b.r, 0, Math.PI * 2);
            ctx!.stroke();

            ctx!.fillStyle = "rgba(255, 255, 255, 0.45)";
            ctx!.beginPath();
            ctx!.arc(bx - b.r * 0.3, by - b.r * 0.3, Math.max(0.6, b.r * 0.28), 0, Math.PI * 2);
            ctx!.fill();
        }
        ctx!.restore();

        rafId = requestAnimationFrame(drawBg);
    }

    rafId = requestAnimationFrame(drawBg);
    return () => cancelAnimationFrame(rafId);
}

/**
 * Fullscreen 60fps VFX overlay for cut sparks, underwater bubbles, and rarity shockwaves.
 */
export function createPackVfx(root: HTMLElement, canvas: HTMLCanvasElement): PackVfxController {
    const ctx = canvas.getContext("2d");
    const particles: VfxParticle[] = [];
    const rings: VfxRing[] = [];
    let rafId = 0;

    function resize(): void {
        if (!ctx) return;
        const rect = root.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (rect.width > 0 && rect.height > 0) {
            canvas.width = Math.round(rect.width * dpr);
            canvas.height = Math.round(rect.height * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
    }

    function frame(): void {
        if (!ctx || !root.isConnected) return;
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (w > 0 && h > 0 && Math.abs(canvas.width - Math.round(w * Math.min(window.devicePixelRatio || 1, 2))) > 4) {
            resize();
        }
        ctx.clearRect(0, 0, w, h);

        if (root.classList.contains("is-gacha-mode") && Math.random() < 0.25 && particles.length < 120) {
            particles.push({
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

        for (let i = rings.length - 1; i >= 0; i--) {
            const rg = rings[i];
            rg.r += (rg.maxR - rg.r) * 0.11;
            rg.life -= 0.032;
            if (rg.life <= 0) { rings.splice(i, 1); continue; }
            ctx.save();
            ctx.globalAlpha = rg.life * 0.75;
            ctx.strokeStyle = rg.color;
            ctx.lineWidth = 5 * rg.life;
            ctx.beginPath();
            ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }

        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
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
                particles.splice(i, 1);
                continue;
            }

            ctx.save();
            ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
            ctx.translate(p.x, p.y);
            if (p.shape === "bubble") {
                const r = p.size;
                if (p.rainbow) {
                    const hue = ((p.huePhase ?? 0) + (p.wobble ?? 0) * 32) % 360;
                    const hue2 = (hue + 115) % 360;
                    const hue3 = (hue + 230) % 360;

                    const fillGrad = ctx.createRadialGradient(-r * 0.28, -r * 0.28, r * 0.08, 0, 0, r);
                    fillGrad.addColorStop(0, "rgba(255, 255, 255, 0.56)");
                    fillGrad.addColorStop(0.45, `hsla(${hue}, 96%, 72%, 0.28)`);
                    fillGrad.addColorStop(0.78, `hsla(${hue2}, 96%, 68%, 0.36)`);
                    fillGrad.addColorStop(1, `hsla(${hue3}, 96%, 74%, 0.54)`);
                    ctx.fillStyle = fillGrad;
                    ctx.beginPath();
                    ctx.arc(0, 0, r, 0, Math.PI * 2);
                    ctx.fill();

                    const rimGrad = ctx.createLinearGradient(-r, -r, r, r);
                    rimGrad.addColorStop(0, `hsla(${hue}, 100%, 76%, 0.96)`);
                    rimGrad.addColorStop(0.5, `hsla(${hue2}, 100%, 72%, 0.96)`);
                    rimGrad.addColorStop(1, `hsla(${hue3}, 100%, 76%, 0.96)`);
                    ctx.strokeStyle = rimGrad;
                    ctx.lineWidth = Math.max(1.3, r * 0.16);
                    ctx.stroke();

                    // Iridescent inner soap-bubble interference arc
                    ctx.strokeStyle = `hsla(${(hue + 60) % 360}, 100%, 82%, 0.72)`;
                    ctx.lineWidth = Math.max(0.9, r * 0.1);
                    ctx.beginPath();
                    ctx.arc(0, 0, r * 0.72, Math.PI * 0.1, Math.PI * 0.65);
                    ctx.stroke();
                } else {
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
                }

                ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
                ctx.beginPath();
                ctx.ellipse(-r * 0.34, -r * 0.34, Math.max(0.9, r * 0.28), Math.max(0.6, r * 0.17), -Math.PI / 4, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = "rgba(255, 255, 255, 0.48)";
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

        rafId = requestAnimationFrame(frame);
    }

    resize();
    rafId = requestAnimationFrame(frame);

    return {
        emitCutSparks(clientX, clientY, count = 6, maxRank = 1, dir = "ltr"): void {
            const rect = root.getBoundingClientRect();
            const x = clientX - rect.left;
            const y = clientY - rect.top;
            const accent = maxRank >= 4 ? "#f0abfc" : maxRank >= 3 ? "#fde047" : "#7dd3fc";
            const dirSign = dir === "rtl" ? 1 : -1;
            for (let i = 0; i < count; i++) {
                const spreadY = (Math.random() - 0.5) * 4.2;
                const spdX = dirSign * (1.4 + Math.random() * 4.5) + (Math.random() - 0.5) * 1.8;
                particles.push({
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
            const isRainbow = maxRank >= 4;
            for (let b = 0; b < 2; b++) {
                particles.push({
                    x: x + (Math.random() - 0.5) * 10,
                    y: y + (Math.random() - 0.5) * 6,
                    vx: (Math.random() - 0.5) * 1.4,
                    vy: -1.1 - Math.random() * 2.0,
                    size: 2.5 + Math.random() * 4.2,
                    color: "#e0f7ff",
                    tint: accent,
                    rainbow: isRainbow,
                    huePhase: Math.random() * 360,
                    life: 1,
                    decay: 0.013 + Math.random() * 0.008,
                    wobble: Math.random() * Math.PI * 2,
                    wobbleSpeed: 0.1 + Math.random() * 0.08,
                    shape: "bubble",
                });
            }
        },

        emitBubbleBurst(packRect, maxRank = 1, count = 46, spreadFullScreen = false): void {
            const rect = root.getBoundingClientRect();
            const leftX = packRect.left - rect.left;
            const width = packRect.width;
            const slitY = packRect.top - rect.top + packRect.height * 0.18;
            const isRainbow = maxRank >= 4;
            const tint = isRainbow ? "#f0abfc" : maxRank >= 3 ? "#fef08a" : "#7dd3fc";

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

                particles.push({
                    x, y, vx, vy,
                    size: radius,
                    color: "#e0f7ff",
                    tint: i % 3 === 0 ? tint : "#bae6fd",
                    rainbow: isRainbow,
                    huePhase: (i * 37 + Math.random() * 60) % 360,
                    life: 1,
                    decay: 0.0055 + Math.random() * 0.0055,
                    wobble: Math.random() * Math.PI * 2,
                    wobbleSpeed: 0.08 + Math.random() * 0.09,
                    shape: "bubble",
                });
            }
        },

        emitSlitLineBurst(packRect, maxRank = 1): void {
            const rect = root.getBoundingClientRect();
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
                particles.push({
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
        },

        emitBurstExplosion(tier): void {
            const rect = root.getBoundingClientRect();
            const cx = rect.width * 0.5;
            const cy = rect.height * 0.46;
            const palette = tier === "?R" || tier === "!R"
                ? ["#f472b6", "#38bdf8", "#fde047", "#c084fc", "#ffffff"]
                : tier === "SR"
                ? ["#fef08a", "#fbbf24", "#f59e0b", "#ffffff"]
                : tier === "R"
                ? ["#6ee7b7", "#34d399", "#ffffff"]
                : ["#bae6fd", "#38bdf8", "#ffffff"];

            rings.push({ x: cx, y: cy, r: 24, maxR: Math.max(rect.width, rect.height) * 0.55, color: palette[0], life: 1 });
            if (tier === "SR" || tier === "?R" || tier === "!R") {
                rings.push({ x: cx, y: cy, r: 8, maxR: Math.max(rect.width, rect.height) * 0.7, color: palette[1], life: 1 });
            }

            const num = tier === "?R" || tier === "!R" ? 85 : tier === "SR" ? 65 : tier === "R" ? 32 : 20;
            for (let i = 0; i < num; i++) {
                const ang = Math.random() * Math.PI * 2;
                const spd = 3 + Math.random() * (tier === "?R" || tier === "!R" || tier === "SR" ? 11 : 6.5);
                particles.push({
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
        },

        dispose(): void {
            cancelAnimationFrame(rafId);
        },
    };
}
