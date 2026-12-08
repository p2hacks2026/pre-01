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
const minExitDuration = 1.6;
const exitSpeed = 0.46;
const deathRiseDuration = 1.6;
const deathFadeDuration = 0.5;
const firstBubbleTime = 0.15;
const bubbleLifetime = 0.7;
const bubbleCount = 9;
const fishMargin = 40;
const lowVitalRatio = 0.25;
const weakSwimSpeed = 0.5;
const weakDescentSpeed = 0.35;
const attractionDuration = 3.2;
const noticeTurnDuration = 0.24;
const surpriseDuration = 0.5;
const noticeDuration = noticeTurnDuration + surpriseDuration;
const attractionResponse = 1.8;
const minFacingSpeed = 8;
const turnResponse = 10;
const swimLookAhead = 0.45;
const smallLoopDuration = 2.2;
const largeLoopDuration = 4.4;
const burstSpeed = 2.25;
const schoolSpacing = 76;
const nearTapRadius = 95;
const fastAttractionSpeed = 105;
const swimRippleInterval = 0.18;
const swimRippleDuration = 0.55;
const feedingX = 0.28;
const feedingY = 0.38;
const foodFallProgressBeforeTurn = 0.3;
const peckInterval = 0.23;
const pelletCount = 3;
const feedingDurationAfterDrop = (pelletCount - 1) * peckInterval + 0.32;

function needsCare(fish: Fish): boolean {
    return fish.isSick || fish.hunger <= fish.maxHunger * lowVitalRatio;
}

function isWeakened(fish: Fish): boolean {
    return needsCare(fish) || fish.hp <= fish.maxHp * lowVitalRatio;
}

function canFollowTap(fish: Fish): boolean {
    return fish.hp > 0 && !fish.isSick;
}

function lowerThirdStart(height: number, margin: number): number {
    return height > 0 ? (height * (2 / 3) - margin) / (height - 2 * margin) : 2 / 3;
}

function easePosition(progress: number, start: number, end: number): number {
    const ease = progress * progress * (3 - 2 * progress);
    return start + (end - start) * ease;
}

function headingDifference(heading: number, target: number): number {
    const difference = target - heading;
    return Math.atan2(Math.sin(difference), Math.cos(difference));
}

function easeHeading(progress: number, heading: number, target: number): number {
    return heading + easePosition(progress, 0, headingDifference(heading, target));
}

function turnToward(heading: number, target: number, elapsed: number): number {
    return heading + headingDifference(heading, target) * (1 - Math.exp(-turnResponse * elapsed));
}

function getSchoolGrid(min: number, max: number, anchor: number, spacing: number): number[] {
    const steps = Math.floor((max - min) / spacing);
    const start = Math.max(min, Math.min(max - steps * spacing, anchor - Math.round((anchor - min) / spacing) * spacing));
    return Array.from({ length: steps + 1 }, (_, index) => start + index * spacing);
}

function straightCourse(heading: number, burst = false): SwimCourse {
    return {
        heading,
        remaining: 2.3 + Math.random() * 2.6,
        turnRate: 0,
        burstRemaining: burst ? 0.45 + Math.random() * 0.35 : 0,
    };
}

function drawFish(
    context: CanvasRenderingContext2D,
    rarity: Rarity,
    x: number,
    y: number,
    scale: number,
    heading: number,
    bellyUp = false,
): void {
    context.save();
    context.translate(x, y);
    context.rotate(heading);
    context.scale(scale, scale);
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

    const upright = Math.max(-1, Math.min(1, 4 * Math.cos(heading))) * (bellyUp ? -1 : 1);
    if (bellyUp) {
        context.fillStyle = "#fff4d2bb";
        context.beginPath();
        context.ellipse(2, 6 * upright, 19, 6, 0, 0, Math.PI * 2);
        context.fill();
    }
    context.fillStyle = "#ffffff70";
    context.beginPath();
    context.ellipse(1, 3 * upright, 9, 3, -0.4 * upright, 0, Math.PI * 2);
    context.fill();

    const eyeY = -3 * upright;
    context.beginPath();
    if (bellyUp) {
        context.strokeStyle = "#123041";
        context.lineWidth = 1.7;
        context.moveTo(18, eyeY - 3);
        context.lineTo(24, eyeY + 3);
        context.moveTo(18, eyeY + 3);
        context.lineTo(24, eyeY - 3);
        context.stroke();
    } else {
        context.fillStyle = "#123041";
        context.arc(21, eyeY, 3.1, 0, Math.PI * 2);
        context.fill();
    }
    context.restore();
}

interface SwimCourse {
    heading: number;
    remaining: number;
    turnRate: number;
    burstRemaining: number;
}

interface Swimmer {
    x: number;
    y: number;
    swimHeading: number;
    cruiseSpeed: number;
    speed: number;
    course: SwimCourse;
    heading: number;
    rippleCooldown: number;
    entry?: { x: number; y: number; age: number };
    feeding?: Feeding;
}

interface Feeding {
    turnStart: number;
    dropDuration: number;
    age: number;
    origin?: FeedingOrigin;
}

interface FeedingOrigin {
    x: number;
    y: number;
    heading: number;
}

interface FeedingPose {
    x: number;
    y: number;
    heading: number;
}

interface FishHitRegion {
    fish: Fish;
    x: number;
    y: number;
    scale: number;
    heading: number;
}

interface Attraction {
    x: number;
    y: number;
    remaining: number;
    responders: ReadonlyMap<Fish, number>;
    targets: Map<Fish, { x: number; y: number }>;
}

interface Departure {
    x: number;
    y: number;
    targetX: number;
    heading: number;
    age: number;
    duration: number;
}

interface DeathFloat {
    x: number;
    y: number;
    heading: number;
    age: number;
}

interface SwimRipple {
    x: number;
    y: number;
    heading: number;
    age: number;
}

function getFallingPelletY(progress: number, foodY: number, scale: number, index: number): number {
    const startY = -(3 + 4 * index) * scale;
    return startY + (foodY - startY) * progress ** 1.3;
}

function getFeedingPose(feeding: Feeding, origin: FeedingOrigin, width: number, height: number, margin: number, scale: number): FeedingPose {
    const startX = margin + origin.x * width;
    const startY = margin + origin.y * height;
    const foodX = margin + feedingX * width;
    const foodY = margin + feedingY * height;
    const dx = foodX - startX;
    const dy = foodY - startY;
    const heading = Math.hypot(dx, dy) > scale ? Math.atan2(dy, dx) : origin.heading;
    const { turnStart, dropDuration, age } = feeding;
    const biteIndex = Math.max(0, Math.min(pelletCount - 1, Math.round((age - dropDuration) / peckInterval)));
    const biteTime = dropDuration + biteIndex * peckInterval;
    const peck = Math.max(0, 1 - Math.abs(age - biteTime) / 0.1);
    const reach = (42 - 8 * peck) * scale;
    const swimStart = turnStart + noticeDuration;
    const swimAge = Math.max(0, age - swimStart);
    const approach = Math.min(1, swimAge / (dropDuration - swimStart - 0.12));
    const turnEnd = turnStart + noticeTurnDuration;
    const firstPelletY = getFallingPelletY(turnEnd / dropDuration, foodY, scale, 0);
    const noticeHeading = Math.atan2(firstPelletY - startY, foodX - 3 * scale - startX);
    const facing = age < turnEnd
        ? easeHeading((age - turnStart) / noticeTurnDuration, origin.heading, noticeHeading)
        : easeHeading(Math.min(1, swimAge / 0.2), noticeHeading, heading);
    return {
        x: easePosition(approach, startX, foodX - Math.cos(heading) * reach),
        y: easePosition(approach, startY, foodY - Math.sin(heading) * reach),
        heading: facing,
    };
}

export class AquariumRenderer {
    private readonly context: CanvasRenderingContext2D;
    private readonly resizeObserver: ResizeObserver;
    private readonly hitRegions: FishHitRegion[] = [];
    private readonly departures = new Map<Fish, Departure>();
    private readonly deathFloats = new Map<Fish, DeathFloat>();
    private readonly swimRipples: SwimRipple[] = [];
    private swimmers = new Map<Fish, Swimmer>();
    private attraction: Attraction | undefined;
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
                const x = animateEntry ? 0.16 + Math.random() * 0.3 : 0.15 + Math.random() * 0.7;
                const initialY = animateEntry ? 0.28 + Math.random() * 0.25 : 0.15 + Math.random() * 0.7;
                const minY = isWeakened(current) ? weakSwimMinY : 0;
                const y = minY + initialY * (1 - minY);
                const direction = Math.random() < 0.5 ? -1 : 1;
                const swimHeading = Math.atan2((Math.random() - 0.5) * 0.9, direction);
                const cruiseSpeed = 48 + Math.random() * 34;
                swimmer = {
                    x,
                    y,
                    swimHeading,
                    cruiseSpeed,
                    speed: cruiseSpeed,
                    course: straightCourse(swimHeading),
                    heading: animateEntry ? (direction > 0 ? 0.55 : Math.PI - 0.55) : swimHeading,
                    rippleCooldown: 0,
                    entry: animateEntry ? { x, y, age: 0 } : undefined,
                };
            }
            swimmers.set(current, swimmer);
            this.departures.delete(current);
            this.deathFloats.delete(current);
        }
        this.swimmers = swimmers;
        if (swimmers.size === 0) this.attraction = undefined;
        if (this.attraction) this.arrangeAttractionTargets(this.attraction);
    }

    startExit(fish: Fish): void {
        const region = this.hitRegions.find((region) => region.fish === fish);
        if (!region) return;

        const margin = fishMargin * region.scale;
        const targetX = region.x < this.width / 2 ? this.width - margin : margin;
        const distance = Math.hypot(targetX - region.x, region.y + margin);
        this.departures.set(fish, {
            x: region.x / this.width,
            y: region.y / this.height,
            targetX: targetX / this.width,
            heading: region.heading,
            age: 0,
            duration: Math.max(minExitDuration, distance / (this.width * exitSpeed)),
        });
    }

    animateDeaths(): void {
        const scale = this.fishScale;
        if (scale <= 0) return;

        const margin = fishMargin * scale;
        for (const [fish, swimmer] of this.swimmers) {
            if (fish.hp > 0 || this.deathFloats.has(fish)) continue;

            const region = this.hitRegions.find((region) => region.fish === fish);
            const x = region?.x ?? margin + swimmer.x * (this.width - 2 * margin);
            const y = region?.y ?? margin + swimmer.y * (this.height - 2 * margin);
            const heading = Math.cos(region?.heading ?? swimmer.heading) < 0 ? Math.PI : 0;
            this.deathFloats.set(fish, { x: x / this.width, y: y / this.height, heading, age: 0 });
        }
    }

    attractFish(x: number, y: number): void {
        if (this.width <= 0 || this.height <= 0) return;

        const responders = new Map([...this.swimmers]
            .filter(([fish, swimmer]) => !swimmer.feeding && canFollowTap(fish))
            .map(([fish, swimmer]) => [fish, swimmer.heading] as const));
        if (responders.size === 0) {
            this.attraction = undefined;
            return;
        }

        this.attraction = {
            x: x / this.width,
            y: y / this.height,
            remaining: noticeDuration + attractionDuration,
            responders,
            targets: new Map(),
        };
        this.arrangeAttractionTargets(this.attraction);
    }

    feedFish(fish: Fish): void {
        const swimmer = this.swimmers.get(fish);
        const scale = this.fishScale;
        if (!swimmer || scale <= 0) return;

        const margin = fishMargin * scale;
        const dx = (feedingX - swimmer.x) * (this.width - 2 * margin);
        const dy = (feedingY - swimmer.y) * (this.height - 2 * margin);
        const distance = Math.hypot(dx, dy);
        const swimDuration = Math.max(1.05, Math.min(2.35, distance / (220 * scale)));
        const dropDuration = (noticeDuration + swimDuration) / (1 - foodFallProgressBeforeTurn);
        swimmer.feeding = {
            turnStart: dropDuration * foodFallProgressBeforeTurn,
            dropDuration,
            age: 0,
        };
    }

    getFishAt(x: number, y: number): Fish | undefined {
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;

        // 重なっているときは、手前に描いた魚から判定する。
        for (let index = this.hitRegions.length - 1; index >= 0; index--) {
            const region = this.hitRegions[index];
            if (region.fish.hp <= 0 || !this.swimmers.has(region.fish)) continue;

            const dx = x - region.x;
            const dy = y - region.y;
            const cos = Math.cos(region.heading);
            const sin = Math.sin(region.heading);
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
        if (this.attraction) this.arrangeAttractionTargets(this.attraction);
    }

    private get fishScale(): number {
        return Math.min(this.width, this.height, 510) / 300;
    }

    private arrangeAttractionTargets(attraction: Attraction): void {
        const { targets } = attraction;
        targets.clear();
        const scale = this.fishScale;
        if (scale <= 0) return;

        const margin = fishMargin * scale;
        const spacing = schoolSpacing * scale;
        const tapX = attraction.x * this.width;
        const tapY = attraction.y * this.height;
        const responders = [...this.swimmers].filter(([fish]) => attraction.responders.has(fish) && canFollowTap(fish));
        const nearby = responders.flatMap(([fish, swimmer]) => {
            if (swimmer.entry && swimmer.entry.age < dropDuration) return [];

            const x = margin + swimmer.x * (this.width - 2 * margin);
            const y = margin + swimmer.y * (this.height - 2 * margin);
            const distance = Math.hypot(x - tapX, y - tapY);
            return distance <= nearTapRadius * scale ? [{ fish, x, y, distance }] : [];
        });
        nearby.sort((a, b) => a.distance - b.distance);
        const occupied: { x: number; y: number }[] = [];
        for (const { fish, x, y } of nearby) {
            if (occupied.some((point) => Math.hypot(x - point.x, y - point.y) < spacing)) continue;

            const point = { x, y };
            targets.set(fish, point);
            occupied.push(point);
        }
        if (responders.length < 2 || targets.size === responders.length) return;

        const columns = getSchoolGrid(margin, this.width - margin, tapX, spacing);
        const rows = getSchoolGrid(margin, this.height - margin, tapY, spacing);
        const weakMinY = this.height * (2 / 3);
        // Keep a row within reach of fish that swim near the bottom.
        if (rows[rows.length - 1] < weakMinY) rows[rows.length - 1] = this.height - margin;

        const slots = rows.flatMap((y) => columns.map((x) => ({ x, y, distance: Math.hypot(x - tapX, y - tapY) })))
            .filter(({ x, y }) => occupied.every((point) => Math.hypot(x - point.x, y - point.y) >= spacing));
        slots.sort((a, b) => a.distance - b.distance);
        const fish = responders.map(([fish]) => fish).sort((a, b) => Number(isWeakened(b)) - Number(isWeakened(a)));
        for (const current of fish) {
            if (targets.has(current)) continue;

            const minY = isWeakened(current) ? weakMinY : margin;
            const index = slots.findIndex((slot) => slot.y >= minY);
            if (index < 0) continue;

            const [slot] = slots.splice(index, 1);
            targets.set(current, slot);
        }
    }

    private drawSwimRipples(elapsed: number, scale: number): void {
        if (this.swimRipples.length === 0) return;

        const { context } = this;
        context.save();
        context.strokeStyle = "#b6f1ff";
        context.lineWidth = Math.max(0.75, 1.4 * scale);
        for (let index = this.swimRipples.length - 1; index >= 0; index--) {
            const ripple = this.swimRipples[index];
            ripple.age += elapsed;
            const progress = ripple.age / swimRippleDuration;
            if (progress >= 1) {
                this.swimRipples.splice(index, 1);
                continue;
            }

            const radius = (9 + progress * 22) * scale;
            context.globalAlpha = 0.5 * (1 - progress);
            context.beginPath();
            context.ellipse(ripple.x * this.width, ripple.y * this.height, radius, radius * 0.7, ripple.heading, 0, 2 * Math.PI);
            context.stroke();
        }
        context.restore();
    }

    private drawSurprise({ x, y, heading, scale }: FishHitRegion, progress: number): void {
        const { context } = this;
        const size = Math.max(14, 25 * scale) * (0.8 + 0.2 * Math.min(1, progress * 6));
        const headX = x + Math.cos(heading) * 33 * scale;
        const headY = y + Math.sin(heading) * 20 * scale - (29 + 11 * progress) * scale;
        const particleX = Math.max(size / 2, Math.min(this.width - size / 2, headX));
        const particleY = Math.max(size / 2, Math.min(this.height - size / 2, headY));

        context.save();
        context.globalAlpha = Math.min(1, (1 - progress) * 5);
        context.font = `bold ${size}px system-ui`;
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.lineJoin = "round";
        context.lineWidth = Math.max(2, 2.5 * scale);
        context.strokeStyle = "#123041";
        context.fillStyle = "#fde68a";
        context.strokeText("!", particleX, particleY);
        context.fillText("!", particleX, particleY);
        context.restore();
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
            const fishY = easePosition(birthTime / dropDuration, -fishMargin * scale, landingY);
            const originY = Math.max((8 + (index % 3) * 3) * scale, fishY);
            const bubbleY = originY - 60 * progress * scale;
            context.globalAlpha = 0.85 * (1 - progress);
            context.beginPath();
            context.arc(bubbleX, bubbleY, radius, 0, Math.PI * 2);
            context.stroke();
        }
        context.restore();
    }

    private planLoop(swimmer: Swimmer, width: number, height: number, minY: number, scale: number): SwimCourse | undefined {
        const preferLarge = Math.random() < 0.5;
        const direction = Math.random() < 0.5 ? -1 : 1;
        for (const duration of preferLarge ? [largeLoopDuration, smallLoopDuration] : [smallLoopDuration]) {
            const radius = swimmer.cruiseSpeed * scale * duration / (2 * Math.PI);
            const clearance = radius + 18 * scale;
            for (const side of [direction, -direction]) {
                const x = swimmer.x * width - Math.sin(swimmer.swimHeading) * radius * side;
                const y = swimmer.y * height + Math.cos(swimmer.swimHeading) * radius * side;
                if (Math.min(x, width - x, y - minY * height, height - y) < clearance) continue;

                return {
                    heading: swimmer.swimHeading,
                    remaining: duration,
                    turnRate: side * 2 * Math.PI / duration,
                    burstRemaining: 0,
                };
            }
        }
    }

    private swimFreely(swimmer: Swimmer, elapsed: number, width: number, height: number, minY: number, scale: number): void {
        let { course } = swimmer;
        const lookAhead = swimmer.speed * scale * (course.turnRate === 0 ? swimLookAhead : 0.18);
        const aheadX = swimmer.x + Math.cos(course.heading) * lookAhead / width;
        const aheadY = swimmer.y + Math.sin(course.heading) * lookAhead / height;
        const nearSide = aheadX < 0 || aheadX > 1;
        const nearDepthLimit = aheadY < minY || aheadY > 1;
        if (nearSide || nearDepthLimit) {
            const dx = nearSide ? (aheadX < 0 ? 1 : -1) : Math.cos(course.heading);
            const dy = nearDepthLimit ? (aheadY < minY ? 0.65 : -0.65) : Math.sin(course.heading);
            course = straightCourse(Math.atan2(dy, dx));
        } else if (course.remaining <= 0 && course.turnRate !== 0) {
            course = straightCourse(swimmer.swimHeading);
        } else if (course.remaining <= 0) {
            const behavior = Math.random();
            const loop = behavior < 0.22 ? this.planLoop(swimmer, width, height, minY, scale) : undefined;
            const direction = Math.cos(swimmer.swimHeading) < 0 ? 1 : -1;
            course = loop ?? straightCourse(Math.atan2((Math.random() - 0.5) * 1.3, direction), behavior < 0.44);
        }

        course.remaining -= elapsed;
        course.heading += course.turnRate * elapsed;
        const boosting = course.burstRemaining > 0;
        if (boosting && course !== swimmer.course) swimmer.rippleCooldown = 0;
        const targetSpeed = swimmer.cruiseSpeed * (boosting ? burstSpeed : 1);
        course.burstRemaining = Math.max(0, course.burstRemaining - elapsed);
        swimmer.course = course;
        swimmer.speed += (targetSpeed - swimmer.speed) * (1 - Math.exp(-(boosting ? 10 : 6) * elapsed));
        swimmer.swimHeading = turnToward(swimmer.swimHeading, course.heading, elapsed);
        const travel = swimmer.speed * scale * elapsed;
        const x = swimmer.x + Math.cos(swimmer.swimHeading) * travel / width;
        const y = swimmer.y + Math.sin(swimmer.swimHeading) * travel / height;
        swimmer.x = Math.max(0, Math.min(1, x));
        swimmer.y = Math.max(minY, Math.min(1, y));
    }

    private drawPellets({ age, dropDuration }: Feeding, foodX: number, foodY: number, scale: number): void {
        const { context } = this;
        context.save();
        for (let index = 0; index < pelletCount; index++) {
            const biteTime = dropDuration + index * peckInterval;
            const x = foodX + (index - 1) * 3 * scale;
            const y = foodY + (index % 2) * 3 * scale;
            if (age < biteTime) {
                const progress = age / biteTime;
                const sway = (index - 1) * Math.sin(progress * Math.PI) * 6 * scale;
                const fallY = getFallingPelletY(progress, y, scale, index);
                context.fillStyle = "#f6c77c";
                context.strokeStyle = "#805023";
                context.lineWidth = scale;
                context.beginPath();
                context.ellipse(x + sway, fallY, 3 * scale, 2.25 * scale, progress * Math.PI, 0, Math.PI * 2);
                context.fill();
                context.stroke();
            } else if (age - biteTime < 0.18) {
                const burst = (age - biteTime) / 0.18;
                context.globalAlpha = 1 - burst;
                context.fillStyle = "#ffe3a0";
                for (const angle of [-2.5, -1.3, 0.2]) {
                    const travel = (2 + burst * 10) * scale;
                    context.beginPath();
                    context.arc(x + Math.cos(angle) * travel, y + Math.sin(angle) * travel, 1.4 * scale, 0, Math.PI * 2);
                    context.fill();
                }
                context.globalAlpha = 1;
            }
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
        this.drawSwimRipples(elapsed, scale);
        const margin = fishMargin * scale;
        const swimWidth = this.width - 2 * margin;
        const swimHeight = this.height - 2 * margin;
        const weakSwimMinY = lowerThirdStart(this.height, margin);
        const attraction = this.attraction;
        if (attraction) {
            attraction.remaining -= elapsed;
            if (attraction.remaining <= 0) this.attraction = undefined;
        }
        const tapNoticeRemaining = (attraction?.remaining ?? 0) - attractionDuration;
        const reacting = tapNoticeRemaining > 0;
        const tapTurnProgress = Math.min(1, (noticeDuration - tapNoticeRemaining) / noticeTurnDuration);
        for (const [fish, swimmer] of this.swimmers) {
            if (fish.hp <= 0) continue;

            const tapStartHeading = attraction?.responders.get(fish);
            const responding = !swimmer.feeding && tapStartHeading !== undefined && canFollowTap(fish) ? attraction : undefined;
            const previousX = swimmer.x;
            const previousY = swimmer.y;
            const entry = swimmer.entry;
            if (entry) entry.age += elapsed;
            const drop = Math.min((entry?.age ?? dropDuration) / dropDuration, 1);
            const feeding = drop === 1 && scale > 0 ? swimmer.feeding : undefined;
            let feedingPose: FeedingPose | undefined;
            if (feeding) {
                feeding.age += elapsed;
                if (feeding.age >= feeding.dropDuration + feedingDurationAfterDrop) {
                    swimmer.feeding = undefined;
                    swimmer.swimHeading = swimmer.heading;
                    swimmer.course = straightCourse(swimmer.heading);
                } else if (feeding.age >= feeding.turnStart) {
                    feeding.origin ??= { x: swimmer.x, y: swimmer.y, heading: swimmer.heading };
                    feedingPose = getFeedingPose(feeding, feeding.origin, swimWidth, swimHeight, margin, scale);
                    swimmer.x = (feedingPose.x - margin) / swimWidth;
                    swimmer.y = (feedingPose.y - margin) / swimHeight;
                }
            }
            if (!feedingPose && drop === 1 && !(responding && reacting)) {
                const hpSpeed = (fish.hp / fish.maxHp) ** 1.7;
                const swimTime = elapsed * hpSpeed * (needsCare(fish) ? weakSwimSpeed : 1);
                const minY = isWeakened(fish) ? weakSwimMinY : 0;
                if (responding) {
                    const slot = responding.targets.get(fish);
                    const targetX = ((slot?.x ?? responding.x * this.width) - margin) / swimWidth;
                    const targetY = ((slot?.y ?? responding.y * this.height) - margin) / swimHeight;
                    const dx = Math.max(0, Math.min(1, targetX)) - swimmer.x;
                    const dy = Math.max(minY, Math.min(1, targetY)) - swimmer.y;
                    const approach = 1 - Math.exp(-attractionResponse * swimTime);
                    swimmer.x += dx * approach;
                    if (swimmer.y >= minY) {
                        swimmer.y += dy * approach;
                    }
                } else if (swimmer.y >= minY) {
                    this.swimFreely(swimmer, swimTime, swimWidth, swimHeight, minY, scale);
                }

                if (swimmer.y < minY) {
                    swimmer.y = Math.min(minY, swimmer.y + weakDescentSpeed * swimTime);
                }
            }

            const swimY = margin + swimmer.y * swimHeight;
            const x = margin + swimmer.x * swimWidth;
            const y = easePosition(drop, -margin, swimY);
            const dx = (swimmer.x - previousX) * swimWidth;
            const dy = (swimmer.y - previousY) * swimHeight;
            const distance = Math.hypot(dx, dy);
            const facingThreshold = responding ? minFacingSpeed * elapsed : 0;
            let targetHeading = swimmer.heading;
            if (feedingPose) {
                targetHeading = feedingPose.heading;
            } else if (drop < 1) {
                const entryTilt = 0.55 * (1 - drop);
                targetHeading = Math.cos(swimmer.swimHeading) > 0 ? entryTilt : Math.PI - entryTilt;
            } else if (distance > facingThreshold) {
                targetHeading = Math.atan2(dy, dx);
            } else if (responding) {
                const lookX = responding.x * this.width - x;
                const lookY = responding.y * this.height - y;
                if (Math.hypot(lookX, lookY) > 1) {
                    const tapHeading = Math.atan2(lookY, lookX);
                    targetHeading = reacting ? easeHeading(tapTurnProgress, tapStartHeading ?? swimmer.heading, tapHeading) : tapHeading;
                }
            }
            const heading = feedingPose || (responding && reacting && drop === 1)
                ? targetHeading
                : turnToward(swimmer.heading, targetHeading, elapsed);
            swimmer.heading = heading;
            if (responding && !reacting && drop === 1) swimmer.swimHeading = heading;
            swimmer.rippleCooldown = Math.max(0, swimmer.rippleCooldown - elapsed);
            const burstRipple = !feedingPose && !responding && distance > 0 && swimmer.course.burstRemaining > 0;
            const attractionRipple = responding !== undefined && distance > fastAttractionSpeed * scale * elapsed;
            if (swimmer.rippleCooldown === 0 && (burstRipple || attractionRipple)) {
                const offset = 28 * scale;
                this.swimRipples.push({
                    x: (x - offset * Math.cos(targetHeading)) / this.width,
                    y: (y - offset * Math.sin(targetHeading)) / this.height,
                    heading: targetHeading,
                    age: 0,
                });
                swimmer.rippleCooldown = swimRippleInterval;
            }
            drawFish(this.context, fish.currentRarity, x, y, scale, heading);
            if (feeding && swimmer.feeding === feeding) {
                this.drawPellets(feeding, margin + feedingX * swimWidth, margin + feedingY * swimHeight, scale);
            }
            if (scale > 0 && y + 22 * scale > 0) {
                this.hitRegions.push({ fish, x, y, scale, heading });
            }
            if (entry) {
                this.drawEntryBubbles(margin + entry.x * swimWidth, margin + entry.y * swimHeight, entry.age, scale);
                if (entry.age >= dropDuration + bubbleLifetime) swimmer.entry = undefined;
            }
        }
        for (const [fish, departure] of this.departures) {
            departure.age += elapsed;
            if (departure.age >= departure.duration) {
                this.departures.delete(fish);
                continue;
            }

            const progress = departure.age / departure.duration;
            const startX = departure.x * this.width;
            const startY = departure.y * this.height;
            const endX = departure.targetX * this.width;
            const exitHeading = Math.atan2(-margin - startY, endX - startX);
            departure.heading = turnToward(departure.heading, exitHeading, elapsed);
            const x = easePosition(progress, startX, endX);
            const y = easePosition(progress, startY, -margin);
            drawFish(this.context, fish.currentRarity, x, y, scale, departure.heading);
        }
        for (const [fish, float] of this.deathFloats) {
            float.age += elapsed;
            if (float.age >= deathRiseDuration + deathFadeDuration) {
                this.deathFloats.delete(fish);
                continue;
            }

            const startY = float.y * this.height;
            const surfaceY = Math.min(startY, 12 * scale);
            const progress = Math.min(1, float.age / deathRiseDuration);
            const y = easePosition(progress, startY, surfaceY);
            this.context.save();
            this.context.globalAlpha = 1 - Math.max(0, float.age - deathRiseDuration) / deathFadeDuration;
            drawFish(this.context, fish.currentRarity, float.x * this.width, y, scale, float.heading, true);
            this.context.restore();
        }
        const tapReactionProgress = reacting && tapNoticeRemaining <= surpriseDuration
            ? 1 - tapNoticeRemaining / surpriseDuration
            : undefined;
        for (const region of this.hitRegions) {
            const feeding = this.swimmers.get(region.fish)?.feeding;
            const foodReactionAge = feeding ? feeding.age - feeding.turnStart - noticeTurnDuration : -1;
            if (foodReactionAge >= 0 && foodReactionAge < surpriseDuration) {
                this.drawSurprise(region, foodReactionAge / surpriseDuration);
            } else if (!feeding && tapReactionProgress !== undefined && attraction?.responders.has(region.fish) && canFollowTap(region.fish)) {
                this.drawSurprise(region, tapReactionProgress);
            }
        }
        this.frame = requestAnimationFrame(this.animate);
    };
}
