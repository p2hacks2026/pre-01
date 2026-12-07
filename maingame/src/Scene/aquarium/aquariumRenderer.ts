import type { Fish } from "../../fishData/class/fish.ts";
import type { Rarity } from "../../fishData/type/rarity.ts";

const fishColors: Record<Rarity, string> = {
    C: "#7ee5f5",
    R: "#87efae",
    SR: "#ffd285",
    "?R": "#ceb1ff",
    "!R": "#ff9ab2",
};

const dropDuration = 0.5;
const firstBubbleTime = 0.15;
const bubbleLifetime = 0.7;
const bubbleCount = 9;
const fishMargin = 40;

function dropY(progress: number, startY: number, endY: number): number {
    const ease = progress * progress * (3 - 2 * progress);
    return startY + (endY - startY) * ease;
}

export function drawFish(
    context: CanvasRenderingContext2D,
    rarity: Rarity,
    x: number,
    y: number,
    scale: number,
    direction = 1,
    tilt = 0,
): void {
    context.save();
    context.translate(x, y);
    context.scale(scale * direction, scale);
    context.rotate(tilt);
    context.fillStyle = fishColors[rarity];

    context.beginPath();
    context.moveTo(-15, 0);
    context.lineTo(-36, -14);
    context.lineTo(-32, 0);
    context.lineTo(-36, 14);
    context.closePath();
    context.fill();

    context.beginPath();
    context.moveTo(-23, 0);
    context.bezierCurveTo(-9, -22, 22, -22, 34, 0);
    context.bezierCurveTo(22, 22, -9, 22, -23, 0);
    context.fill();

    context.fillStyle = "#ffffff70";
    context.beginPath();
    context.ellipse(1, 3, 9, 3, -0.4, 0, Math.PI * 2);
    context.fill();

    context.fillStyle = "#123041";
    context.beginPath();
    context.arc(21, -3, 3.1, 0, Math.PI * 2);
    context.fill();
    context.restore();
}

interface Swimmer {
    x: number;
    y: number;
    vx: number;
    vy: number;
    entry?: { x: number; y: number; age: number };
}

export class AquariumRenderer {
    private readonly context: CanvasRenderingContext2D;
    private readonly resizeObserver: ResizeObserver;
    private swimmers = new Map<Fish, Swimmer>();
    private width = 0;
    private height = 0;
    private frame: number;
    private lastTime: number | undefined;

    constructor(context: CanvasRenderingContext2D) {
        this.context = context;
        const { canvas } = context;
        this.resize(canvas.clientWidth, canvas.clientHeight);
        this.resizeObserver = new ResizeObserver(([entry]) => {
            this.resize(entry.contentRect.width, entry.contentRect.height);
        });
        this.resizeObserver.observe(canvas);
        this.frame = requestAnimationFrame(this.animate);
    }

    setFish(fish: readonly Fish[], animateEntry = false): void {
        const swimmers = new Map<Fish, Swimmer>();
        for (const current of fish) {
            let swimmer = this.swimmers.get(current);
            if (!swimmer) {
                const x = 0.15 + Math.random() * 0.7;
                const y = animateEntry ? 0.28 + Math.random() * 0.25 : 0.15 + Math.random() * 0.7;
                swimmer = {
                    x,
                    y,
                    vx: (0.07 + Math.random() * 0.07) * (Math.random() < 0.5 ? -1 : 1),
                    vy: (0.025 + Math.random() * 0.04) * (Math.random() < 0.5 ? -1 : 1),
                    entry: animateEntry ? { x, y, age: 0 } : undefined,
                };
            }
            swimmers.set(current, swimmer);
        }
        this.swimmers = swimmers;
    }

    stop(): void {
        cancelAnimationFrame(this.frame);
        this.resizeObserver.disconnect();
    }

    private resize(width: number, height: number): void {
        this.width = width;
        this.height = height;
        const { canvas } = this.context;
        const pixelRatio = window.devicePixelRatio || 1;
        canvas.width = Math.round(width * pixelRatio);
        canvas.height = Math.round(height * pixelRatio);
        this.context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    }

    private drawEntryBubbles(x: number, landingY: number, age: number, scale: number): void {
        const { context } = this;
        context.save();
        context.strokeStyle = "#d4fcff";
        context.lineWidth = Math.max(1, 1.2 * scale);
        for (let index = 0; index < bubbleCount; index++) {
            const fraction = index / (bubbleCount - 1);
            const birthTime = dropDuration - (dropDuration - firstBubbleTime) * (1 - fraction);
            const progress = (age - birthTime) / bubbleLifetime;
            if (progress < 0 || progress >= 1) continue;

            const spread = (index % 2 === 0 ? -1 : 1) * (16 + (index % 3) * 5);
            const bubbleX = x + (spread * (0.6 + progress) + 4 * Math.sin(5 * progress + index)) * scale;
            const radius = (3 + (index % 3) * 1.4 + progress * 2) * scale;
            const fishY = dropY(birthTime / dropDuration, -fishMargin * scale, landingY);
            const originY = Math.max((8 + (index % 3) * 3) * scale, fishY);
            const bubbleY = originY - 60 * progress * scale;
            context.globalAlpha = 0.85 * (1 - progress);
            context.beginPath();
            context.arc(bubbleX, bubbleY, radius, 0, Math.PI * 2);
            context.stroke();
        }
        context.restore();
    }

    private animate = (time: number): void => {
        // バックグラウンドから戻ったときに魚が急に移動するのを防ぐ。
        const elapsed = Math.min((time - (this.lastTime ?? time)) / 1000, 0.05);
        this.lastTime = time;
        this.context.clearRect(0, 0, this.width, this.height);

        const scale = Math.min(this.width, this.height, 510) / 300;
        const margin = fishMargin * scale;
        const swimWidth = this.width - 2 * margin;
        const swimHeight = this.height - 2 * margin;
        for (const [fish, swimmer] of this.swimmers) {
            const entry = swimmer.entry;
            if (entry) entry.age += elapsed;
            const drop = Math.min((entry?.age ?? dropDuration) / dropDuration, 1);
            if (drop === 1) {
                swimmer.x += swimmer.vx * elapsed;
                swimmer.y += swimmer.vy * elapsed;
                if (swimmer.x <= 0 || swimmer.x >= 1) swimmer.vx *= -1;
                if (swimmer.y <= 0 || swimmer.y >= 1) swimmer.vy *= -1;
                swimmer.x = Math.max(0, Math.min(1, swimmer.x));
                swimmer.y = Math.max(0, Math.min(1, swimmer.y));
            }

            const swimY = margin + swimmer.y * swimHeight;

            drawFish(
                this.context,
                fish.currentRarity,
                margin + swimmer.x * swimWidth,
                dropY(drop, -margin, swimY),
                scale,
                Math.sign(swimmer.vx),
                0.55 * (1 - drop),
            );
            if (entry) {
                this.drawEntryBubbles(margin + entry.x * swimWidth, margin + entry.y * swimHeight, entry.age, scale);
                if (entry.age >= dropDuration + bubbleLifetime) swimmer.entry = undefined;
            }
        }
        this.frame = requestAnimationFrame(this.animate);
    };
}
