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
const lowVitalRatio = 0.25;
const weakSwimSpeed = 0.5;
const weakDescentSpeed = 0.35;

function isWeakened(fish: Fish): boolean {
    return fish.isSick || fish.hunger <= fish.maxHunger * lowVitalRatio || fish.hp <= fish.maxHp * lowVitalRatio;
}

function lowerThirdStart(height: number, margin: number): number {
    return height > 0 ? (height * (2 / 3) - margin) / (height - 2 * margin) : 2 / 3;
}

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

interface FishHitRegion {
    fish: Fish;
    x: number;
    y: number;
    scale: number;
    direction: number;
    tilt: number;
}

export class AquariumRenderer {
    private readonly context: CanvasRenderingContext2D;
    private readonly resizeObserver: ResizeObserver;
    private readonly hitRegions: FishHitRegion[] = [];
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
        const weakSwimMinY = lowerThirdStart(this.height, fishMargin * this.fishScale);
        for (const current of fish) {
            let swimmer = this.swimmers.get(current);
            if (!swimmer) {
                const x = 0.15 + Math.random() * 0.7;
                const initialY = animateEntry ? 0.28 + Math.random() * 0.25 : 0.15 + Math.random() * 0.7;
                const minY = isWeakened(current) ? weakSwimMinY : 0;
                const y = minY + initialY * (1 - minY);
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

    getFishAt(x: number, y: number): Fish | undefined {
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;

        // 重なっているときは、手前に描いた魚から判定する。
        for (let index = this.hitRegions.length - 1; index >= 0; index--) {
            const region = this.hitRegions[index];
            if (!this.swimmers.has(region.fish)) continue;

            const dx = (x - region.x) * region.direction;
            const dy = y - region.y;
            const cos = Math.cos(region.tilt);
            const sin = Math.sin(region.tilt);
            const localX = dx * cos + dy * sin;
            const localY = -dx * sin + dy * cos;
            const radiusX = Math.max(22, 38 * region.scale);
            const radiusY = Math.max(22, 20 * region.scale);
            if ((localX / radiusX) ** 2 + (localY / radiusY) ** 2 <= 1) return region.fish;
        }
    }

    stop(): void {
        cancelAnimationFrame(this.frame);
        this.resizeObserver.disconnect();
    }

    private resize(width: number, height: number): void {
        this.hitRegions.length = 0;
        this.width = width;
        this.height = height;
        const { canvas } = this.context;
        const pixelRatio = window.devicePixelRatio || 1;
        canvas.width = Math.round(width * pixelRatio);
        canvas.height = Math.round(height * pixelRatio);
        this.context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    }

    private get fishScale(): number {
        return Math.min(this.width, this.height, 510) / 300;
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
        this.hitRegions.length = 0;

        const scale = this.fishScale;
        const margin = fishMargin * scale;
        const swimWidth = this.width - 2 * margin;
        const swimHeight = this.height - 2 * margin;
        const weakSwimMinY = lowerThirdStart(this.height, margin);
        for (const [fish, swimmer] of this.swimmers) {
            const entry = swimmer.entry;
            if (entry) entry.age += elapsed;
            const drop = Math.min((entry?.age ?? dropDuration) / dropDuration, 1);
            if (drop === 1) {
                const weakened = isWeakened(fish);
                const swimTime = elapsed * (weakened ? weakSwimSpeed : 1);
                const minY = weakened ? weakSwimMinY : 0;
                swimmer.x += swimmer.vx * swimTime;
                if (swimmer.x <= 0 || swimmer.x >= 1) swimmer.vx *= -1;
                swimmer.x = Math.max(0, Math.min(1, swimmer.x));

                if (swimmer.y < minY) {
                    swimmer.y = Math.min(minY, swimmer.y + weakDescentSpeed * elapsed);
                    swimmer.vy = Math.abs(swimmer.vy);
                } else {
                    swimmer.y += swimmer.vy * swimTime;
                    if (swimmer.y <= minY || swimmer.y >= 1) swimmer.vy *= -1;
                    swimmer.y = Math.max(minY, Math.min(1, swimmer.y));
                }
            }

            const swimY = margin + swimmer.y * swimHeight;
            const x = margin + swimmer.x * swimWidth;
            const y = dropY(drop, -margin, swimY);
            const direction = Math.sign(swimmer.vx);
            const tilt = 0.55 * (1 - drop);
            drawFish(this.context, fish.currentRarity, x, y, scale, direction, tilt);
            if (scale > 0 && y + 22 * scale > 0) {
                this.hitRegions.push({ fish, x, y, scale, direction, tilt });
            }
            if (entry) {
                this.drawEntryBubbles(margin + entry.x * swimWidth, margin + entry.y * swimHeight, entry.age, scale);
                if (entry.age >= dropDuration + bubbleLifetime) swimmer.entry = undefined;
            }
        }
        this.frame = requestAnimationFrame(this.animate);
    };
}
