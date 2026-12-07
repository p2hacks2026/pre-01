import type { Difficulty, SongInfo } from "../rhythmSelect/songs.ts";

export interface ChartNote {
    id: number;
    time: number; // seconds from song start
    lane: 0 | 1 | 2 | 3;
    hit: boolean;
    missed: boolean;
    suppressed: boolean;
}

export type EnemyKind = "shark" | "plastic";
export type TrackSide = "left" | "right";

export interface EnemyRaidSpec {
    id: number;
    kind: EnemyKind;
    side: TrackSide;
    disguiseLane: 0 | 1 | 2 | 3;
    spawnTime: number;  // enters top of track disguised as a normal note
    maxHp: number;
    advanceSpeed: number; // progress per second after reveal (0.47 -> 1.0 hits aquarium)
    knockback: number;    // small knockback per shot
    tankDamage: number;
    bonusCoins: number;
}

export interface GeneratedChart {
    notes: ChartNote[];
    raids: EnemyRaidSpec[];
    totalDuration: number;
}

// Deterministic seeded PRNG so every song+difficulty has a consistent, learnable chart
function createRng(seedStr: string): () => number {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < seedStr.length; i++) {
        h ^= seedStr.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return () => {
        h += 0x6d2b79f5;
        let t = Math.imul(h ^ (h >>> 15), 1 | h);
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function generateChart(
    song: SongInfo,
    difficulty: Difficulty,
    actualDurationSec: number
): GeneratedChart {
    const duration = Math.max(30, Math.min(actualDurationSec - 2.5, 94));
    const rng = createRng(`${song.id}:${difficulty}:v2`);

    // Uploaded track has an energetic ~158 BPM groove
    const effectiveBpm = 158;
    const beatDur = 60 / effectiveBpm; // ~0.3797s per quarter beat

    // Build enemy raids first so we know which side/time windows to clear notes from
    const threatFactor =
        song.enemyThreat === "極高" ? 2 :
        song.enemyThreat === "高" ? 1 :
        song.enemyThreat === "中" ? 1 : 0;

    const baseRaidCount =
        difficulty === "easy" ? 2 :
        difficulty === "normal" ? 3 : 4;
    const raidCount = baseRaidCount + threatFactor;

    const raids: EnemyRaidSpec[] = [];
    const firstRaidTime = 18;
    const lastRaidTime = Math.max(firstRaidTime + 12, duration - 11);
    const raidSpan = (lastRaidTime - firstRaidTime) / Math.max(1, raidCount - 1);

    for (let i = 0; i < raidCount; i++) {
        const spawnTime =
            raidCount === 1
                ? duration * 0.5
                : firstRaidTime + i * raidSpan + (rng() - 0.5) * 2.2;
        const kind: EnemyKind = i % 2 === 0 ? "shark" : "plastic";
        const side: TrackSide = i % 2 === 0 ? "right" : "left";
        const disguiseLane: 0 | 1 | 2 | 3 =
            side === "left" ? (rng() < 0.5 ? 0 : 1) : (rng() < 0.5 ? 2 : 3);
        const maxHp =
            difficulty === "easy" ? 8 :
            difficulty === "normal" ? 11 : 14;
        const advanceSpeed =
            difficulty === "easy" ? 0.34 :
            difficulty === "normal" ? 0.43 : 0.52;
        const knockback =
            difficulty === "easy" ? 0.042 :
            difficulty === "normal" ? 0.036 : 0.030;
        const tankDamage =
            difficulty === "easy" ? 24 :
            difficulty === "normal" ? 30 : 38;

        raids.push({
            id: i + 1,
            kind,
            side,
            disguiseLane,
            spawnTime,
            maxHp,
            advanceSpeed,
            knockback,
            tankDamage,
            bonusCoins: difficulty === "easy" ? 350 : difficulty === "normal" ? 600 : 950,
        });
    }

    // Generate musical notes aligned to the beat grid
    const notes: ChartNote[] = [];
    let noteId = 1;
    let lastLeftLane: 0 | 1 = 0;
    let lastRightLane: 2 | 3 = 2;
    let preferLeft = true;

    const stepSubdivision = difficulty === "hard" ? 2 : 1; // 8th notes on Hard, quarter beats on Easy/Normal
    const stepDur = beatDur / stepSubdivision;
    const totalSteps = Math.floor((duration - 1.5) / stepDur);

    for (let step = 2; step < totalSteps; step++) {
        const time = 0.65 + step * stepDur;
        if (time > duration - 1.2) break;

        // Song energy curve matching the uploaded track
        const isChorus =
            (time >= 37.2 && time <= 52.2) ||
            (time >= 63.0 && time <= 92.5);
        const isIntro = time < 5.5;
        const isPreChorus = time >= 26.0 && time < 37.2;
        const isDrop = time > 52.2 && time < 63.0;

        const isQuarterBeat = step % stepSubdivision === 0;
        const beatIndex = Math.floor(step / stepSubdivision);
        const isStrongBeat = isQuarterBeat && beatIndex % 2 === 0;

        // Determine spawn probability for this step
        let spawnChance = 0;
        if (difficulty === "easy") {
            if (!isQuarterBeat) continue;
            if (isIntro) spawnChance = isStrongBeat ? 0.55 : 0.15;
            else if (isChorus) spawnChance = isStrongBeat ? 0.85 : 0.42;
            else if (isPreChorus) spawnChance = isStrongBeat ? 0.72 : 0.3;
            else spawnChance = isStrongBeat ? 0.65 : 0.22;
        } else if (difficulty === "normal") {
            if (!isQuarterBeat) continue;
            if (isIntro) spawnChance = isStrongBeat ? 0.8 : 0.35;
            else if (isChorus) spawnChance = isStrongBeat ? 0.95 : 0.72;
            else if (isDrop) spawnChance = 0.82;
            else spawnChance = isStrongBeat ? 0.85 : 0.52;
        } else {
            // Hard: quarter beats + 8th note runs in chorus & drop
            if (isQuarterBeat) {
                spawnChance = isChorus || isDrop ? 0.96 : 0.82;
            } else {
                spawnChance = isChorus ? 0.48 : isDrop ? 0.55 : isPreChorus ? 0.28 : 0.16;
            }
        }

        if (rng() > spawnChance) continue;

        // Check if cross-hand simultaneous chord should happen (NEVER same-side!)
        const chordChance =
            difficulty === "easy" ? (isChorus && isStrongBeat ? 0.1 : 0.0) :
            difficulty === "normal" ? (isChorus && isStrongBeat ? 0.26 : 0.1) :
            (isChorus && isQuarterBeat ? 0.34 : isStrongBeat ? 0.18 : 0.0);

        const isCrossChord = rng() < chordChance;

        const pickLeft = (): 0 | 1 => {
            const lane: 0 | 1 = rng() < 0.62 ? (lastLeftLane === 0 ? 1 : 0) : lastLeftLane;
            lastLeftLane = lane;
            return lane;
        };
        const pickRight = (): 2 | 3 => {
            const lane: 2 | 3 = rng() < 0.62 ? (lastRightLane === 2 ? 3 : 2) : lastRightLane;
            lastRightLane = lane;
            return lane;
        };

        if (isCrossChord) {
            notes.push({
                id: noteId++,
                time,
                lane: pickLeft(),
                hit: false,
                missed: false,
                suppressed: false,
            });
            notes.push({
                id: noteId++,
                time,
                lane: pickRight(),
                hit: false,
                missed: false,
                suppressed: false,
            });
        } else {
            // Alternate sides naturally so 2-finger play feels great
            if (rng() < 0.72) preferLeft = !preferLeft;
            const lane = preferLeft ? pickLeft() : pickRight();
            notes.push({
                id: noteId++,
                time,
                lane,
                hit: false,
                missed: false,
                suppressed: false,
            });
        }
    }

    return {
        notes,
        raids,
        totalDuration: duration + 2.0,
    };
}
