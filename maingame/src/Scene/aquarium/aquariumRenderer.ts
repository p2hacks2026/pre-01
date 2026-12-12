import { AQUARIUM_FLOOR_DEPTH } from "../../Aquarium/overall_aquarium_graphics/aquariumFloor.ts";
import { AQUARIUM_PARTICLE_COLORS } from "../../Aquarium/overall_aquarium_graphics/aquariumParticleColors.ts";
import type { Fish, FishMovementType } from "../../fishData/class/fish.ts";
import type { HabitatType } from "../../fishData/type/habitType.ts";
import type { Rarity } from "../../fishData/type/rarity.ts";
import { bottomSwimY, clamp, easeHeading, easePosition, feedingProfiles, getBiteTransform, headingDifference, swimByType } from "./aquariumMotion.ts";
import type { Drift } from "./aquariumMotion.ts";
import { getEntryPose, getExitPose, transferDepth, transferProfiles } from "./aquariumTransfers.ts";
import type { TransferExitType, TransferPose } from "./aquariumTransfers.ts";
import { fishSilhouettes } from "./fishSilhouettes.ts";
import { FishSprites, getSpriteMouthOffset, spriteRadius } from "./fishSprites.ts";
import type { SpriteMouth } from "./fishSprites.ts";

const fishColors: Record<Rarity, string> = {
    C: "#7ee5f5",
    R: "#87efae",
    SR: "#ffd285",
    "?R": "#ceb1ff",
    "!R": "#ff9ab2",
};

const minExitDuration = 1.6;
const exitSpeed = 0.46;
const deathRiseDuration = 1.6;
const deathFadeDuration = 0.5;
const isopodExitSpeed = 75;
const isopodFrontWidth = 0.30;
const entryBubbleCount = 24;
const entryBubbleLifetime = 0.9;
const minIsopodExitDuration = 0.9;
const maxIsopodExitDuration = 4.2;
const fishMargin = 40;
const stationarySpacing = 8;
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
const stationaryFoodFallDuration = 4;
const foodFallProgressBeforeTurn = 0.3;
const pelletCount = 3;
const pelletSpacing = 3;
const pelletCrumbDuration = 0.18;
const peckIntervals: Record<FishMovementType, number> = { Fish: 0.23, Jellyfish: 0.58, Squid: 0.26, GiantIsopod: 0.24, Stationary: 0.23 };
const biteHalfDurations: Record<FishMovementType, number> = { Fish: 0.09, Jellyfish: 0.24, Squid: 0.10, GiantIsopod: 0.08, Stationary: 0.09 };

function getFoodDepth(type: FishMovementType): number {
    return type === "GiantIsopod" ? bottomSwimY : feedingY;
}

function needsCare(fish: Fish): boolean {
    return fish.isSick || fish.hunger <= fish.maxHunger * lowVitalRatio;
}

function isWeakened(fish: Fish): boolean {
    return needsCare(fish) || fish.hp <= fish.maxHp * lowVitalRatio;
}

function canFollowTap(fish: Fish): boolean {
    return fish.movementType !== "Stationary" && fish.hp > 0 && !fish.isSick;
}

function lowerThirdStart(height: number, margin: number): number {
    return height > 0 ? (height * (2 / 3) - margin) / (height - 2 * margin) : 2 / 3;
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
    type: FishMovementType,
    x: number,
    y: number,
    scale: number,
    heading: number,
    bellyUp = false,
    stretchX = 1,
    stretchY = 1,
): void {
    context.save();
    context.translate(x, y);
    context.rotate(heading);
    context.scale(scale * stretchX, scale * stretchY);
    if (type !== "Fish" && type !== "Stationary") {
        const facingLeft = type !== "Jellyfish" && Math.cos(heading) < 0;
        if (facingLeft !== bellyUp) context.scale(1, -1);
        fishSilhouettes[type](context, fishColors[rarity]);
        context.restore();
        return;
    }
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
    animationAge: number;
    drift: Drift;
    entry?: Entry;
    feeding?: Feeding;
}

interface Entry {
    x: number;
    y: number;
    age: number;
    direction: number;
    heading: number;
    // Starting pose in canvas fractions when a removal was interrupted.
    from?: TransferPose;
}

interface Feeding {
    turnStart: number;
    dropDuration: number;
    age: number;
    phase: "ApproachingFood" | "Eating" | "Returning"; // No feeding object while idle.
    peckInterval: number;
    biteHalfDuration: number;
    eatingDuration: number;
    mouth?: SpriteMouth;
    origin?: FeedingOrigin;
}

interface FeedingOrigin {
    x: number;
    y: number;
    heading: number;
    isopodYaw: number;
}

interface FeedingPose {
    x: number;
    y: number;
    heading: number;
    stretchX: number;
    stretchY: number;
    isopodYaw?: number;
}

interface FishHitRegion {
    fish: Fish;
    x: number;
    y: number;
    scale: number;
    heading: number;
}

interface StationaryPlacement {
    x: number;
    scale: number;
    radius: number;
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
    opacity: number;
    animationAge: number;
    isopodYaw?: number;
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
    sizeMultiplier: number;
    age: number;
}

function getFallingPelletY(progress: number, foodY: number, scale: number, index: number): number {
    const startY = -(3 + 4 * index) * scale;
    return startY + (foodY - startY) * progress ** 1.3;
}

function getPelletLanding(foodX: number, foodY: number, scale: number, index: number): { x: number; y: number } {
    return { x: foodX + (index - 1) * pelletSpacing * scale, y: foodY + (index % 2) * pelletSpacing * scale };
}

function getBiteTime({ dropDuration, peckInterval, biteHalfDuration }: Feeding, index: number): number {
    return dropDuration + index * peckInterval + biteHalfDuration;
}

function getFeedingPose(fish: Fish, type: keyof typeof feedingProfiles, usesSprite: boolean, feeding: Feeding, origin: FeedingOrigin,
    width: number, height: number, margin: number, scale: number): FeedingPose {
    const startX = margin + origin.x * width;
    const startY = margin + origin.y * height;
    const foodX = margin + feedingX * width;
    const foodY = margin + getFoodDepth(type) * height;
    const dx = foodX - startX;
    const dy = foodY - startY;
    const jellyfish = type === "Jellyfish";
    const bottomDweller = type === "GiantIsopod";
    const bodyScale = scale * fish.spriteScale;
    const profile = feedingProfiles[type];
    const mouthReach = (usesSprite ? profile.mouthReach : profile.silhouetteReach) * bodyScale;
    const lunge = profile.biteOffset * bodyScale;
    // Jellyfish hover directly above the food so pellets rise through their tentacles.
    let heading = jellyfish ? Math.PI / 2 : bottomDweller ? (dx < 0 ? Math.PI : 0)
        : Math.hypot(dx, dy) > scale ? Math.atan2(dy, dx) : origin.heading;
    let mouth = feeding.mouth && getSpriteMouthOffset(feeding.mouth, heading, bodyScale);
    const standX = foodX - (mouth?.x ?? Math.cos(heading) * mouthReach) - Math.cos(heading) * lunge;
    const standY = foodY - (mouth?.y ?? Math.sin(heading) * mouthReach) - Math.sin(heading) * lunge;
    const pelletSpread = pelletSpacing * scale;
    if (!jellyfish && (standX < margin + pelletSpread || standX > width + margin - pelletSpread
        || standY < margin || standY > height + margin - pelletSpread)) {
        // Approach the food from the roomier right side when the initial approach would clip.
        heading = Math.PI;
        mouth = feeding.mouth && getSpriteMouthOffset(feeding.mouth, heading, bodyScale);
    }
    const { turnStart, dropDuration, age, peckInterval, biteHalfDuration } = feeding;
    const firstBite = getBiteTime(feeding, 0);
    const biteIndex = clamp(Math.round((age - firstBite) / peckInterval), 0, pelletCount - 1);
    const biteAge = age - getBiteTime(feeding, biteIndex);
    const pulse = clamp(1 - Math.abs(biteAge) / biteHalfDuration);
    const bite = Math.sin(pulse * Math.PI / 2) ** 2;
    const { offset, scaleX: stretchX, scaleY: stretchY } = getBiteTransform(type, bite);
    const pellet = getPelletLanding(foodX, foodY, scale, biteIndex);
    const targetX = foodX + (jellyfish ? 0 : (pellet.x - foodX) * bite);
    const targetY = foodY + (jellyfish ? 0 : (pellet.y - foodY) * bite);
    const remainingLunge = lunge - offset * bodyScale;
    const centerX = targetX - (mouth?.x ?? Math.cos(heading) * mouthReach) - Math.cos(heading) * remainingLunge;
    const centerY = bottomDweller ? foodY
        : targetY - (mouth?.y ?? Math.sin(heading) * mouthReach) - Math.sin(heading) * remainingLunge;
    const swimStart = turnStart + noticeDuration;
    const swimAge = Math.max(0, age - swimStart);
    const progress = clamp(swimAge / (dropDuration - swimStart));
    const turnEnd = turnStart + noticeTurnDuration;
    const firstPellet = getPelletLanding(foodX, foodY, scale, 0);
    const firstPelletY = getFallingPelletY(turnEnd / dropDuration, firstPellet.y, scale, 0);
    const noticeHeading = Math.atan2(firstPelletY - startY, firstPellet.x - startX);
    let facing = age < turnEnd
        ? easeHeading((age - turnStart) / noticeTurnDuration, origin.heading, noticeHeading)
        : easeHeading(Math.min(1, swimAge / 0.2), noticeHeading, heading);
    if (jellyfish) facing = easeHeading(clamp((age - turnStart) / noticeDuration), origin.heading, 0);
    if (type === "Squid") {
        facing = easeHeading(clamp((age - turnStart) / noticeDuration), origin.heading, heading);
    }
    if (bottomDweller) facing = heading;
    const isopodYaw = bottomDweller
        ? easePosition(clamp((age - turnStart) / noticeDuration), origin.isopodYaw, heading)
        : undefined;
    // Use the same margin as normal swimming and expand it with the current eating pose.
    const clearance = margin * Math.max(1, stretchX, stretchY);
    return {
        x: clamp(easePosition(progress, startX, centerX),
            clearance, width + 2 * margin - clearance),
        y: clamp(easePosition(progress, startY, centerY),
            clearance, height + 2 * margin - clearance),
        heading: facing,
        stretchX,
        stretchY,
        isopodYaw,
    };
}

export class AquariumRenderer {
    private readonly context: CanvasRenderingContext2D;
    private readonly sprites = new FishSprites();
    private readonly resizeObserver: ResizeObserver;
    private readonly hitRegions: FishHitRegion[] = [];
    private readonly departures = new Map<Fish, Departure>();
    private readonly deathFloats = new Map<Fish, DeathFloat>();
    private readonly swimRipples: SwimRipple[] = [];
    private readonly stationaryPlacements = new Map<Fish, StationaryPlacement>();
    private particleColors = AQUARIUM_PARTICLE_COLORS.sea;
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

    setHabitat(habitat: HabitatType): void {
        this.particleColors = AQUARIUM_PARTICLE_COLORS[habitat];
    }

    setFish(fish: readonly Fish[], animateEntry = false): void {
        const swimmers = new Map<Fish, Swimmer>();
        const margin = fishMargin * this.fishScale;
        const weakSwimMinY = lowerThirdStart(this.height, margin);
        for (const current of fish) {
            let swimmer = this.swimmers.get(current);
            if (!swimmer) {
                const departure = this.departures.get(current);
                const stationary = current.movementType === "Stationary";
                const x = stationary ? 0.5
                    : animateEntry ? 0.16 + Math.random() * 0.3 : 0.15 + Math.random() * 0.7;
                const initialY = animateEntry ? 0.28 + Math.random() * 0.25 : 0.15 + Math.random() * 0.7;
                const minY = isWeakened(current) ? weakSwimMinY : 0;
                const y = stationary || current.movementType === "GiantIsopod" ? bottomSwimY : minY + initialY * (1 - minY);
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
                    heading: stationary || current.movementType === "Jellyfish" ? 0
                        : swimHeading + (current.movementType === "Squid" ? Math.PI : 0),
                    rippleCooldown: 0,
                    animationAge: 0,
                    drift: { age: x * 5, direction, vx: 0, vy: 0, heading: swimHeading, isopodYaw: direction < 0 ? Math.PI : 0 },
                    entry: animateEntry ? { x, y, age: 0, direction, heading: swimHeading } : undefined,
                };
                if (swimmer.entry && departure && current.movementType !== "Fish" && margin > 0) {
                    const pose = this.getNonFishExitPose(current, current.movementType, departure, margin);
                    swimmer.entry.from = { ...pose, x: pose.x / this.width, y: pose.y / this.height };
                    swimmer.animationAge = departure.animationAge + departure.age;
                }
            }
            swimmers.set(current, swimmer);
            this.departures.delete(current);
            this.deathFloats.delete(current);
        }
        this.swimmers = swimmers;
        this.updateStationaryLayout();
        if (swimmers.size === 0) this.attraction = undefined;
        if (this.attraction) this.arrangeAttractionTargets(this.attraction);
    }

    clearFish(): void {
        this.swimmers.clear();
        this.departures.clear();
        this.deathFloats.clear();
        this.stationaryPlacements.clear();
        this.swimRipples.length = 0;
        this.hitRegions.length = 0;
        this.attraction = undefined;
    }

    startExit(fish: Fish): void {
        const type = fish.movementType;
        const region = this.hitRegions.find((region) => region.fish === fish);
        if (type !== "Fish") {
            const swimmer = this.swimmers.get(fish);
            const scale = this.fishScale;
            if (!swimmer || scale <= 0) return;
            const margin = fishMargin * scale;
            const spanX = this.width - 2 * margin;
            const entry = swimmer.entry;
            const restingY = type === "GiantIsopod" ? this.getGroundedY(fish, scale, swimmer.animationAge)
                : margin + swimmer.y * (this.height - 2 * margin);
            const pose = entry && entry.age < transferProfiles[type].entryDuration
                ? this.getSwimmerEntryPose(fish, entry, margin, swimmer.animationAge) : {
                x: region?.x ?? margin + swimmer.x * spanX,
                y: region?.y ?? restingY,
                heading: region?.heading ?? swimmer.heading,
                opacity: 1,
                isopodYaw: swimmer.drift.isopodYaw,
            };
            const leftHalf = pose.x < this.width / 2;
            const targetX = type === "GiantIsopod" ? (leftHalf ? 0 : this.width)
                : clamp(pose.x + (leftHalf ? 1 : -1) * transferProfiles[type].exitDistance * spanX, margin, this.width - margin);
            const duration = type === "GiantIsopod"
                ? clamp(Math.hypot(clamp(targetX, margin, this.width - margin) - pose.x, Math.max(0, restingY - pose.y))
                    / (isopodExitSpeed * scale), minIsopodExitDuration, maxIsopodExitDuration)
                : transferProfiles[type].exitDuration;
            this.departures.set(fish, {
                x: pose.x / this.width, y: pose.y / this.height, targetX: targetX / this.width,
                heading: pose.heading, opacity: pose.opacity, age: 0, duration, animationAge: swimmer.animationAge,
                isopodYaw: pose.isopodYaw,
            });
            return;
        }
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
            opacity: 1,
            animationAge: 0,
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
            .filter(([fish, swimmer]) => !swimmer.feeding && (!swimmer.entry || swimmer.entry.age >= transferProfiles[fish.movementType].entryDuration)
                && canFollowTap(fish))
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
        if (!swimmer || swimmer.feeding || fish.hp <= 0 || scale <= 0) return;

        const margin = fishMargin * scale;
        const type = fish.movementType;
        let dropDuration = stationaryFoodFallDuration;
        if (type !== "Stationary") {
            const profile = feedingProfiles[type];
            const dx = (feedingX - swimmer.x) * (this.width - 2 * margin);
            const dy = (getFoodDepth(type) - swimmer.y) * (this.height - 2 * margin);
            const distance = Math.hypot(dx, dy);
            const travelTime = distance / (profile.approachSpeed * scale);
            const swimDuration = Math.max(profile.minApproach, type === "Fish" ? Math.min(2.35, travelTime) : travelTime);
            dropDuration = (noticeDuration + swimDuration) / (1 - foodFallProgressBeforeTurn);
        }
        const peckInterval = peckIntervals[type];
        const biteHalfDuration = biteHalfDurations[type];
        const feeding: Feeding = {
            turnStart: dropDuration * foodFallProgressBeforeTurn,
            dropDuration,
            age: 0,
            phase: "ApproachingFood",
            peckInterval,
            biteHalfDuration,
            eatingDuration: (pelletCount - 1) * peckInterval + 2 * biteHalfDuration,
        };
        swimmer.feeding = feeding;
        if (type === "Fish" || type === "GiantIsopod") {
            const entryTime = swimmer.entry ? Math.max(0, transferProfiles[type].entryDuration - swimmer.entry.age) : 0;
            void this.sprites.readMouth(fish, swimmer.animationAge + entryTime + dropDuration).then((mouth) => {
                if (swimmer.feeding === feeding && !feeding.origin) feeding.mouth = mouth;
            });
        }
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
            const placement = this.stationaryPlacements.get(region.fish);
            const radiusX = placement?.radius ?? Math.max(22, 38 * region.scale);
            const radiusY = placement?.radius ?? Math.max(22, 20 * region.scale);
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
        this.updateStationaryLayout(true);
        if (this.attraction) this.arrangeAttractionTargets(this.attraction);
    }

    private get fishScale(): number {
        return Math.min(this.width, this.height, 510) / 300;
    }

    private getGroundedY(fish: Fish, scale: number, age: number): number {
        const bottom = this.sprites.getBottomOffset(fish, age) ?? 18;
        return this.height * AQUARIUM_FLOOR_DEPTH - bottom * scale * fish.spriteScale;
    }

    private updateStationaryLayout(resized = false): void {
        // Keep fading fish in the row until they disappear, and leave the surviving fish in place when a slot opens.
        const fish = new Set([...this.swimmers.keys(), ...this.departures.keys(), ...this.deathFloats.keys()]
            .filter((fish) => fish.movementType === "Stationary"));
        for (const current of this.stationaryPlacements.keys()) {
            if (!fish.has(current)) this.stationaryPlacements.delete(current);
        }
        if (!fish.size || this.fishScale <= 0 || (!resized && fish.size === this.stationaryPlacements.size)) return;

        const scale = this.fishScale;
        const gap = stationarySpacing * scale;
        const row = [...fish].map((current) => ({
            fish: current,
            radius: Math.max(22, spriteRadius * current.spriteScale * scale),
        }));
        const rowWidth = row.reduce((total, { radius }) => total + 2 * radius, gap * (row.length - 1));
        const fit = Math.min(1, (this.width - 2 * gap) / rowWidth,
            this.height / (2 * Math.max(...row.map(({ radius }) => radius))));
        let left = (this.width - rowWidth * fit) / 2;
        for (const { fish, radius } of row) {
            const fittedRadius = radius * fit;
            this.stationaryPlacements.set(fish, {
                x: left + fittedRadius,
                scale: scale * fit,
                radius: fittedRadius,
            });
            left += 2 * fittedRadius + gap * fit;
        }
        this.hitRegions.length = 0;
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
            if (swimmer.entry && swimmer.entry.age < transferProfiles[fish.movementType].entryDuration) return [];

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
        context.strokeStyle = this.particleColors.swimRipple;
        for (let index = this.swimRipples.length - 1; index >= 0; index--) {
            const ripple = this.swimRipples[index];
            ripple.age += elapsed;
            const progress = ripple.age / swimRippleDuration;
            if (progress >= 1) {
                this.swimRipples.splice(index, 1);
                continue;
            }

            const rippleScale = scale * ripple.sizeMultiplier;
            const radius = (9 + progress * 22) * rippleScale;
            context.lineWidth = Math.max(0.75, 1.4 * rippleScale);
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

    private drawSwimmer(fish: Fish, x: number, y: number, scale: number, heading: number, age: number,
        pose?: FeedingPose, bellyUp = false, isopodYaw?: number): void {
        let { stretchX = 1 } = pose ?? {};
        const { stretchY = 1 } = pose ?? {};
        if (fish.movementType === "GiantIsopod" && isopodYaw !== undefined) {
            const facing = Math.cos(isopodYaw);
            const pitch = Math.atan2(Math.sin(heading), Math.abs(Math.cos(heading)));
            // Foreshorten the side view as it turns through the front-facing pose.
            stretchX *= Math.hypot(facing, isopodFrontWidth * Math.sin(isopodYaw));
            heading = facing < 0 ? Math.PI - pitch : pitch;
        }
        const sprite = this.sprites.getSprite(fish);
        const spriteScale = scale * fish.spriteScale;
        if (sprite && this.sprites.draw(this.context, sprite, x, y, spriteScale * stretchX, spriteScale * stretchY, heading, age, bellyUp)) return;
        drawFish(this.context, fish.currentRarity, fish.movementType, x, y, spriteScale, heading, bellyUp, stretchX, stretchY);
    }

    private getSwimmerEntryPose(fish: Fish, entry: Entry, margin: number, age: number,
        progress = clamp(entry.age / transferProfiles[fish.movementType].entryDuration)): TransferPose {
        const type = fish.movementType;
        const spanX = this.width - 2 * margin;
        const spanY = this.height - 2 * margin;
        const { direction, heading } = entry;
        const { entryDistance } = transferProfiles[type];
        const end: TransferPose = {
            x: margin + entry.x * spanX,
            y: type === "GiantIsopod" ? this.getGroundedY(fish, this.fishScale, age) : margin + entry.y * spanY,
            heading: type === "Fish" ? heading
                : type === "Jellyfish" || type === "Stationary" ? 0
                : type === "Squid" ? heading + Math.PI : direction < 0 ? Math.PI : 0,
            opacity: 1,
        };
        const source = entry.from;
        const start = source ? {
            ...source,
            x: clamp(source.x * this.width, margin, this.width - margin),
            y: clamp(source.y * this.height, margin, type === "GiantIsopod" ? this.height : this.height - margin),
        } : {
            x: clamp(end.x - direction * entryDistance * spanX, margin, this.width - margin),
            y: type === "Fish" ? -margin : Math.min(end.y, margin + transferDepth * spanY),
            heading: type === "Fish" ? (direction < 0 ? Math.PI - 0.5 : 0.5) : end.heading,
            opacity: 0,
        };
        return getEntryPose(type, start, end, progress);
    }

    private getNonFishExitPose(fish: Fish, type: TransferExitType, departure: Departure, margin: number): TransferPose {
        const start = {
            x: clamp(departure.x * this.width, margin, this.width - margin),
            y: clamp(departure.y * this.height, margin, type === "GiantIsopod" ? this.height : this.height - margin),
            heading: departure.heading,
            opacity: departure.opacity,
            isopodYaw: departure.isopodYaw,
        };
        const spanY = this.height - 2 * margin;
        const x = clamp(departure.targetX * this.width, margin, this.width - margin);
        const end = {
            x,
            y: type === "GiantIsopod" ? this.getGroundedY(fish, this.fishScale, departure.animationAge + departure.age)
                : Math.min(start.y, margin + transferDepth * spanY),
            heading: type === "GiantIsopod" && departure.targetX === 0 ? Math.PI : 0,
            opacity: 0,
        };
        return getExitPose(type, start, end, clamp(departure.age / departure.duration));
    }

    private drawTransfer(fish: Fish, pose: TransferPose, scale: number, age: number): void {
        this.context.save();
        this.context.globalAlpha = pose.opacity;
        this.drawSwimmer(fish, pose.x, pose.y, scale, pose.heading, age, undefined, false, pose.isopodYaw);
        this.context.restore();
    }

    private drawEntryBubbles(fish: Fish, entry: Entry, scale: number, age: number): void {
        const { context } = this;
        const type = fish.movementType;
        const margin = fishMargin * scale;
        const { entryDuration } = transferProfiles[type];
        const firstBubble = type === "Fish" ? 0.30 : 0.12;
        context.save();
        context.strokeStyle = this.particleColors.entryBubble;
        context.lineWidth = Math.max(1, 1.2 * scale);
        for (let index = 0; index < entryBubbleCount; index++) {
            const fraction = index / (entryBubbleCount - 1);
            const birth = firstBubble + (0.92 - firstBubble) * fraction;
            const progress = (entry.age - birth * entryDuration) / entryBubbleLifetime;
            if (progress < 0 || progress >= 1) continue;
            const origin = this.getSwimmerEntryPose(fish, entry, margin, age, birth);
            const spread = (index % 2 === 0 ? -1 : 1) * (16 + (index % 3) * 5);
            const bubbleX = origin.x + (spread * (0.6 + progress) + 4 * Math.sin(5 * progress + index)) * scale;
            const bubbleY = Math.max(8 * scale, origin.y) - (48 + (index % 5) * 6) * progress * scale;
            const radius = (2 + (index % 5) * 0.9 + progress * 2) * scale;
            context.globalAlpha = 0.85 * (1 - progress);
            context.beginPath();
            context.arc(bubbleX, bubbleY, radius, 0, Math.PI * 2);
            context.stroke();
        }
        context.restore();
    }

    private drawPellets(
        feeding: Feeding,
        foodX: number, foodY: number, scale: number, particleScale: number,
        absorbInto?: { x: number; y: number },
    ): void {
        const { context } = this;
        const { age, dropDuration, peckInterval, biteHalfDuration } = feeding;
        context.save();
        for (let index = 0; index < pelletCount; index++) {
            const landingTime = dropDuration + index * peckInterval;
            const consumeTime = getBiteTime(feeding, index) + (absorbInto ? biteHalfDuration : 0);
            const { x, y } = getPelletLanding(foodX, foodY, scale, index);
            if (age < consumeTime) {
                const progress = clamp(age / landingTime);
                const sway = (index - 1) * Math.sin(progress * Math.PI) * 6 * scale;
                const fallY = getFallingPelletY(progress, y, scale, index);
                const absorption = absorbInto ? clamp((age - landingTime) / (consumeTime - landingTime)) : 0;
                const size = particleScale * (1 - absorption);
                const pelletX = absorbInto ? easePosition(absorption, x + sway, absorbInto.x) : x + sway;
                const pelletY = absorbInto ? easePosition(absorption, fallY, absorbInto.y) : fallY;
                context.globalAlpha = 1 - absorption ** 2;
                context.fillStyle = "#f6c77c";
                context.strokeStyle = "#805023";
                context.lineWidth = size;
                context.beginPath();
                context.ellipse(pelletX, pelletY, 3 * size, 2.25 * size, progress * Math.PI, 0, Math.PI * 2);
                context.fill();
                context.stroke();
            } else if (!absorbInto && age - consumeTime < pelletCrumbDuration) {
                const burst = (age - consumeTime) / pelletCrumbDuration;
                const travel = (2 + burst * 10) * particleScale;
                context.globalAlpha = 1 - burst;
                context.fillStyle = "#ffe3a0";
                for (const angle of [-2.5, -1.3, 0.2]) {
                    context.beginPath();
                    context.arc(x + Math.cos(angle) * travel, y + Math.sin(angle) * travel, 1.4 * particleScale, 0, Math.PI * 2);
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
        const swimmerDraws: Array<() => void> = [];
        for (const [fish, swimmer] of this.swimmers) {
            if (fish.hp <= 0) {
                swimmer.feeding = undefined;
                continue;
            }
            if (scale <= 0) continue;

            const type = fish.movementType;
            const placement = this.stationaryPlacements.get(fish);
            const drawScale = placement?.scale ?? scale;
            // The squid artwork points toward its arms, opposite the leading mantle tip.
            const swimFacingOffset = type === "Squid" ? Math.PI : 0;
            if (swimmer.feeding?.phase !== "Eating" || !swimmer.feeding.mouth) swimmer.animationAge += elapsed;
            const entry = swimmer.entry;
            if (entry) {
                const { entryDuration } = transferProfiles[type];
                const wasEntering = entry.age < entryDuration;
                entry.age += elapsed;
                if (type !== "Stationary") swimmerDraws.push(() => this.drawEntryBubbles(fish, entry, scale, swimmer.animationAge));
                if (wasEntering) {
                    const pose = this.getSwimmerEntryPose(fish, entry, margin, swimmer.animationAge);
                    if (placement) {
                        pose.x = placement.x;
                        pose.y = this.getGroundedY(fish, drawScale, swimmer.animationAge);
                    }
                    swimmer.heading = pose.heading;
                    if (pose.isopodYaw !== undefined) swimmer.drift.isopodYaw = pose.isopodYaw;
                    if (entry.age < entryDuration) {
                        swimmerDraws.push(() => this.drawTransfer(fish, pose, drawScale, swimmer.animationAge));
                        if (pose.opacity >= 0.4 && pose.y + 22 * scale > 0) {
                            this.hitRegions.push({ fish, x: pose.x, y: pose.y, scale: drawScale, heading: pose.heading });
                        }
                        continue;
                    }
                    if (type === "Fish") swimmer.speed = 0;
                }
                const bubbleLifetime = type === "Stationary" ? 0 : entryBubbleLifetime;
                if (entry.age >= entryDuration + bubbleLifetime) swimmer.entry = undefined;
            }
            if (type === "Stationary") {
                if (!placement) continue;
                const { x } = placement;
                const y = this.getGroundedY(fish, drawScale, swimmer.animationAge);
                const { feeding } = swimmer;
                if (feeding) {
                    feeding.age += elapsed;
                    if (feeding.age < feeding.dropDuration + feeding.eatingDuration + pelletCrumbDuration) {
                        this.drawPellets(feeding, x, y, drawScale, drawScale * Math.sqrt(fish.spriteScale));
                    } else {
                        swimmer.feeding = undefined;
                    }
                }
                swimmerDraws.push(() => this.drawSwimmer(fish, x, y, drawScale, swimmer.heading, swimmer.animationAge));
                this.hitRegions.push({ fish, x, y, scale: drawScale, heading: swimmer.heading });
                continue;
            }
            const tapStartHeading = attraction?.responders.get(fish);
            const responding = !swimmer.feeding && tapStartHeading !== undefined && canFollowTap(fish) ? attraction : undefined;
            const previousX = swimmer.x;
            const previousY = swimmer.y;
            const feeding = swimmer.feeding;
            let feedingPose: FeedingPose | undefined;
            let swimElapsed = elapsed;
            if (feeding) {
                feeding.age += elapsed;
                // Pellet visibility is independent of the return timer and the already-applied care effect.
                const returnAge = feeding.age - feeding.dropDuration - feeding.eatingDuration;
                if (returnAge >= 0) {
                    if (feeding.phase !== "Returning") {
                        feeding.phase = "Returning";
                        feeding.mouth = undefined;
                        swimmer.swimHeading = swimmer.heading;
                        swimmer.course = straightCourse(swimmer.heading);
                        swimmer.speed = 0;
                        swimmer.drift.vx = swimmer.drift.vy = 0;
                        swimmer.drift.course = undefined;
                    }
                    const returnTime = feedingProfiles[type].returnTime;
                    swimElapsed = Math.min(elapsed, returnAge) * easePosition(clamp(returnAge / returnTime), 0, 1);
                    if (returnAge >= returnTime) swimmer.feeding = undefined;
                } else if (feeding.age >= feeding.turnStart) {
                    if (feeding.age >= feeding.dropDuration && feeding.phase !== "Eating") {
                        feeding.phase = "Eating";
                        // Keep the sampled frame while biting so its mouth stays at the measured position.
                        if (feeding.mouth) swimmer.animationAge = feeding.mouth.age;
                    }
                    feeding.origin ??= { x: swimmer.x, y: swimmer.y, heading: swimmer.heading, isopodYaw: swimmer.drift.isopodYaw };
                    feedingPose = getFeedingPose(fish, type, this.sprites.getSprite(fish) !== undefined, feeding, feeding.origin,
                        swimWidth, swimHeight, margin, scale);
                    swimmer.x = (feedingPose.x - margin) / swimWidth;
                    swimmer.y = (feedingPose.y - margin) / swimHeight;
                    if (feedingPose.isopodYaw !== undefined) swimmer.drift.isopodYaw = feedingPose.isopodYaw;
                }
            }
            let motionHeading: number | undefined;
            if (!feedingPose && !(responding && reacting)) {
                const hpSpeed = (fish.hp / fish.maxHp) ** 1.7;
                const swimTime = swimElapsed * hpSpeed * (needsCare(fish) ? weakSwimSpeed : 1);
                const minY = isWeakened(fish) ? weakSwimMinY : 0;
                const slot = responding?.targets.get(fish);
                const target = responding && {
                    x: clamp(((slot?.x ?? responding.x * this.width) - margin) / swimWidth),
                    y: clamp(((slot?.y ?? responding.y * this.height) - margin) / swimHeight, minY),
                };
                if (type !== "Fish" && swimmer.y >= minY && swimElapsed > 0) {
                    motionHeading = swimByType(type, swimmer, swimTime, swimWidth / scale, swimHeight / scale, minY, target);
                } else if (target && type === "Fish") {
                    const dx = target.x - swimmer.x;
                    const dy = target.y - swimmer.y;
                    const approach = 1 - Math.exp(-attractionResponse * swimTime);
                    swimmer.x += dx * approach;
                    if (swimmer.y >= minY) {
                        swimmer.y += dy * approach;
                    }
                } else if (type === "Fish" && swimmer.y >= minY && (feeding?.phase !== "Returning" || swimElapsed > 0)) {
                    this.swimFreely(swimmer, swimTime, swimWidth, swimHeight, minY, scale);
                }

                if (swimmer.y < minY) {
                    swimmer.y = Math.min(minY, swimmer.y + weakDescentSpeed * swimTime);
                }
            }

            const x = margin + swimmer.x * swimWidth;
            const y = type === "GiantIsopod" ? this.getGroundedY(fish, scale, swimmer.animationAge)
                : margin + swimmer.y * swimHeight;
            const dx = (swimmer.x - previousX) * swimWidth;
            const dy = (swimmer.y - previousY) * swimHeight;
            const distance = Math.hypot(dx, dy);
            const facingThreshold = responding ? minFacingSpeed * elapsed : 0;
            let targetHeading = swimmer.heading;
            if (feedingPose) {
                targetHeading = feedingPose.heading;
            } else if (motionHeading !== undefined) {
                targetHeading = motionHeading + swimFacingOffset;
            } else if (type === "Jellyfish" || type === "GiantIsopod") {
                targetHeading = type === "Jellyfish" ? 0 : Math.cos(swimmer.heading) < 0 ? Math.PI : 0;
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
            const heading = feedingPose || type === "GiantIsopod" || (responding && reacting)
                ? targetHeading
                : turnToward(swimmer.heading, targetHeading, feeding?.phase === "Returning" && type !== "Squid" ? swimElapsed : elapsed);
            swimmer.heading = heading;
            if (responding && !reacting) swimmer.swimHeading = heading;
            // Particle sizes grow more gently than the sprites to stay readable across fish sizes.
            const particleSizeMultiplier = Math.sqrt(fish.spriteScale);
            swimmer.rippleCooldown = Math.max(0, swimmer.rippleCooldown - elapsed);
            const burstRipple = !feedingPose && !responding && distance > 0 && swimmer.course.burstRemaining > 0;
            const attractionRipple = responding !== undefined && distance > fastAttractionSpeed * scale * elapsed;
            if (swimmer.rippleCooldown === 0 && (burstRipple || attractionRipple)) {
                const offset = 28 * scale * fish.spriteScale;
                const wakeHeading = type === "Squid" ? Math.atan2(dy, dx) : targetHeading;
                this.swimRipples.push({
                    x: (x - offset * Math.cos(wakeHeading)) / this.width,
                    y: (y - offset * Math.sin(wakeHeading)) / this.height,
                    heading: wakeHeading,
                    sizeMultiplier: particleSizeMultiplier,
                    age: 0,
                });
                swimmer.rippleCooldown = swimRippleInterval;
            }
            swimmerDraws.push(() =>
                this.drawSwimmer(fish, x, y, scale, heading, swimmer.animationAge, feedingPose, false, swimmer.drift.isopodYaw),
            );
            if (feeding && swimmer.feeding === feeding) {
                let foodY = margin + getFoodDepth(type) * swimHeight;
                if (type === "GiantIsopod") {
                    const mouth = feeding.mouth;
                    const mouthY = mouth ? getSpriteMouthOffset(mouth, heading, scale * fish.spriteScale).y : 0;
                    const center = mouth ? this.getGroundedY(fish, scale, mouth.age) : y;
                    foodY = Math.min(center + mouthY, this.height * AQUARIUM_FLOOR_DEPTH - pelletSpacing * scale);
                }
                this.drawPellets(feeding, margin + feedingX * swimWidth, foodY,
                    scale, scale * particleSizeMultiplier,
                    type === "Jellyfish" ? { x, y } : undefined);
            }
            if (scale > 0 && y + 22 * scale > 0) {
                this.hitRegions.push({ fish, x, y, scale, heading });
            }
        }
        for (const drawSwimmer of swimmerDraws) drawSwimmer();
        for (const [fish, departure] of this.departures) {
            departure.age += elapsed;
            if (departure.age >= departure.duration) {
                this.departures.delete(fish);
                continue;
            }

            if (fish.movementType !== "Fish") {
                if (scale > 0) {
                    const pose = this.getNonFishExitPose(fish, fish.movementType, departure, margin);
                    const placement = this.stationaryPlacements.get(fish);
                    if (placement) {
                        pose.x = placement.x;
                        pose.y = this.getGroundedY(fish, placement.scale, departure.animationAge + departure.age);
                    }
                    this.drawTransfer(fish, pose, placement?.scale ?? scale, departure.animationAge + departure.age);
                }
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
            this.drawSwimmer(fish, x, y, scale, departure.heading, departure.age);
        }
        for (const [fish, float] of this.deathFloats) {
            float.age += elapsed;
            const riseDuration = fish.movementType === "Stationary" ? 0 : deathRiseDuration;
            if (float.age >= riseDuration + deathFadeDuration) {
                this.deathFloats.delete(fish);
                continue;
            }

            const placement = this.stationaryPlacements.get(fish);
            const startY = placement ? this.getGroundedY(fish, placement.scale, float.age) : float.y * this.height;
            const surfaceY = Math.min(startY, 12 * scale);
            const y = riseDuration === 0 ? startY : easePosition(Math.min(1, float.age / riseDuration), startY, surfaceY);
            this.context.save();
            this.context.globalAlpha = 1 - Math.max(0, float.age - riseDuration) / deathFadeDuration;
            this.drawSwimmer(fish, placement?.x ?? float.x * this.width, y, placement?.scale ?? scale,
                float.heading, float.age, undefined, riseDuration > 0);
            this.context.restore();
        }
        const tapReactionProgress = reacting && tapNoticeRemaining <= surpriseDuration
            ? 1 - tapNoticeRemaining / surpriseDuration
            : undefined;
        for (const region of this.hitRegions) {
            const feeding = this.swimmers.get(region.fish)?.feeding;
            const foodReactionAge = feeding ? feeding.age - feeding.turnStart - noticeTurnDuration : -1;
            if (region.fish.movementType !== "Stationary" && foodReactionAge >= 0 && foodReactionAge < surpriseDuration) {
                this.drawSurprise(region, foodReactionAge / surpriseDuration);
            } else if (!feeding && tapReactionProgress !== undefined && attraction?.responders.has(region.fish) && canFollowTap(region.fish)) {
                this.drawSurprise(region, tapReactionProgress);
            }
        }
        this.frame = requestAnimationFrame(this.animate);
    };
}
