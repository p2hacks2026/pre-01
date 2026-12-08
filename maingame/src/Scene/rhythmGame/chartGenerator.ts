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

function generateSeijakuChart(
    song: SongInfo,
    difficulty: Difficulty,
    actualDurationSec: number
): GeneratedChart {
    // 静寂の底へ: 120 BPM (0.500s / beat, 2.000s / bar), music resolves around 146.5s
    const duration = Math.max(60, Math.min(actualDurationSec - 3.8, 146.5));
    const rng = createRng(`${song.id}:${difficulty}:seijaku_v1`);
    const beatDur = 60 / 120; // 0.500s per quarter beat
    const eighthDur = beatDur / 2; // 0.250s per 8th note

    // Place enemy raids at musically spaced timestamps across the 2m26s track
    const raidSchedule: number[] =
        difficulty === "easy"
            ? [38.0, 100.0]
            : difficulty === "normal"
            ? [36.0, 84.0, 130.0]
            : [28.0, 64.0, 102.0, 132.0];

    const raids: EnemyRaidSpec[] = raidSchedule
        .filter((t) => t < duration - 10)
        .map((spawnTime, i) => {
            const kind: EnemyKind = i % 2 === 0 ? "shark" : "plastic";
            const side: TrackSide = i % 2 === 0 ? "right" : "left";
            const disguiseLane: 0 | 1 | 2 | 3 =
                side === "left" ? (i % 4 < 2 ? 0 : 1) : (i % 4 < 2 ? 2 : 3);
            return {
                id: i + 1,
                kind,
                side,
                disguiseLane,
                spawnTime,
                maxHp: difficulty === "easy" ? 8 : difficulty === "normal" ? 11 : 14,
                advanceSpeed: difficulty === "easy" ? 0.34 : difficulty === "normal" ? 0.43 : 0.52,
                knockback: difficulty === "easy" ? 0.042 : difficulty === "normal" ? 0.036 : 0.030,
                tankDamage: difficulty === "easy" ? 24 : difficulty === "normal" ? 30 : 38,
                bonusCoins: difficulty === "easy" ? 350 : difficulty === "normal" ? 600 : 950,
            };
        });

    const notes: ChartNote[] = [];
    let noteId = 1;
    let lastLeftLane: 0 | 1 = 0;
    let lastRightLane: 2 | 3 = 3;
    let preferLeft = true;

    const pushNote = (time: number, lane: 0 | 1 | 2 | 3): void => {
        notes.push({
            id: noteId++,
            time,
            lane,
            hit: false,
            missed: false,
            suppressed: false,
        });
    };

    const pickLeft = (): 0 | 1 => {
        const lane: 0 | 1 = rng() < 0.65 ? (lastLeftLane === 0 ? 1 : 0) : lastLeftLane;
        lastLeftLane = lane;
        return lane;
    };

    const pickRight = (): 2 | 3 => {
        const lane: 2 | 3 = rng() < 0.65 ? (lastRightLane === 2 ? 3 : 2) : lastRightLane;
        lastRightLane = lane;
        return lane;
    };

    // Flowing lane cascade pattern for the jazz/electric piano solo (112s - 128s)
    const soloSequence: (0 | 1 | 2 | 3)[] = [0, 2, 1, 3, 2, 0, 3, 1, 0, 1, 2, 3, 2, 1, 0, 2];
    let soloCursor = 0;

    // 8th-note grid starting at t = 1.0s (beat 2) up to final cadence at 145.5s
    const totalEighths = Math.floor((duration - 1.0) / eighthDur);

    for (let step = 4; step <= totalEighths; step++) {
        const time = step * eighthDur;
        if (time > duration - 1.0) break;

        const isQuarter = step % 2 === 0;
        const beatInBar = Math.floor(step / 2) % 4; // 0, 1, 2, 3
        const eighthInBar = step % 8; // 0..7
        const isDownbeat = eighthInBar === 0;
        const isBackbeat = eighthInBar === 4; // beat 3

        // Exact song sections for 静寂の底へ (120 BPM)
        const isIntroSoft = time < 8.0;
        const isIntroGroove = time >= 8.0 && time < 16.0;
        const isVerse1B = time >= 32.0 && time < 48.0;
        const isPreChorusFill = time >= 46.0 && time < 48.0;
        const isChorus1 = time >= 48.0 && time < 80.0;
        const isVerse2B = time >= 96.0 && time < 112.0;
        const isPianoSolo = time >= 112.0 && time < 128.0;
        const isFinalChorus = time >= 128.0 && time < 145.0;
        const isOutroHit = Math.abs(time - 145.0) < 0.02;

        // Clean finishing cross-chord right on the final cadence
        if (isOutroHit) {
            pushNote(time, 0);
            pushNote(time, 3);
            break;
        }
        if (time > 145.0) break;

        // Special melodic piano solo section (112s - 128s)
        if (isPianoSolo) {
            const playSoloStep =
                difficulty === "easy"
                    ? isQuarter && (beatInBar === 0 || beatInBar === 2 || rng() < 0.35)
                    : difficulty === "normal"
                    ? isQuarter || (eighthInBar === 3 || eighthInBar === 7)
                    : isQuarter || rng() < 0.62;
            if (!playSoloStep) continue;

            const lane = soloSequence[soloCursor % soloSequence.length];
            soloCursor++;
            pushNote(time, lane);
            // Accent downbeats on Hard with a cross-hand chord (never same-side)
            if (difficulty === "hard" && isDownbeat) {
                const oppLane: 0 | 1 | 2 | 3 = lane < 2 ? pickRight() : pickLeft();
                pushNote(time, oppLane);
            }
            continue;
        }

        // Pre-chorus build fill (46.0s - 48.0s)
        if (isPreChorusFill) {
            if (difficulty === "easy" && !isQuarter) continue;
            if (difficulty === "normal" && !isQuarter && eighthInBar !== 7) continue;
            preferLeft = !preferLeft;
            pushNote(time, preferLeft ? pickLeft() : pickRight());
            continue;
        }

        // Section-aware density & syncopation tailored to 静寂の底へ's city-pop groove
        let spawnChance = 0;
        if (difficulty === "easy") {
            if (!isQuarter) continue;
            if (isIntroSoft) spawnChance = isDownbeat || isBackbeat ? 0.7 : 0;
            else if (isIntroGroove) spawnChance = isDownbeat || isBackbeat ? 0.85 : 0.25;
            else if (isChorus1 || isFinalChorus) spawnChance = isDownbeat || isBackbeat ? 0.92 : 0.45;
            else if (isVerse1B || isVerse2B) spawnChance = isDownbeat || isBackbeat ? 0.8 : 0.35;
            else spawnChance = isDownbeat || isBackbeat ? 0.72 : 0.22;
        } else if (difficulty === "normal") {
            if (isIntroSoft) {
                spawnChance = isQuarter ? (isDownbeat || isBackbeat ? 0.9 : 0.35) : 0;
            } else if (isIntroGroove) {
                // Funky guitar groove: strong quarters + syncopated "and of 2" / "and of 4"
                spawnChance = isQuarter ? 0.82 : eighthInBar === 3 || eighthInBar === 7 ? 0.55 : 0;
            } else if (isChorus1 || isFinalChorus) {
                spawnChance = isQuarter ? 0.94 : eighthInBar === 3 || eighthInBar === 7 ? 0.48 : 0.14;
            } else if (isVerse1B || isVerse2B) {
                spawnChance = isQuarter ? 0.85 : eighthInBar === 3 || eighthInBar === 7 ? 0.35 : 0.08;
            } else {
                // Verse 1A / 2A
                spawnChance = isQuarter ? 0.76 : eighthInBar === 3 ? 0.25 : 0;
            }
        } else {
            // Hard: rich 8th-note city-pop syncopation & energetic choruses
            if (isIntroSoft) {
                spawnChance = isQuarter ? 0.85 : eighthInBar === 3 || eighthInBar === 7 ? 0.35 : 0.1;
            } else if (isIntroGroove) {
                spawnChance = isQuarter ? 0.92 : eighthInBar === 3 || eighthInBar === 7 ? 0.75 : 0.28;
            } else if (isFinalChorus) {
                spawnChance = isQuarter ? 0.98 : 0.58;
            } else if (isChorus1) {
                spawnChance = isQuarter ? 0.96 : 0.5;
            } else if (isVerse1B || isVerse2B) {
                spawnChance = isQuarter ? 0.9 : 0.38;
            } else {
                // Verse 1A / 2A
                spawnChance = isQuarter ? 0.84 : 0.28;
            }
        }

        if (rng() > spawnChance) continue;

        // Cross-hand simultaneous chords on musical accents (NEVER same-side!)
        const isChorus = isChorus1 || isFinalChorus;
        const chordChance =
            difficulty === "easy"
                ? isChorus && isDownbeat
                    ? 0.28
                    : 0.0
                : difficulty === "normal"
                ? isChorus && isDownbeat
                    ? 0.48
                    : isChorus && isBackbeat
                    ? 0.22
                    : isDownbeat && (isIntroGroove || isVerse1B || isVerse2B)
                    ? 0.16
                    : 0.0
                : isChorus && isDownbeat
                ? 0.65
                : isChorus && isQuarter
                ? 0.28
                : isDownbeat && (isIntroGroove || isVerse1B || isVerse2B)
                ? 0.3
                : 0.0;

        if (rng() < chordChance) {
            pushNote(time, pickLeft());
            pushNote(time, pickRight());
        } else {
            // Smooth alternating hands for comfortable 2-finger city-pop groove
            if (rng() < 0.76) preferLeft = !preferLeft;
            pushNote(time, preferLeft ? pickLeft() : pickRight());
        }
    }

    return {
        notes,
        raids,
        totalDuration: duration + 1.5,
    };
}

function generatePackCChart(
    song: SongInfo,
    difficulty: Difficulty,
    actualDurationSec: number
): GeneratedChart {
    // Pack C (Abyssal Pulse): 128 BPM dance-pop (0.46875s / beat, 1.875s / bar), anchored at t = 2.0s
    const duration = Math.max(60, Math.min(actualDurationSec - 2.0, 118.5));
    const rng = createRng(`${song.id}:${difficulty}:packC_v1`);
    const startOffset = 2.0;
    const beatDur = 60 / 128; // 0.46875s
    const eighthDur = beatDur / 2; // 0.234375s

    // Enemy raids tuned for Pack C ("中" threat), avoiding the dramatic breakdown pause (106.5s - 110.5s)
    const raidSchedule: number[] =
        difficulty === "easy"
            ? [20.0, 56.0, 94.0]
            : difficulty === "normal"
            ? [18.0, 48.0, 78.0, 98.0]
            : [16.0, 40.0, 62.0, 84.0, 100.0];

    const raids: EnemyRaidSpec[] = raidSchedule
        .filter((t) => t < duration - 12)
        .map((spawnTime, i) => {
            const kind: EnemyKind = i % 2 === 0 ? "shark" : "plastic";
            const side: TrackSide = i % 2 === 0 ? "right" : "left";
            const disguiseLane: 0 | 1 | 2 | 3 =
                side === "left" ? (i % 4 < 2 ? 0 : 1) : (i % 4 < 2 ? 2 : 3);
            return {
                id: i + 1,
                kind,
                side,
                disguiseLane,
                spawnTime,
                maxHp: difficulty === "easy" ? 8 : difficulty === "normal" ? 11 : 14,
                advanceSpeed: difficulty === "easy" ? 0.35 : difficulty === "normal" ? 0.44 : 0.53,
                knockback: difficulty === "easy" ? 0.042 : difficulty === "normal" ? 0.036 : 0.030,
                tankDamage: difficulty === "easy" ? 24 : difficulty === "normal" ? 30 : 38,
                bonusCoins: difficulty === "easy" ? 380 : difficulty === "normal" ? 650 : 1000,
            };
        });

    const notes: ChartNote[] = [];
    let noteId = 1;
    let lastLeftLane: 0 | 1 = 0;
    let lastRightLane: 2 | 3 = 3;
    let preferLeft = true;

    const pushNote = (time: number, lane: 0 | 1 | 2 | 3): void => {
        notes.push({
            id: noteId++,
            time,
            lane,
            hit: false,
            missed: false,
            suppressed: false,
        });
    };

    const pickLeft = (): 0 | 1 => {
        const lane: 0 | 1 = rng() < 0.64 ? (lastLeftLane === 0 ? 1 : 0) : lastLeftLane;
        lastLeftLane = lane;
        return lane;
    };

    const pickRight = (): 2 | 3 => {
        const lane: 2 | 3 = rng() < 0.64 ? (lastRightLane === 2 ? 3 : 2) : lastRightLane;
        lastRightLane = lane;
        return lane;
    };

    const totalEighths = Math.floor((duration - startOffset) / eighthDur);
    let finalChordPlaced = false;

    for (let step = 0; step <= totalEighths; step++) {
        const time = startOffset + step * eighthDur;
        if (time > 118.3) break;

        const isQuarter = step % 2 === 0;
        const eighthInBar = step % 8;
        const isDownbeat = eighthInBar === 0;
        const isBackbeat = eighthInBar === 4;

        // Sections of the 128 BPM K-pop dance-pop track
        const isIntroRap = time < 9.5;
        const isPreChorus = (time >= 24.5 && time < 32.0) || (time >= 65.75 && time < 75.1);
        const isPreDropFill =
            (time >= 30.1 && time < 32.0) ||
            (time >= 73.2 && time < 75.1) ||
            (time >= 103.2 && time < 105.1);
        const isChorus = (time >= 32.0 && time < 47.0) || (time >= 75.1 && time < 90.1);
        const isBridge = time >= 90.1 && time < 105.1;
        const isBreakdown = time >= 105.1 && time < 110.7;
        const isFinalChorus = time >= 110.7 && time < 118.0;

        // Dramatic breakdown & laugh pause (105.1s - 110.7s)
        if (isBreakdown) {
            // Single accent hit at start of breakdown, then silence during the laugh before final drop
            if (Math.abs(time - 105.1) < eighthDur * 0.6) {
                pushNote(time, 0);
                pushNote(time, 3);
            }
            continue;
        }

        // Crisp climax ending cross-chord right on "adore!" (~118.2s)
        if (time >= 118.0) {
            if (!finalChordPlaced) {
                pushNote(time, 0);
                pushNote(time, 3);
                finalChordPlaced = true;
            }
            break;
        }

        // High-energy drum/synth build fills right before drops
        if (isPreDropFill) {
            if (difficulty === "easy" && !isQuarter) continue;
            if (difficulty === "normal" && !isQuarter && eighthInBar < 4) continue;
            preferLeft = !preferLeft;
            pushNote(time, preferLeft ? pickLeft() : pickRight());
            continue;
        }

        let spawnChance = 0;
        if (difficulty === "easy") {
            if (!isQuarter) continue;
            if (isFinalChorus) spawnChance = isDownbeat || isBackbeat ? 0.96 : 0.65;
            else if (isChorus) spawnChance = isDownbeat || isBackbeat ? 0.92 : 0.55;
            else if (isPreChorus || isBridge) spawnChance = isDownbeat || isBackbeat ? 0.85 : 0.4;
            else if (isIntroRap) spawnChance = isDownbeat || isBackbeat ? 0.82 : 0.3;
            else spawnChance = isDownbeat || isBackbeat ? 0.78 : 0.3;
        } else if (difficulty === "normal") {
            if (isFinalChorus) {
                spawnChance = isQuarter ? 0.98 : eighthInBar === 3 || eighthInBar === 7 ? 0.65 : 0.25;
            } else if (isChorus) {
                spawnChance = isQuarter ? 0.95 : eighthInBar === 3 || eighthInBar === 7 ? 0.52 : 0.18;
            } else if (isPreChorus || isBridge) {
                spawnChance = isQuarter ? 0.88 : eighthInBar === 3 || eighthInBar === 7 ? 0.42 : 0.1;
            } else if (isIntroRap) {
                spawnChance = isQuarter ? 0.86 : eighthInBar === 3 || eighthInBar === 7 ? 0.48 : 0.08;
            } else {
                spawnChance = isQuarter ? 0.82 : eighthInBar === 3 || eighthInBar === 7 ? 0.34 : 0.06;
            }
        } else {
            // Hard: punchy 8th-note dance-pop runs & heavy chorus syncopation
            if (isFinalChorus) {
                spawnChance = isQuarter ? 0.99 : 0.72;
            } else if (isChorus) {
                spawnChance = isQuarter ? 0.97 : 0.6;
            } else if (isPreChorus || isBridge) {
                spawnChance = isQuarter ? 0.92 : 0.46;
            } else if (isIntroRap) {
                spawnChance = isQuarter ? 0.9 : 0.45;
            } else {
                spawnChance = isQuarter ? 0.88 : 0.38;
            }
        }

        if (rng() > spawnChance) continue;

        // Cross-hand simultaneous chords on strong dance-pop accents (NEVER same-side!)
        const isHighEnergy = isChorus || isFinalChorus;
        const chordChance =
            difficulty === "easy"
                ? isHighEnergy && isDownbeat
                    ? 0.32
                    : 0.0
                : difficulty === "normal"
                ? isHighEnergy && isDownbeat
                    ? 0.55
                    : isHighEnergy && isBackbeat
                    ? 0.25
                    : isDownbeat && (isIntroRap || isBridge)
                    ? 0.22
                    : 0.0
                : isFinalChorus && isQuarter
                ? 0.42
                : isChorus && isDownbeat
                ? 0.7
                : isChorus && isBackbeat
                ? 0.35
                : isDownbeat && (isIntroRap || isPreChorus || isBridge)
                ? 0.32
                : 0.0;

        if (rng() < chordChance) {
            pushNote(time, pickLeft());
            pushNote(time, pickRight());
        } else {
            if (rng() < 0.75) preferLeft = !preferLeft;
            pushNote(time, preferLeft ? pickLeft() : pickRight());
        }
    }

    return {
        notes,
        raids,
        totalDuration: Math.max(duration + 2.0, 120.5),
    };
}

export function generateChart(
    song: SongInfo,
    difficulty: Difficulty,
    actualDurationSec: number
): GeneratedChart {
    if (song.audioTrack === "seijaku") {
        return generateSeijakuChart(song, difficulty, actualDurationSec);
    }
    if (song.audioTrack === "packC") {
        return generatePackCChart(song, difficulty, actualDurationSec);
    }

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
