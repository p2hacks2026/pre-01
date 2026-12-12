import type { FishMovementType } from "../../fishData/class/fish.ts";

export const bottomSwimY = 0.96;
type SwimmingMovementType = Exclude<FishMovementType, "Stationary">;

// Feeding reaches are measured from the center of the unscaled drawing along the approach direction.
export const feedingProfiles = {
    Fish: { approachSpeed: 220, minApproach: 1.05, mouthReach: 30, silhouetteReach: 34, biteOffset: 8, stretchX: 0, stretchY: 0, returnTime: 0.32 },
    Jellyfish: { approachSpeed: 43, minApproach: 1.6, mouthReach: 34, silhouetteReach: 34, biteOffset: 0, stretchX: 0.14, stretchY: 0.10, returnTime: 0.65 },
    Squid: { approachSpeed: 95, minApproach: 1.25, mouthReach: 7, silhouetteReach: 16, biteOffset: 0, stretchX: 0, stretchY: 0, returnTime: 0.85 },
    GiantIsopod: { approachSpeed: 30, minApproach: 1.1, mouthReach: 23, silhouetteReach: 27, biteOffset: 3, stretchX: 0, stretchY: 0, returnTime: 0.5 },
} as const satisfies Record<SwimmingMovementType, object>;

const swimProfiles = {
    Jellyfish: { speed: 27, response: 1.35, verticalSpeed: 18 },
    Squid: { speed: 104, response: 4, verticalSpeed: 30 },
    GiantIsopod: { speed: 23, response: 4, verticalSpeed: 0 },
};

type IdleSwimmerType = Exclude<SwimmingMovementType, "Fish">;

interface IdleLeg {
    motion: "drift" | "rise" | "descend" | "jet" | "hover" | "changeDepth" | "search" | "rest" | "backtrack";
    seconds: readonly [number, number];
    horizontalSpeed: number;
    depth?: number;
}

const idlePatterns: Record<IdleSwimmerType, readonly IdleLeg[]> = {
    Jellyfish: [
        { motion: "drift", seconds: [3, 5], horizontalSpeed: 18 },
        { motion: "rise", seconds: [5, 8], horizontalSpeed: 12, depth: 0.12 },
        { motion: "drift", seconds: [2.5, 4.5], horizontalSpeed: 20 },
        { motion: "descend", seconds: [6, 9], horizontalSpeed: 14, depth: 0.87 },
    ],
    Squid: [
        { motion: "jet", seconds: [4.8, 7], horizontalSpeed: 104 },
        { motion: "hover", seconds: [1.8, 3.1], horizontalSpeed: 0 },
        { motion: "changeDepth", seconds: [3.2, 5], horizontalSpeed: 38 },
    ],
    GiantIsopod: [
        { motion: "search", seconds: [4.2, 7.5], horizontalSpeed: 23 },
        { motion: "rest", seconds: [2.1, 4.5], horizontalSpeed: 0 },
        { motion: "backtrack", seconds: [2.2, 3.7], horizontalSpeed: 16 },
    ],
};

const turnAtEdge = 0.10;
const driftTilt = 0.14;
const jellySwayPeriod = 5.5;
const squidCoast = 0.22;
const squidJetFraction = 0.45;
const squidJetPeriod = 2.2;
const edgeLookAhead = 0.3;
const idleDepthResponse = 0.65;
const stoppedSpeed = 0.25;
const squidMinFacingSpeed = 5;
const isopodTurnRate = Math.PI / 0.42;
const tau = 2 * Math.PI;

export function clamp(value: number, min = 0, max = 1): number {
    return Math.max(min, Math.min(max, value));
}

export function easePosition(progress: number, start: number, end: number): number {
    const ease = progress * progress * (3 - 2 * progress);
    return start + (end - start) * ease;
}

export function headingDifference(heading: number, target: number): number {
    const difference = target - heading;
    return Math.atan2(Math.sin(difference), Math.cos(difference));
}

export function easeHeading(progress: number, heading: number, target: number): number {
    return heading + easePosition(progress, 0, headingDifference(heading, target));
}

export function advanceIsopodYaw(yaw: number, target: number, elapsed: number): number {
    const step = isopodTurnRate * elapsed;
    return yaw + clamp(target - yaw, -step, step);
}

export interface Drift {
    age: number;
    direction: number;
    vx: number;
    vy: number;
    heading: number;
    isopodYaw: number;
    course?: { step: number; age: number; duration: number; depth: number };
}

function getIdleVelocity(type: IdleSwimmerType, drift: Drift, x: number, y: number, elapsed: number,
    width: number, height: number, minY: number): { vx: number; vy: number } {
    const pattern = idlePatterns[type];
    let course = drift.course;
    if (!course || course.age >= course.duration) {
        const step = course ? (course.step + 1) % pattern.length : 0;
        const { seconds: [min, max], depth, motion } = pattern[step];
        const depthFraction = motion === "changeDepth" ? (y > (minY + 1) / 2 ? 0.24 : 0.76) : depth;
        course = {
            step,
            age: 0,
            duration: min + Math.random() * (max - min),
            depth: depthFraction === undefined ? y : minY + depthFraction * (1 - minY),
        };
        drift.course = course;
        if (motion === "backtrack") drift.direction *= -1;
    }
    const leg = pattern[course.step];
    course.age += elapsed;

    if (leg.horizontalSpeed > 0) {
        const aheadX = x + drift.vx * edgeLookAhead / width;
        if (aheadX < turnAtEdge) drift.direction = 1;
        if (aheadX > 1 - turnAtEdge) drift.direction = -1;
    }

    let pace = 1;
    if (leg.motion === "jet") {
        const phase = (course.age / squidJetPeriod) % 1;
        const jet = Math.sin(Math.PI * clamp(phase / squidJetFraction)) ** 2;
        pace = squidCoast + (1 - squidCoast) * jet;
    }
    const limit = swimProfiles[type].verticalSpeed;
    const sway = type === "Jellyfish" ? 2 * Math.sin(tau * drift.age / jellySwayPeriod) : 0;
    const depthError = (clamp(course.depth, minY) - y) * height;
    return {
        vx: drift.direction * leg.horizontalSpeed * pace,
        vy: clamp(depthError * idleDepthResponse + sway, -limit, limit),
    };
}

export function swimByType(
    type: IdleSwimmerType,
    swimmer: { x: number; y: number; drift: Drift },
    elapsed: number,
    width: number,
    height: number,
    minY: number,
    target?: { x: number; y: number },
): number {
    const { drift, x, y } = swimmer;
    const { speed, response, verticalSpeed } = swimProfiles[type];
    drift.age += elapsed;
    const { vx, vy } = target ? {
        vx: clamp((target.x - x) * width * response, -speed, speed),
        vy: clamp((target.y - y) * height * response, -verticalSpeed, verticalSpeed),
    } : getIdleVelocity(type, drift, x, y, elapsed, width, height, minY);
    let horizontalSpeed = vx;
    if (type === "GiantIsopod") {
        const targetYaw = (vx === 0 ? drift.isopodYaw > Math.PI / 2 : vx < 0) ? Math.PI : 0;
        drift.isopodYaw = advanceIsopodYaw(drift.isopodYaw, targetYaw, elapsed);
        if (Math.abs(drift.isopodYaw - targetYaw) > 1e-6) horizontalSpeed = 0;
    }
    const blend = 1 - Math.exp(-response * elapsed);
    drift.vx += (horizontalSpeed - drift.vx) * blend;
    drift.vy += (vy - drift.vy) * blend;
    if (horizontalSpeed === 0 && Math.abs(drift.vx) < stoppedSpeed) drift.vx = 0;
    swimmer.x = clamp(x + drift.vx * elapsed / width);
    swimmer.y = type === "GiantIsopod" ? bottomSwimY : clamp(y + drift.vy * elapsed / height, minY);

    if (type === "Jellyfish") return driftTilt * Math.sin(tau * drift.age / jellySwayPeriod);
    if (type === "GiantIsopod") return drift.isopodYaw > Math.PI / 2 ? Math.PI : 0;
    if (Math.hypot(drift.vx, drift.vy) >= squidMinFacingSpeed) drift.heading = Math.atan2(drift.vy, drift.vx);
    return drift.heading;
}

export function getBiteTransform(type: SwimmingMovementType, bite: number) {
    const { biteOffset, stretchX, stretchY } = feedingProfiles[type];
    return { offset: biteOffset * bite, scaleX: 1 + stretchX * bite, scaleY: 1 + stretchY * bite };
}
