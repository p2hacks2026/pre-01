import type { FishMovementType } from "../../fishData/class/fish.ts";
import { clamp, easeHeading, easePosition } from "./aquariumMotion.ts";

export type TransferExitType = Exclude<FishMovementType, "Fish">;

export interface TransferPose {
    x: number;
    y: number;
    heading: number;
    opacity: number;
    isopodYaw?: number;
}

export const transferProfiles = {
    Fish: { entryDuration: 0.85, entryDistance: 0 },
    Jellyfish: { entryDuration: 2, exitDuration: 1.9, entryDistance: 0.10, exitDistance: 0.08 },
    Squid: { entryDuration: 1.45, exitDuration: 1.3, entryDistance: 0.24, exitDistance: 0.27 },
    GiantIsopod: { entryDuration: 2.25, entryDistance: 0.15 },
    Stationary: { entryDuration: 0.5, exitDuration: 0.5, entryDistance: 0, exitDistance: 0 },
} satisfies Record<FishMovementType, object>;

export const transferDepth = 0.04;
const jellyTilt = 0.10;
const isopodDescentTilt = 0.2;
const isopodSettlePortion = 0.34;
const isopodTurnPortion = 0.22;
const squidTurnPortion = 0.2;
const fadeInPortion = 0.25;
const fadeOutStart = 0.78;

function burstTravel(progress: number): number {
    const burst = easePosition(clamp(progress / 0.45), 0, 0.72);
    const glide = easePosition(clamp((progress - 0.42) / 0.58), 0, 0.28);
    return burst + glide;
}

export function getEntryPose(type: FishMovementType, start: TransferPose, end: TransferPose, progress: number): TransferPose {
    if (type === "Stationary") {
        return { ...end, opacity: easePosition(progress, start.opacity, 1) };
    }
    if (type === "Fish") {
        const descent = progress ** 3 * (10 + progress * (-15 + 6 * progress));
        return {
            x: end.x,
            y: start.y + (end.y - start.y) * descent,
            heading: easeHeading(progress, start.heading, end.heading),
            opacity: 1,
        };
    }
    const opacity = easePosition(clamp(progress / fadeInPortion), start.opacity, 1);
    let x = easePosition(progress, start.x, end.x);
    let y = easePosition(progress, start.y, end.y);
    let heading = easeHeading(progress, start.heading, end.heading);

    if (type === "Jellyfish") {
        heading += jellyTilt * Math.sin(2 * Math.PI * progress);
    } else if (type === "Squid") {
        const mantleFirst = Math.atan2(end.y - start.y, end.x - start.x) + Math.PI;
        const travel = burstTravel(clamp((progress - squidTurnPortion) / (1 - squidTurnPortion)));
        x = start.x + (end.x - start.x) * travel;
        y = start.y + (end.y - start.y) * travel;
        heading = progress < squidTurnPortion
            ? easeHeading(progress / squidTurnPortion, start.heading, mantleFirst)
            : easeHeading(clamp((progress - 0.62) / 0.38), mantleFirst, end.heading);
    } else {
        const tilt = Math.cos(end.heading) >= 0 ? isopodDescentTilt : -isopodDescentTilt;
        heading = end.heading + tilt * Math.sin(Math.PI * progress);
        x = easePosition(clamp(progress / 0.86), start.x, end.x);
        const isopodYaw = easePosition(progress, start.isopodYaw ?? start.heading, end.heading);
        return { x, y, heading, opacity, isopodYaw };
    }
    return { x, y, heading, opacity };
}

export function getExitPose(type: TransferExitType, start: TransferPose, end: TransferPose, progress: number): TransferPose {
    if (type === "Stationary") {
        return { ...start, opacity: easePosition(progress, start.opacity, 0) };
    }
    const opacity = easePosition(clamp((progress - fadeOutStart) / (1 - fadeOutStart)), start.opacity, 0);
    let x = easePosition(progress, start.x, end.x);
    let y = easePosition(progress, start.y, end.y);
    let heading = easeHeading(progress, start.heading, end.heading);

    if (type === "Jellyfish") {
        heading += jellyTilt * Math.sin(2 * Math.PI * progress);
    } else if (type === "Squid") {
        const mantleFirst = Math.atan2(end.y - start.y, end.x - start.x) + Math.PI;
        heading = easeHeading(clamp(progress / squidTurnPortion), start.heading, mantleFirst);
        const travel = burstTravel(clamp((progress - squidTurnPortion) / (1 - squidTurnPortion)));
        x = start.x + (end.x - start.x) * travel;
        y = start.y + (end.y - start.y) * travel;
    } else {
        heading = end.heading;
        const startYaw = start.isopodYaw ?? (Math.cos(start.heading) < 0 ? Math.PI : 0);
        const turning = Math.abs(startYaw - end.heading) > 1e-6;
        const isopodYaw = easePosition(clamp(progress / isopodTurnPortion), startYaw, end.heading);
        const settling = end.y - start.y > 0.5;
        if (settling) {
            y = easePosition(clamp(progress / isopodSettlePortion), start.y, end.y);
        }
        const walkStart = settling ? isopodSettlePortion : turning ? isopodTurnPortion : 0;
        x = easePosition(clamp((progress - walkStart) / (1 - walkStart)), start.x, end.x);
        return { x, y, heading, opacity, isopodYaw };
    }
    return { x, y, heading, opacity };
}
