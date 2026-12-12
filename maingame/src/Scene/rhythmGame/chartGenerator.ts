import type { Difficulty, SongInfo } from "../rhythmSelect/songs.ts";
import type { SongAudioAnalysis } from "./audioAnalyzer.ts";
import { compileAudioSyncedNotes } from "./audioSyncedChart.ts";

export type HoldCurveKind = "straight" | "diagonal" | "curve";

export interface ChartNote {
    id: number;
    time: number; // seconds from song start
    lane: 0 | 1 | 2 | 3;
    duration?: number; // > 0 for hold notes (Expert)
    endLane?: 0 | 1 | 2 | 3; // destination lane for diagonal/curved holds (stays on same rod side)
    curveKind?: HoldCurveKind;
    curvePeakLane?: number; // midpoint lane for curved holds (e.g. 0 -> 1 -> 0)
    hit: boolean;
    missed: boolean;
    suppressed: boolean;
    holding?: boolean;
    holdCompleted?: boolean;
    holdBroken?: boolean;
    holdTicksAwarded?: number;
    holdLostSince?: number;
    headJudgment?: "perfect" | "great" | "good";
}

/**
 * Computes the continuous lane position (0.0 .. 3.0) of a hold note at `songTime`.
 * Used by both the 3D perspective ribbon renderer and the sliding-touch judgment logic.
 */
export function getHoldNoteLaneAt(note: ChartNote, songTime: number): number {
    if (!note.duration || note.duration <= 0) return note.lane;
    const u = Math.max(0, Math.min(1, (songTime - note.time) / note.duration));
    const kind = note.curveKind ?? "straight";
    if (kind === "straight") {
        return note.lane;
    }
    const endLane = note.endLane ?? note.lane;
    if (kind === "diagonal") {
        // Smooth S-curve easing from start lane to end lane
        const ease = u * u * (3 - 2 * u);
        return note.lane + (endLane - note.lane) * ease;
    }
    // "curve": smooth arch / wave from start -> curvePeakLane -> endLane
    const peak = note.curvePeakLane ?? (note.lane < 2 ? (note.lane === 0 ? 1 : 0) : note.lane === 2 ? 3 : 2);
    const base = note.lane + (endLane - note.lane) * u;
    const archOffset = (peak - (note.lane + endLane) * 0.5) * Math.sin(u * Math.PI);
    return Math.max(0, Math.min(3, base + archOffset));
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
    beatOffsetSec?: number;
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

// Experimental Expert tuning presets (change 1 line to instantly switch/revert!):
// - "balanced"  : Balanced Expert (16th accents + CELEBRATION motifs)
// - "ultra"     : Experimental Ultra Euphoric Expert
// - "insane"    : Experimental Insane 16th-note Expert
// - "signature" : Current song-tailored Expert (unique lyric/vibe patterns per song, low repetition, minimal trills!)
const EXPERT_PRESET: "balanced" | "ultra" | "insane" | "signature" = "signature";

interface ExpertMusicalConfig {
    style: "seijaku" | "unmei" | "canvas" | "tokoyo" | "geometric" | "river" | "carnival";
    buildupStarts: number[]; // 2-bar (8-beat) pre-chorus acceleration windows (CELEBRATION 0:29-0:33 style)
    chorusMotifStarts: number[]; // recurring 4-bar chorus hook starts (same tactile motif each chorus!)
    quietWindows: [number, number][]; // spacious quiet sections for strong dynamic contrast
    silentWindows?: [number, number][]; // exact silent breaks (e.g. 나만의 Canvas laugh breakdown!)
    soloWindows?: [number, number][]; // dedicated instrumental solo windows (e.g. 静寂の底へ jazz piano solo!)
}

/**
 * Applies our Rhythm Hive / CELEBRATION musical know-how to Easy, Normal, and Hard charts
 * WITHOUT increasing their difficulty or adding hold notes:
 * - Replaces jerky random phrasing in pre-chorus & chorus hooks with clean melodic staircases & recurring motifs
 * - Preserves exact Easy / Normal / Hard note density & approachability
 */
function polishLowerDifficultyChart(
    notes: ChartNote[],
    difficulty: "easy" | "normal" | "hard",
    beatDur: number,
    maxEndTime: number,
    musicalConfig: ExpertMusicalConfig
): ChartNote[] {
    const eighth = beatDur / 2;
    let polished = [...notes];

    // 1. Clean recurring 4-bar Chorus Motif scaled to Easy / Normal / Hard (NO hold notes!)
    for (const startT of musicalConfig.chorusMotifStarts) {
        const endT = startT + 16 * beatDur;
        if (endT >= maxEndTime - 0.5) continue;

        const motif: ChartNote[] = [];
        const addTap = (t: number, lane: 0 | 1 | 2 | 3): void => {
            motif.push({ id: 0, time: t, lane, hit: false, missed: false, suppressed: false });
        };
        const addChord = (t: number, l1: 0 | 1 | 2 | 3, l2: 0 | 1 | 2 | 3): void => {
            addTap(t, l1);
            addTap(t, l2);
        };

        if (difficulty === "easy") {
            // Easy: Relaxed, super-readable quarter/half-note melodic wave + beat-1 accent
            const seq: [number, 0 | 1 | 2 | 3][] = [
                [0, 0], [2, 2], [3, 3],
                [4, 2], [5, 1], [6, 0],
                [8, 1], [10, 3], [11, 2],
                [12, 0], [13, 1], [14, 2], [15, 3],
            ];
            for (const [b, l] of seq) addTap(startT + b * beatDur, l);
            addTap(startT + 0 * beatDur, 3); // gentle opening chord (0+3)
            addTap(startT + 8 * beatDur, 2); // gentle midpoint accent (1+2)
        } else if (difficulty === "normal") {
            // Normal: Bouncy vocal-rhythm quarter + occasional 8th staircases + beat-1 cross chords
            addChord(startT + 0 * beatDur, 0, 3);
            addTap(startT + 1 * beatDur, 1);
            addTap(startT + 2 * beatDur, 2);
            addTap(startT + 2.5 * beatDur, 3);
            addTap(startT + 3 * beatDur, 2);
            // Bar 2: Smooth 4-note ascending staircase
            addTap(startT + 4 * beatDur, 0);
            addTap(startT + 5 * beatDur, 1);
            addTap(startT + 6 * beatDur, 2);
            addTap(startT + 7 * beatDur, 3);
            // Bar 3: Mirrored vocal bounce + cross chord
            addChord(startT + 8 * beatDur, 1, 2);
            addTap(startT + 9 * beatDur, 3);
            addTap(startT + 10 * beatDur, 1);
            addTap(startT + 10.5 * beatDur, 0);
            addTap(startT + 11 * beatDur, 2);
            // Bar 4: Smooth descending wave -> landing chord
            addTap(startT + 12 * beatDur, 3);
            addTap(startT + 13 * beatDur, 2);
            addTap(startT + 14 * beatDur, 1);
            addChord(startT + 15 * beatDur, 0, 3);
        } else {
            // Hard: Crisp 8th-note melodic staircases, vocal syncopation & punchy cross chords
            addChord(startT + 0 * beatDur, 0, 3);
            addTap(startT + 0.5 * beatDur, 1);
            addTap(startT + 1.0 * beatDur, 2);
            addTap(startT + 1.5 * beatDur, 3);
            addChord(startT + 2.0 * beatDur, 1, 2);
            addTap(startT + 2.5 * beatDur, 0);
            addTap(startT + 3.0 * beatDur, 1);
            addTap(startT + 3.5 * beatDur, 2);
            // Bar 2: Clean 8th-note ascending & descending wave
            const bar2: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3, 2, 1, 0, 2];
            bar2.forEach((l, i) => addTap(startT + 4 * beatDur + i * eighth, l));
            // Bar 3: Mirrored chorus hook
            addChord(startT + 8 * beatDur, 0, 3);
            addTap(startT + 8.5 * beatDur, 2);
            addTap(startT + 9.0 * beatDur, 1);
            addTap(startT + 9.5 * beatDur, 0);
            addChord(startT + 10.0 * beatDur, 1, 2);
            addTap(startT + 10.5 * beatDur, 3);
            addTap(startT + 11.0 * beatDur, 2);
            addTap(startT + 11.5 * beatDur, 1);
            // Bar 4: 8th-note closing wave + landing chord
            const bar4: (0 | 1 | 2 | 3)[] = [3, 2, 1, 0, 1, 2];
            bar4.forEach((l, i) => addTap(startT + 12 * beatDur + i * eighth, l));
            addChord(startT + 15.0 * beatDur, 0, 3);
        }

        polished = replaceWindow(polished, startT, endT - 0.1, motif);
    }

    // 2. Clean 1-bar Pre-Chorus Mini-Buildup right into each Chorus downbeat!
    for (const buildStart of musicalConfig.buildupStarts) {
        const miniStart = buildStart + 4 * beatDur; // final 1 bar (4 beats) before chorus
        const miniEnd = buildStart + 8 * beatDur;
        if (miniEnd >= maxEndTime - 0.5) continue;

        const buildup: ChartNote[] = [];
        const addTap = (t: number, lane: 0 | 1 | 2 | 3): void => {
            buildup.push({ id: 0, time: t, lane, hit: false, missed: false, suppressed: false });
        };

        if (difficulty === "easy") {
            [0, 1, 2, 3].forEach((l, i) => addTap(miniStart + i * beatDur, l as 0 | 1 | 2 | 3));
        } else if (difficulty === "normal") {
            addTap(miniStart + 0 * beatDur, 0);
            addTap(miniStart + 1 * beatDur, 1);
            addTap(miniStart + 2 * beatDur, 2);
            addTap(miniStart + 2.5 * beatDur, 3);
            addTap(miniStart + 3 * beatDur, 2);
            addTap(miniStart + 3.5 * beatDur, 1);
        } else {
            // Hard: Crisp 8th-note ascending/mirror buildup
            const run: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3, 2, 1, 0, 3];
            run.forEach((l, i) => addTap(miniStart + i * eighth, l));
        }

        polished = replaceWindow(polished, miniStart, miniEnd - 0.08, buildup);
    }

    // 3. Respect silent breakdown windows (e.g. 나만의 Canvas laugh pause) cleanly on all difficulties
    if (musicalConfig.silentWindows) {
        for (const [sStart, sEnd] of musicalConfig.silentWindows) {
            polished = replaceWindow(polished, sStart, sEnd, [
                { id: 0, time: sStart, lane: 0, hit: false, missed: false, suppressed: false },
                { id: 0, time: sStart, lane: 3, hit: false, missed: false, suppressed: false },
            ]);
        }
    }

    polished.sort((a, b) => (Math.abs(a.time - b.time) > 0.004 ? a.time - b.time : a.lane - b.lane));
    polished.forEach((n, idx) => {
        n.id = idx + 1;
    });
    return polished;
}

/**
 * Replaces a time range [startT, endT] cleanly with handcrafted musical notes.
 */
function replaceWindow(
    notes: ChartNote[],
    startT: number,
    endT: number,
    replacement: ChartNote[]
): ChartNote[] {
    const kept = notes.filter((n) => {
        const nEnd = n.duration && n.duration > 0 ? n.time + n.duration : n.time;
        return nEnd < startT - 0.14 || n.time > endT + 0.1;
    });
    return [...kept, ...replacement];
}

/**
 * Builds a CELEBRATION 0:29-0:33 style 2-bar (8-beat) pre-chorus buildup:
 * - Bar 1: Bouncy vocal-syllable call-and-response (with clean breathing gaps)
 * - Bar 2: Accelerating 8th -> 16th-note staircase/roll crescendo into an explosive Chorus downbeat chord!
 */
function buildPreChorusBuildup(startT: number, beatDur: number): ChartNote[] {
    const eighth = beatDur / 2;
    const sixteenth = beatDur / 4;
    const out: ChartNote[] = [];
    const addTap = (t: number, lane: 0 | 1 | 2 | 3): void => {
        out.push({ id: 0, time: t, lane, hit: false, missed: false, suppressed: false });
    };

    // Bar 1 (beats 0..3): Crisp 2-phrase vocal syllable bounce ("ta-ta-ta-ta / ta-ta-ta-ta")
    addTap(startT + 0 * eighth, 0);
    addTap(startT + 1 * eighth, 1);
    addTap(startT + 2 * eighth, 2);
    addTap(startT + 3 * eighth, 1);
    // Half-beat breath, then Phrase 2 (beats 2.0 .. 3.5) rising higher
    addTap(startT + 4 * eighth, 3);
    addTap(startT + 5 * eighth, 2);
    addTap(startT + 6 * eighth, 1);
    addTap(startT + 7 * eighth, 2);

    // Bar 2 (beats 4..7): Accelerating crescendo roll!
    addTap(startT + 8 * eighth, 0);
    addTap(startT + 9 * eighth, 2);
    addTap(startT + 10 * eighth, 1);
    addTap(startT + 11 * eighth, 3);

    // Beats 6..7.75: 16th-note accelerating roll & staircase sweeping right into Chorus beat 1!
    const rollStep = beatDur >= 0.42 ? sixteenth : eighth;
    const rollStart = startT + 6 * beatDur;
    const rollEnd = startT + 8 * beatDur - rollStep * 0.6;
    const rollLanes: (0 | 1 | 2 | 3)[] = [1, 2, 1, 2, 0, 1, 2, 3];
    let idx = 0;
    for (let t = rollStart; t < rollEnd; t += rollStep) {
        addTap(t, rollLanes[idx % rollLanes.length]);
        idx++;
    }

    // Explosive Chorus downbeat landing chord (release of tension!)
    const chorusHit = startT + 8 * beatDur;
    addTap(chorusHit, 0);
    addTap(chorusHit, 3);

    return out;
}

/**
 * Builds a recurring 4-bar Chorus motif (CELEBRATION style):
 * Combines symmetrical curved holds (matching sung vowel elongation), melodic 8th/16th staircases,
 * and punchy cross-hand accents so every chorus return feels iconic & deeply satisfying.
 */
function buildChorusMotif(startT: number, beatDur: number): ChartNote[] {
    const eighth = beatDur / 2;
    const out: ChartNote[] = [];
    const addTap = (t: number, lane: 0 | 1 | 2 | 3): void => {
        out.push({ id: 0, time: t, lane, hit: false, missed: false, suppressed: false });
    };
    const addHold = (
        t: number,
        lane: 0 | 1 | 2 | 3,
        duration: number,
        curveKind: HoldCurveKind,
        endLane: 0 | 1 | 2 | 3,
        curvePeakLane?: number
    ): void => {
        out.push({
            id: 0,
            time: t,
            lane,
            duration,
            curveKind,
            endLane,
            curvePeakLane,
            hit: false,
            missed: false,
            suppressed: false,
        });
    };

    // Bar 1 (beats 0..3): Iconic symmetrical outward-to-inward curved dual slide + vocal taps
    addHold(startT + 0 * beatDur, 0, 1.5 * beatDur, "curve", 0, 1);
    addHold(startT + 0 * beatDur, 3, 1.5 * beatDur, "curve", 3, 2);
    addTap(startT + 2.0 * beatDur, 1);
    addTap(startT + 2.5 * beatDur, 2);
    addTap(startT + 3.0 * beatDur, 0);
    addTap(startT + 3.0 * beatDur, 3);
    addTap(startT + 3.5 * beatDur, 2);

    // Bar 2 (beats 4..7): Crisp 16th-note melodic staircase + diagonal vocal hold on left + brisk right-hand groove
    const sixteenth = beatDur / 4;
    const stairStep = beatDur >= 0.42 ? sixteenth : eighth;
    addTap(startT + 4.0 * beatDur, 0);
    addTap(startT + 4.0 * beatDur + 1 * stairStep, 1);
    addTap(startT + 4.0 * beatDur + 2 * stairStep, 2);
    addTap(startT + 4.0 * beatDur + 3 * stairStep, 3);
    addTap(startT + 5.0 * beatDur, 2);
    addTap(startT + 5.0 * beatDur, 0);
    addTap(startT + 5.5 * beatDur, 1);
    addTap(startT + 5.5 * beatDur, 3);
    addHold(startT + 6.0 * beatDur, 0, 1.5 * beatDur, "diagonal", 1);
    addTap(startT + 6.0 * beatDur, 3);
    addTap(startT + 6.5 * beatDur, 2);
    addTap(startT + 7.0 * beatDur, 3);
    addTap(startT + 7.25 * beatDur, 2);
    addTap(startT + 7.5 * beatDur, 3);

    // Bar 3 (beats 8..11): Mirrored 16th-note staircase + right-hand diagonal hold + brisk left-hand groove
    addTap(startT + 8.0 * beatDur, 3);
    addTap(startT + 8.0 * beatDur + 1 * stairStep, 2);
    addTap(startT + 8.0 * beatDur + 2 * stairStep, 1);
    addTap(startT + 8.0 * beatDur + 3 * stairStep, 0);
    addTap(startT + 9.0 * beatDur, 1);
    addTap(startT + 9.0 * beatDur, 3);
    addTap(startT + 9.5 * beatDur, 2);
    addTap(startT + 9.5 * beatDur, 0);
    addHold(startT + 10.0 * beatDur, 3, 1.5 * beatDur, "diagonal", 2);
    addTap(startT + 10.0 * beatDur, 0);
    addTap(startT + 10.5 * beatDur, 1);
    addTap(startT + 11.0 * beatDur, 0);
    addTap(startT + 11.25 * beatDur, 1);
    addTap(startT + 11.5 * beatDur, 0);

    // Bar 4 (beats 12..15): High-energy 16th-note closing wave + double-hand chord accent
    const cadence: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3];
    for (let i = 0; i < cadence.length; i++) {
        const t = startT + 12 * beatDur + i * stairStep;
        if (t < startT + 15.2 * beatDur) {
            addTap(t, cadence[i]);
        }
    }
    addTap(startT + 15.5 * beatDur, 0);
    addTap(startT + 15.5 * beatDur, 3);

    return out;
}

/**
 * Experimental "Ultra Euphoric Expert" generator:
 * Chains handcrafted 2-bar high-speed musical patterns (16th-note wave staircases,
 * L-R-L-R rolls, alternating diagonal-hold handoffs, chord-streams, and dual S-curves)
 * from start to finish with ZERO awkward random teleports.
 * Toggle `EXPERIMENTAL_ULTRA_EXPERT = false` above to revert instantly.
 */
function buildUltraEuphoricExpert(
    notes: ChartNote[],
    beatDur: number,
    maxEndTime: number,
    musicalConfig?: ExpertMusicalConfig
): ChartNote[] {
    const eighth = beatDur / 2;
    const sixteenth = beatDur / 4;
    // Use true 16th notes up to ~135 BPM, and fast 8th/12th-feel on 158 BPM so every track stays humanly exhilarating!
    const fastStep = beatDur >= 0.42 ? sixteenth : eighth;
    const barDur = beatDur * 4;
    const anchor = notes.length > 0 ? notes[0].time : 2.0;

    const out: ChartNote[] = [];
    const addTap = (t: number, lane: 0 | 1 | 2 | 3): void => {
        if (t <= maxEndTime - 0.5) {
            out.push({ id: 0, time: t, lane, hit: false, missed: false, suppressed: false });
        }
    };
    const addChord = (t: number, l1: 0 | 1 | 2 | 3, l2: 0 | 1 | 2 | 3): void => {
        addTap(t, l1);
        addTap(t, l2);
    };
    const addHold = (
        t: number,
        lane: 0 | 1 | 2 | 3,
        duration: number,
        curveKind: HoldCurveKind,
        endLane: 0 | 1 | 2 | 3,
        curvePeakLane?: number
    ): void => {
        if (t + duration <= maxEndTime - 0.4) {
            out.push({
                id: 0,
                time: t,
                lane,
                duration,
                curveKind,
                endLane,
                curvePeakLane,
                hit: false,
                missed: false,
                suppressed: false,
            });
        }
    };

    // 5 high-intensity, ultra-euphoric 2-bar (8-beat) patterns cycled cleanly across the entire song!
    let blockIdx = 0;
    for (let t0 = anchor; t0 < maxEndTime - barDur; t0 += barDur * 2) {
        const pattern = blockIdx % 5;
        blockIdx++;

        if (pattern === 0) {
            // Pattern A: Continuous 16th-note Double-Wave Staircase + Punchy Chord Snaps
            const wave1: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1];
            for (let i = 0; i < wave1.length; i++) {
                const t = t0 + i * fastStep;
                if (t < t0 + 3.2 * beatDur) addTap(t, wave1[i]);
            }
            addChord(t0 + 3.5 * beatDur, 0, 3);
            addChord(t0 + 4.0 * beatDur, 1, 2);

            const wave2: (0 | 1 | 2 | 3)[] = [3, 2, 1, 0, 1, 2, 3, 2, 1, 0, 1, 2];
            for (let i = 0; i < wave2.length; i++) {
                const t = t0 + 4.5 * beatDur + i * fastStep;
                if (t < t0 + 7.4 * beatDur) addTap(t, wave2[i]);
            }
            addChord(t0 + 7.5 * beatDur, 0, 3);
        } else if (pattern === 1) {
            // Pattern B: Alternating Hand-Off Diagonal Holds + Rapid Opposite-Hand 16th/8th Streams!
            // Bar 1: Left holds diagonal 0->1 while Right dances 3-2-3-2-3-2!
            addHold(t0, 0, 3.0 * beatDur, "diagonal", 1);
            for (let i = 0; i < 6; i++) {
                addTap(t0 + i * eighth, i % 2 === 0 ? 3 : 2);
            }
            addTap(t0 + 3.25 * beatDur, 3);
            addTap(t0 + 3.5 * beatDur, 2);
            addTap(t0 + 3.75 * beatDur, 3);

            // Bar 2: Seamless hand-off -> Right holds diagonal 3->2 while Left dances 0-1-0-1-0-1!
            addHold(t0 + 4.0 * beatDur, 3, 3.0 * beatDur, "diagonal", 2);
            for (let i = 0; i < 6; i++) {
                addTap(t0 + 4.0 * beatDur + i * eighth, i % 2 === 0 ? 0 : 1);
            }
            addTap(t0 + 7.25 * beatDur, 0);
            addTap(t0 + 7.5 * beatDur, 1);
            addTap(t0 + 7.75 * beatDur, 0);
        } else if (pattern === 2) {
            // Pattern C: Locked L-R-L-R Drum-Roll Trills + Outward/Inward Chord Explosions
            addChord(t0, 0, 3);
            const roll1: (0 | 1 | 2 | 3)[] = [1, 2, 1, 2, 1, 2, 1, 2];
            for (let i = 0; i < roll1.length; i++) {
                const t = t0 + 0.5 * beatDur + i * fastStep;
                if (t < t0 + 2.8 * beatDur) addTap(t, roll1[i]);
            }
            addChord(t0 + 3.0 * beatDur, 0, 2);
            addChord(t0 + 3.5 * beatDur, 1, 3);

            const roll2: (0 | 1 | 2 | 3)[] = [0, 3, 0, 3, 1, 2, 1, 2, 0, 1, 2, 3];
            for (let i = 0; i < roll2.length; i++) {
                const t = t0 + 4.0 * beatDur + i * fastStep;
                if (t < t0 + 7.4 * beatDur) addTap(t, roll2[i]);
            }
            addChord(t0 + 7.5 * beatDur, 0, 3);
        } else if (pattern === 3) {
            // Pattern D: Rhythm Hive Chord-Stream Cascade (Alternating Chords & 16th-Note Runs)
            addChord(t0 + 0.0 * beatDur, 0, 2);
            addTap(t0 + 0.5 * beatDur, 1);
            addTap(t0 + 0.75 * beatDur, 3);
            addChord(t0 + 1.0 * beatDur, 1, 3);
            addTap(t0 + 1.5 * beatDur, 2);
            addTap(t0 + 1.75 * beatDur, 0);
            addChord(t0 + 2.0 * beatDur, 0, 3);
            addTap(t0 + 2.5 * beatDur, 1);
            addTap(t0 + 2.75 * beatDur, 2);
            addChord(t0 + 3.0 * beatDur, 1, 2);
            addTap(t0 + 3.5 * beatDur, 0);
            addTap(t0 + 3.75 * beatDur, 3);

            // Bar 2: Crisp mirrored 4-note staircases back-to-back
            const stairs: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3, 3, 2, 1, 0, 0, 1, 2, 3];
            for (let i = 0; i < stairs.length; i++) {
                const t = t0 + 4.0 * beatDur + i * fastStep;
                if (t < t0 + 7.4 * beatDur) addTap(t, stairs[i]);
            }
            addChord(t0 + 7.5 * beatDur, 0, 3);
        } else {
            // Pattern E: Symmetrical Dual S-Curve Hold -> Instant High-Speed Wave Burst!
            addHold(t0 + 0.0 * beatDur, 0, 2.0 * beatDur, "curve", 0, 1);
            addHold(t0 + 0.0 * beatDur, 3, 2.0 * beatDur, "curve", 3, 2);
            addChord(t0 + 2.5 * beatDur, 1, 2);
            addTap(t0 + 3.0 * beatDur, 0);
            addTap(t0 + 3.25 * beatDur, 1);
            addTap(t0 + 3.5 * beatDur, 2);
            addTap(t0 + 3.75 * beatDur, 3);

            // Bar 2: Inverted dual diagonal slide + rapid closing cascade
            addHold(t0 + 4.0 * beatDur, 1, 1.5 * beatDur, "diagonal", 0);
            addHold(t0 + 4.0 * beatDur, 2, 1.5 * beatDur, "diagonal", 3);
            const burst: (0 | 1 | 2 | 3)[] = [0, 2, 1, 3, 2, 0, 3, 1];
            for (let i = 0; i < burst.length; i++) {
                const t = t0 + 5.75 * beatDur + i * fastStep;
                if (t < t0 + 7.75 * beatDur) addTap(t, burst[i]);
            }
        }
    }

    // Layer song-specific CELEBRATION-style pre-chorus buildups & iconic chorus motifs on top!
    let polished = out;
    if (musicalConfig) {
        for (const chorusStart of musicalConfig.chorusMotifStarts) {
            const motifEnd = chorusStart + 16 * beatDur;
            if (motifEnd < maxEndTime - 0.5) {
                polished = replaceWindow(
                    polished,
                    chorusStart,
                    motifEnd - 0.08,
                    buildChorusMotif(chorusStart, beatDur)
                );
            }
        }
        for (const buildStart of musicalConfig.buildupStarts) {
            const buildEnd = buildStart + 8 * beatDur;
            if (buildEnd < maxEndTime - 0.5) {
                polished = replaceWindow(
                    polished,
                    buildStart,
                    buildEnd + 0.04,
                    buildPreChorusBuildup(buildStart, beatDur)
                );
            }
        }
    }

    // Final climax landing chord
    const finalT = Math.min(maxEndTime - 0.35, anchor + Math.floor((maxEndTime - anchor - 0.4) / beatDur) * beatDur);
    if (finalT > anchor + 4) {
        polished.push(
            { id: 0, time: finalT, lane: 0, hit: false, missed: false, suppressed: false },
            { id: 0, time: finalT, lane: 3, hit: false, missed: false, suppressed: false }
        );
    }

    polished.sort((a, b) => (Math.abs(a.time - b.time) > 0.004 ? a.time - b.time : a.lane - b.lane));
    const deduped: ChartNote[] = [];
    for (const n of polished) {
        const prev = deduped[deduped.length - 1];
        if (prev && Math.abs(prev.time - n.time) < 0.02 && prev.lane === n.lane) {
            continue;
        }
        deduped.push(n);
    }
    deduped.forEach((n, idx) => {
        n.id = idx + 1;
    });
    return deduped;
}

/**
 * Experimental "Insane Euphoric Expert" generator (EXPERT_PRESET = "insane"):
 * Maximum-intensity, nonstop flowing 16th-note streams, chord-stairs (同時押し混じり16分階段),
 * 16th-note opposite-hand hold handoffs, and symmetrical butterfly chord streams.
 * Zero awkward random teleports — 100% readable, high-speed euphoric mastery!
 * Set `EXPERT_PRESET = "ultra"` or `"balanced"` above to revert instantly.
 */
function buildInsaneEuphoricExpert(
    notes: ChartNote[],
    beatDur: number,
    maxEndTime: number,
    musicalConfig?: ExpertMusicalConfig
): ChartNote[] {
    const eighth = beatDur / 2;
    const sixteenth = beatDur / 4;
    // True 16th-note streams on every track (and crisp 12th/16th feel even at 158 BPM)
    const fastStep = beatDur >= 0.36 ? sixteenth : eighth;
    const barDur = beatDur * 4;
    const anchor = notes.length > 0 ? notes[0].time : 2.0;

    const out: ChartNote[] = [];
    const addTap = (t: number, lane: 0 | 1 | 2 | 3): void => {
        if (t <= maxEndTime - 0.45) {
            out.push({ id: 0, time: t, lane, hit: false, missed: false, suppressed: false });
        }
    };
    const addChord = (t: number, l1: 0 | 1 | 2 | 3, l2: 0 | 1 | 2 | 3): void => {
        addTap(t, l1);
        addTap(t, l2);
    };
    const addHold = (
        t: number,
        lane: 0 | 1 | 2 | 3,
        duration: number,
        curveKind: HoldCurveKind,
        endLane: 0 | 1 | 2 | 3,
        curvePeakLane?: number
    ): void => {
        if (t + duration <= maxEndTime - 0.4) {
            out.push({
                id: 0,
                time: t,
                lane,
                duration,
                curveKind,
                endLane,
                curvePeakLane,
                hit: false,
                missed: false,
                suppressed: false,
            });
        }
    };

    let blockIdx = 0;
    for (let t0 = anchor; t0 < maxEndTime - barDur; t0 += barDur * 2) {
        const pattern = blockIdx % 5;
        blockIdx++;

        if (pattern === 0) {
            // Pattern A: Nonstop 16-Hit Chord-Wave Staircase (16分往復階段 + 裏表に同時押しアクセント)
            const wave: (0 | 1 | 2 | 3)[] = [
                0, 1, 2, 3, 2, 1, 0, 1,
                2, 3, 2, 1, 0, 1, 2, 3,
                3, 2, 1, 0, 1, 2, 3, 2,
                1, 0, 1, 2, 3, 2, 1, 0,
            ];
            for (let i = 0; i < wave.length; i++) {
                const t = t0 + i * fastStep;
                if (t >= t0 + 8 * beatDur - fastStep * 0.5) break;
                const lane = wave[i];
                addTap(t, lane);
                // Add crisp cross-hand chord accent every 4th 16th (every beat!)
                if (i % 4 === 0) {
                    const opp: 0 | 1 | 2 | 3 = lane < 2 ? (lane === 0 ? 3 : 2) : lane === 3 ? 0 : 1;
                    addTap(t, opp);
                }
            }
        } else if (pattern === 1) {
            // Pattern B: Zero-Gap 16th-Note Opposite-Hand Hold Handoffs (片手S字長押し + 反対側16分連打の即交代!)
            // Bar 1: Left holds S-curve (0->1->0) for 3.5 beats while Right fires crisp 16th-note 3-2-3-2...!
            addHold(t0, 0, 3.5 * beatDur, "curve", 0, 1);
            for (let i = 0; i < 14; i++) {
                const t = t0 + i * fastStep;
                if (t >= t0 + 3.6 * beatDur) break;
                addTap(t, i % 2 === 0 ? 3 : 2);
            }
            addChord(t0 + 3.75 * beatDur, 1, 2);

            // Bar 2: Instant handoff -> Right holds S-curve (3->2->3) while Left fires 16th-note 0-1-0-1...!
            addHold(t0 + 4.0 * beatDur, 3, 3.5 * beatDur, "curve", 3, 2);
            for (let i = 0; i < 14; i++) {
                const t = t0 + 4.0 * beatDur + i * fastStep;
                if (t >= t0 + 7.6 * beatDur) break;
                addTap(t, i % 2 === 0 ? 0 : 1);
            }
            addChord(t0 + 7.75 * beatDur, 0, 3);
        } else if (pattern === 2) {
            // Pattern C: Symmetrical Butterfly Chord-Stream -> Blazing 16th-Note Locked L-R-L-R Roll!
            // Bar 1: Fast 8th-note alternating chords (0+3 -> 1+2 -> 0+2 -> 1+3 -> 0+3 -> 1+2 -> 0+3 -> 1+2)
            const chords: [0 | 1 | 2 | 3, 0 | 1 | 2 | 3][] = [
                [0, 3], [1, 2], [0, 2], [1, 3],
                [0, 3], [1, 2], [0, 3], [1, 2],
            ];
            for (let i = 0; i < chords.length; i++) {
                const t = t0 + i * eighth;
                addChord(t, chords[i][0], chords[i][1]);
                // Slip in a 16th-note connecting tap between chords on beats 1 & 3
                if (i % 2 === 1 && fastStep < eighth) {
                    addTap(t + fastStep, i % 4 === 1 ? 0 : 3);
                }
            }
            // Bar 2: Uninterrupted 16-hit L-R-L-R shifting trill (1-2 -> 0-3 -> 1-2 -> 0-1-2-3)
            const roll: (0 | 1 | 2 | 3)[] = [
                1, 2, 1, 2, 0, 3, 0, 3,
                1, 2, 1, 2, 0, 1, 2, 3,
            ];
            for (let i = 0; i < roll.length; i++) {
                const t = t0 + 4.0 * beatDur + i * fastStep;
                if (t >= t0 + 8.0 * beatDur - fastStep * 0.5) break;
                addTap(t, roll[i]);
            }
        } else if (pattern === 3) {
            // Pattern D: Relentless 16th-Note Cross-Chord Cascade (同時押しと16分階段が途切れず交差!)
            for (let beat = 0; beat < 8; beat++) {
                const bt = t0 + beat * beatDur;
                if (beat % 2 === 0) {
                    addChord(bt, 0, 2);
                    addTap(bt + fastStep, 1);
                    addTap(bt + 2 * fastStep, 3);
                    addTap(bt + 3 * fastStep, 2);
                } else {
                    addChord(bt, 1, 3);
                    addTap(bt + fastStep, 2);
                    addTap(bt + 2 * fastStep, 0);
                    addTap(bt + 3 * fastStep, 1);
                }
            }
        } else {
            // Pattern E: Rapid Dual-Hand Diagonal Slides + Explosive 16th-Note Double-Stair Finale
            addHold(t0 + 0.0 * beatDur, 0, 1.5 * beatDur, "diagonal", 1);
            addHold(t0 + 0.0 * beatDur, 3, 1.5 * beatDur, "diagonal", 2);
            addChord(t0 + 1.75 * beatDur, 0, 3);
            addHold(t0 + 2.0 * beatDur, 1, 1.5 * beatDur, "diagonal", 0);
            addHold(t0 + 2.0 * beatDur, 2, 1.5 * beatDur, "diagonal", 3);
            addChord(t0 + 3.75 * beatDur, 1, 2);

            // Bar 2: 16-hit high-speed cascading wave with chord punches every 4th note
            const cascade: (0 | 1 | 2 | 3)[] = [
                0, 1, 2, 3, 3, 2, 1, 0,
                0, 2, 1, 3, 2, 1, 0, 3,
            ];
            for (let i = 0; i < cascade.length; i++) {
                const t = t0 + 4.0 * beatDur + i * fastStep;
                if (t >= t0 + 8.0 * beatDur - fastStep * 0.5) break;
                addTap(t, cascade[i]);
                if (i === 0 || i === 4 || i === 8 || i === 12) {
                    const opp: 0 | 1 | 2 | 3 = cascade[i] < 2 ? 3 : 0;
                    addTap(t, opp);
                }
            }
        }
    }

    // Layer song-specific CELEBRATION-style pre-chorus buildups & chorus motifs on top
    let polished = out;
    if (musicalConfig) {
        for (const chorusStart of musicalConfig.chorusMotifStarts) {
            const motifEnd = chorusStart + 16 * beatDur;
            if (motifEnd < maxEndTime - 0.5) {
                polished = replaceWindow(
                    polished,
                    chorusStart,
                    motifEnd - 0.08,
                    buildChorusMotif(chorusStart, beatDur)
                );
            }
        }
        for (const buildStart of musicalConfig.buildupStarts) {
            const buildEnd = buildStart + 8 * beatDur;
            if (buildEnd < maxEndTime - 0.5) {
                polished = replaceWindow(
                    polished,
                    buildStart,
                    buildEnd + 0.04,
                    buildPreChorusBuildup(buildStart, beatDur)
                );
            }
        }
    }

    // Final climax chord
    const finalT = Math.min(maxEndTime - 0.35, anchor + Math.floor((maxEndTime - anchor - 0.4) / beatDur) * beatDur);
    if (finalT > anchor + 4) {
        polished.push(
            { id: 0, time: finalT, lane: 0, hit: false, missed: false, suppressed: false },
            { id: 0, time: finalT, lane: 3, hit: false, missed: false, suppressed: false }
        );
    }

    polished.sort((a, b) => (Math.abs(a.time - b.time) > 0.004 ? a.time - b.time : a.lane - b.lane));
    const deduped: ChartNote[] = [];
    for (const n of polished) {
        const prev = deduped[deduped.length - 1];
        if (prev && Math.abs(prev.time - n.time) < 0.02 && prev.lane === n.lane) {
            continue;
        }
        deduped.push(n);
    }
    deduped.forEach((n, idx) => {
        n.id = idx + 1;
    });
    return deduped;
}

/**
 * Song-tailored "Signature Expert" generator (EXPERT_PRESET = "signature"):
 * - High difficulty & constant flow WITHOUT monotonous pattern recycling or excessive L-R trills
 * - Distinct musical vocabulary per song inspired by its lyrics, melody & instrumentation:
 *   - "seijaku"   : Sinking deep-sea descending waves, funky city-pop syncopated chord stabs, jazz piano waterfalls
 *   - "canvas"    : Bold brushstroke diagonal/curved holds, swaggering K-pop rap gallops, runway chord snaps
 *   - "geometric" : Mirrored diamond/hourglass patterns, interlocking geometric ripple steps, symmetrical tide holds
 *   - "river"     : Flowing S-curve currents & breezy melodic cascades
 *   - "carnival"  : Syncopated festival chord-jumps & samba-style gallop bursts
 * Set `EXPERT_PRESET = "insane" | "ultra" | "balanced"` above to revert instantly.
 */
function buildSignatureExpert(
    notes: ChartNote[],
    beatDur: number,
    maxEndTime: number,
    rng: () => number,
    musicalConfig?: ExpertMusicalConfig
): ChartNote[] {
    const eighth = beatDur / 2;
    const sixteenth = beatDur / 4;
    const fast = beatDur >= 0.36 ? sixteenth : eighth;
    const barDur = beatDur * 4;
    const anchor = notes.length > 0 ? notes[0].time : 2.0;
    const style = musicalConfig?.style ?? "carnival";

    const out: ChartNote[] = [];
    const addTap = (t: number, lane: 0 | 1 | 2 | 3): void => {
        if (t <= maxEndTime - 0.45) {
            out.push({ id: 0, time: t, lane, hit: false, missed: false, suppressed: false });
        }
    };
    const addChord = (t: number, l1: 0 | 1 | 2 | 3, l2: 0 | 1 | 2 | 3): void => {
        addTap(t, l1);
        addTap(t, l2);
    };
    const addHold = (
        t: number,
        lane: 0 | 1 | 2 | 3,
        duration: number,
        curveKind: HoldCurveKind,
        endLane: 0 | 1 | 2 | 3,
        curvePeakLane?: number
    ): void => {
        if (t + duration <= maxEndTime - 0.4) {
            out.push({
                id: 0,
                time: t,
                lane,
                duration,
                curveKind,
                endLane,
                curvePeakLane,
                hit: false,
                missed: false,
                suppressed: false,
            });
        }
    };

    type BlockBuilder = (t0: number) => void;

    // ---- Shared High-Craft Musical Building Blocks (NO monotonous L-R trills!) ----

    // 1. Sinking Deep-Sea Wave (3->2->1->0 cascading descent + floating bubble hold — strictly clamped to beat bounds!)
    const bSinkingWave: BlockBuilder = (t0) => {
        const desc: (0 | 1 | 2 | 3)[] = [3, 2, 1, 0, 2, 1, 0];
        desc.forEach((l, i) => {
            const t = t0 + i * fast;
            if (t < t0 + 1.85 * beatDur) addTap(t, l);
        });
        addHold(t0 + 2.0 * beatDur, 0, 1.5 * beatDur, "curve", 0, 1);
        addTap(t0 + 2.0 * beatDur, 3);
        addTap(t0 + 2.5 * beatDur, 2);
        addTap(t0 + 3.0 * beatDur, 3);
        addTap(t0 + 3.5 * beatDur, 2);
        // Bar 2: Rising bubble shimmer (0->1->2->3) + soft chord landing
        const asc: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3, 1, 2, 3];
        asc.forEach((l, i) => {
            const t = t0 + 4.0 * beatDur + i * fast;
            if (t < t0 + 5.85 * beatDur) addTap(t, l);
        });
        addHold(t0 + 6.0 * beatDur, 3, 1.5 * beatDur, "curve", 3, 2);
        addTap(t0 + 6.0 * beatDur, 0);
        addTap(t0 + 6.75 * beatDur, 1);
        addTap(t0 + 7.25 * beatDur, 0);
        addTap(t0 + 7.5 * beatDur, 1);
    };

    // 2. City-Pop Guitar Syncopation (funky dotted 16th chord stabs + melodic fills)
    const bCityPopFunk: BlockBuilder = (t0) => {
        // Offbeat syncopated stabs (0.0, 0.75, 1.5, 2.0, 2.75, 3.5)
        addChord(t0 + 0.0 * beatDur, 0, 2);
        addTap(t0 + 0.5 * beatDur, 1);
        addChord(t0 + 0.75 * beatDur, 1, 3);
        addTap(t0 + 1.25 * beatDur, 2);
        addChord(t0 + 1.5 * beatDur, 0, 3);
        addTap(t0 + 2.0 * beatDur, 1);
        addTap(t0 + 2.25 * beatDur, 2);
        addChord(t0 + 2.75 * beatDur, 0, 2);
        addTap(t0 + 3.25 * beatDur, 3);
        addChord(t0 + 3.5 * beatDur, 1, 3);
        // Bar 2: Funky bass-walk + descending 16th-note fill
        addHold(t0 + 4.0 * beatDur, 1, 1.25 * beatDur, "diagonal", 0);
        addTap(t0 + 4.0 * beatDur, 3);
        addTap(t0 + 4.75 * beatDur, 2);
        addTap(t0 + 5.25 * beatDur, 3);
        addChord(t0 + 5.5 * beatDur, 1, 2);
        const fill: (0 | 1 | 2 | 3)[] = [3, 2, 1, 0, 1, 2, 3];
        fill.forEach((l, i) => addTap(t0 + 6.0 * beatDur + i * fast, l));
    };

    // 3. Jazz Piano Waterfall (sparkling 16th-note arpeggio streams across all 4 lanes)
    const bJazzPianoWaterfall: BlockBuilder = (t0) => {
        const arp1: (0 | 1 | 2 | 3)[] = [0, 2, 1, 3, 2, 0, 1, 2, 3, 1, 2, 0, 1, 3, 2, 1];
        for (let i = 0; i < arp1.length; i++) {
            const t = t0 + i * fast;
            if (t >= t0 + 3.8 * beatDur) break;
            addTap(t, arp1[i]);
            if (i === 0 || i === 8) addTap(t, arp1[i] < 2 ? 3 : 0);
        }
        const arp2: (0 | 1 | 2 | 3)[] = [3, 1, 2, 0, 1, 3, 2, 1, 0, 2, 3, 1, 2, 0, 1, 3];
        for (let i = 0; i < arp2.length; i++) {
            const t = t0 + 4.0 * beatDur + i * fast;
            if (t >= t0 + 7.8 * beatDur) break;
            addTap(t, arp2[i]);
            if (i === 0 || i === 8) addTap(t, arp2[i] < 2 ? 2 : 1);
        }
    };

    // 4. Canvas Brushstrokes (sweeping diagonal holds painted across left & right like brush arcs!)
    const bCanvasBrushstrokes: BlockBuilder = (t0) => {
        // Bold left->right painted strokes
        addHold(t0 + 0.0 * beatDur, 0, 1.25 * beatDur, "diagonal", 1);
        addTap(t0 + 0.0 * beatDur, 3);
        addTap(t0 + 0.5 * beatDur, 2);
        addTap(t0 + 1.0 * beatDur, 3);
        addHold(t0 + 1.5 * beatDur, 2, 1.25 * beatDur, "diagonal", 3);
        addTap(t0 + 1.5 * beatDur, 0);
        addTap(t0 + 2.0 * beatDur, 1);
        addTap(t0 + 2.5 * beatDur, 0);
        addChord(t0 + 3.0 * beatDur, 1, 2);
        addTap(t0 + 3.5 * beatDur, 0);
        addTap(t0 + 3.75 * beatDur, 3);
        // Bar 2: Symmetrical wide-arc dual brushstroke + crisp flick-like finish
        addHold(t0 + 4.0 * beatDur, 1, 1.5 * beatDur, "diagonal", 0);
        addHold(t0 + 4.0 * beatDur, 2, 1.5 * beatDur, "diagonal", 3);
        const finish: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3, 2, 1];
        finish.forEach((l, i) => addTap(t0 + 6.0 * beatDur + i * fast, l));
        addChord(t0 + 7.5 * beatDur, 0, 3);
    };

    // 5. K-Pop / Rock Gallops (swaggering "ta-ta-TA!" bursts, strictly non-overlapping even at 183 BPM!)
    const bRapGallops: BlockBuilder = (t0) => {
        if (fast >= eighth * 0.9) {
            // High-BPM (174-183 BPM): clean 2-beat gallop phrases with breathing space & zero vertical jacks!
            const highBpmPhrases: [number, (0 | 1 | 2 | 3)[], [0 | 1 | 2 | 3, 0 | 1 | 2 | 3]][] = [
                [0.0, [0, 1], [3, 0]],
                [2.0, [3, 2], [0, 3]],
                [4.0, [1, 2], [0, 3]],
                [6.0, [2, 1], [0, 3]],
            ];
            for (const [bOff, run, land] of highBpmPhrases) {
                const base = t0 + bOff * beatDur;
                run.forEach((l, idx) => addTap(base + idx * eighth, l));
                addChord(base + run.length * eighth, land[0], land[1]);
            }
            return;
        }
        // 120-128 BPM: 16th-16th-8th swagger bursts with zero same-lane jacks
        const gallops: [number, (0 | 1 | 2 | 3)[], [0 | 1 | 2 | 3, 0 | 1 | 2 | 3]][] = [
            [0.0, [0, 1], [2, 0]],
            [1.0, [3, 2], [1, 3]],
            [2.0, [1, 2], [0, 3]],
            [3.0, [2, 1], [0, 3]],
            [4.0, [0, 1, 2], [3, 0]],
            [5.25, [3, 2, 1], [0, 3]],
            [6.5, [0, 1, 2], [3, 1]],
        ];
        for (const [bOff, run, land] of gallops) {
            const base = t0 + bOff * beatDur;
            run.forEach((l, idx) => addTap(base + idx * fast, l));
            addChord(base + run.length * fast, land[0], land[1]);
        }
    };

    // 6. Runway Strut Chords (stylish diagonal chord walk + clean non-overlapping turn)
    const bRunwayChords: BlockBuilder = (t0) => {
        const walk: [number, 0 | 1 | 2 | 3, 0 | 1 | 2 | 3][] = [
            [0.0, 0, 3], [0.5, 1, 2], [1.0, 0, 2], [1.5, 1, 3],
            [2.0, 0, 3], [2.75, 1, 2], [3.25, 0, 3],
        ];
        for (const [bOff, l1, l2] of walk) addChord(t0 + bOff * beatDur, l1, l2);
        // Bar 2: Sharp runway turn (3->2->1->0) clamped cleanly before hold
        [3, 2, 1, 0].forEach((l, i) => {
            const t = t0 + 4.0 * beatDur + i * fast;
            if (t < t0 + 4.9 * beatDur) addTap(t, l as 0 | 1 | 2 | 3);
        });
        addHold(t0 + 5.0 * beatDur, 0, 1.5 * beatDur, "curve", 0, 1);
        addTap(t0 + 5.25 * beatDur, 3);
        addTap(t0 + 5.75 * beatDur, 2);
        addTap(t0 + 6.25 * beatDur, 3);
        [0, 1, 2, 3].forEach((l, i) => {
            const t = t0 + 6.75 * beatDur + i * fast;
            if (t < t0 + 7.9 * beatDur) addTap(t, l as 0 | 1 | 2 | 3);
        });
    };

    // 7. Geometric Diamond Symmetry (mirrored geometric diamond & hourglass shapes, zero vertical jacks!)
    const bGeometricDiamond: BlockBuilder = (t0) => {
        // Expanding & contracting diamond chords: inner -> outer -> inner -> cross
        addChord(t0 + 0.0 * beatDur, 1, 2);
        addTap(t0 + 0.5 * beatDur, 0);
        addTap(t0 + 0.75 * beatDur, 3);
        addChord(t0 + 1.0 * beatDur, 0, 3);
        addTap(t0 + 1.5 * beatDur, 1);
        addTap(t0 + 1.75 * beatDur, 2);
        // Hourglass symmetrical dual S-curve
        addHold(t0 + 2.0 * beatDur, 0, 1.75 * beatDur, "curve", 0, 1);
        addHold(t0 + 2.0 * beatDur, 3, 1.75 * beatDur, "curve", 3, 2);
        // Bar 2: Clean smooth wave ripples without vertical same-lane doubles
        const ripples: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1];
        ripples.forEach((l, i) => {
            const t = t0 + 4.0 * beatDur + i * fast;
            if (t < t0 + 7.4 * beatDur) addTap(t, l);
        });
        addChord(t0 + 7.5 * beatDur, 0, 3);
    };

    // 8. Geometric Tide Ripples (crystalline polyrhythmic wave steps + alternating anchor chords)
    const bGeometricRipples: BlockBuilder = (t0) => {
        const wave: (0 | 1 | 2 | 3)[] = [1, 0, 2, 3, 2, 1, 0, 2, 3, 1, 0, 1, 2, 3];
        for (let i = 0; i < wave.length; i++) {
            const t = t0 + i * fast;
            if (t >= t0 + 3.6 * beatDur) break;
            addTap(t, wave[i]);
            if (i % 4 === 0) addTap(t, wave[i] < 2 ? 3 : 0);
        }
        // Bar 2: Mirrored outward diagonal hold + crystalline step cascade
        addHold(t0 + 4.0 * beatDur, 1, 1.5 * beatDur, "diagonal", 0);
        addHold(t0 + 4.0 * beatDur, 2, 1.5 * beatDur, "diagonal", 3);
        addChord(t0 + 5.75 * beatDur, 1, 2);
        const step2: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3, 2, 1, 0];
        step2.forEach((l, i) => {
            const t = t0 + 6.0 * beatDur + i * fast;
            if (t < t0 + 7.8 * beatDur) addTap(t, l);
        });
    };

    // 9. Twin-Hand Cascade & Swap (smooth 4-note staircase -> opposite hold -> mirrored staircase, clamped cleanly)
    const bTwinCascadeSwap: BlockBuilder = (t0) => {
        [0, 1, 2, 3].forEach((l, i) => {
            const t = t0 + i * fast;
            if (t < t0 + 1.15 * beatDur) addTap(t, l as 0 | 1 | 2 | 3);
        });
        addHold(t0 + 1.25 * beatDur, 3, 2.25 * beatDur, "diagonal", 2);
        addTap(t0 + 1.25 * beatDur, 0);
        addTap(t0 + 1.75 * beatDur, 1);
        addTap(t0 + 2.25 * beatDur, 0);
        addTap(t0 + 2.5 * beatDur, 1);
        addTap(t0 + 3.0 * beatDur, 0);
        addTap(t0 + 3.5 * beatDur, 1);
        // Bar 2: Mirrored
        [3, 2, 1, 0].forEach((l, i) => {
            const t = t0 + 4.0 * beatDur + i * fast;
            if (t < t0 + 5.15 * beatDur) addTap(t, l as 0 | 1 | 2 | 3);
        });
        addHold(t0 + 5.25 * beatDur, 0, 2.25 * beatDur, "diagonal", 1);
        addTap(t0 + 5.25 * beatDur, 3);
        addTap(t0 + 5.75 * beatDur, 2);
        addTap(t0 + 6.25 * beatDur, 3);
        addTap(t0 + 6.5 * beatDur, 2);
        addTap(t0 + 7.0 * beatDur, 3);
        addTap(t0 + 7.5 * beatDur, 2);
    };

    // 10. Festival Syncopated Jump-Stream (clean single-beat phrasing — never overlaps into next beat at high BPM!)
    const bFestivalJumps: BlockBuilder = (t0) => {
        for (let b = 0; b < 4; b++) {
            const bt = t0 + b * beatDur;
            const cL: 0 | 1 = b % 2 === 0 ? 0 : 1;
            const cR: 2 | 3 = b % 2 === 0 ? 3 : 2;
            addChord(bt, cL, cR);
            if (fast < eighth * 0.9) {
                addTap(bt + fast, cL === 0 ? 1 : 0);
                addTap(bt + 2 * fast, cR === 3 ? 2 : 3);
                addTap(bt + 3 * fast, b % 2 === 0 ? 1 : 2);
            } else {
                // High-BPM (174 BPM): crisp clean 8th-note single accent between chords (zero thick stacking!)
                addTap(bt + eighth, b % 2 === 0 ? 1 : 2);
            }
        }
        // Bar 2: Flowing wave + big landing chord
        const wave: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1];
        wave.forEach((l, i) => {
            const t = t0 + 4.0 * beatDur + i * fast;
            if (t < t0 + 7.25 * beatDur) addTap(t, l);
        });
        addChord(t0 + 7.5 * beatDur, 0, 3);
    };

    // 11. Flowing S-Curve River Current (continuous alternating curved holds with melodic accents)
    const bRiverCurrent: BlockBuilder = (t0) => {
        addHold(t0 + 0.0 * beatDur, 0, 1.75 * beatDur, "curve", 1, 0);
        addTap(t0 + 0.5 * beatDur, 2);
        addTap(t0 + 1.0 * beatDur, 3);
        addTap(t0 + 1.5 * beatDur, 2);
        addHold(t0 + 2.0 * beatDur, 3, 1.75 * beatDur, "curve", 2, 3);
        addTap(t0 + 2.5 * beatDur, 1);
        addTap(t0 + 3.0 * beatDur, 0);
        addTap(t0 + 3.5 * beatDur, 1);
        // Bar 2: Crisp ascending-descending 16th stream with chord punctuation
        addChord(t0 + 4.0 * beatDur, 0, 2);
        [1, 2, 3, 2, 1, 0].forEach((l, i) => addTap(t0 + 4.5 * beatDur + i * fast, l as 0 | 1 | 2 | 3));
        addChord(t0 + 6.0 * beatDur, 1, 3);
        [2, 1, 0, 1, 2, 3].forEach((l, i) => addTap(t0 + 6.5 * beatDur + i * fast, l as 0 | 1 | 2 | 3));
    };

    // 12. Rare Climactic Stair-to-Roll Burst (zero vertical doubles & strictly clamped to beat bounds!)
    const bClimaxBurst: BlockBuilder = (t0) => {
        const s1: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3, 2, 1, 0];
        s1.forEach((l, i) => {
            const t = t0 + i * fast;
            if (t < t0 + 2.1 * beatDur) addTap(t, l);
        });
        addChord(t0 + 2.25 * beatDur, 0, 3);
        addChord(t0 + 2.75 * beatDur, 1, 2);
        addChord(t0 + 3.25 * beatDur, 0, 3);
        // Short center roll into wide chord release (clamped before chord at 5.75)
        const roll: (0 | 1 | 2 | 3)[] = [1, 2, 1, 2, 1, 2];
        roll.forEach((l, i) => {
            const t = t0 + 4.0 * beatDur + i * fast;
            if (t < t0 + 5.6 * beatDur) addTap(t, l);
        });
        addChord(t0 + 5.75 * beatDur, 0, 3);
        const s2: (0 | 1 | 2 | 3)[] = [3, 2, 1, 0, 1, 2, 3];
        s2.forEach((l, i) => {
            const t = t0 + 6.0 * beatDur + i * fast;
            if (t < t0 + 7.9 * beatDur) addTap(t, l);
        });
    };

    // Song-specific curated pools (6-7 unique patterns per song, NO monotonous recycling!)
    const poolsByStyle: Record<ExpertMusicalConfig["style"], BlockBuilder[]> = {
        seijaku: [
            bSinkingWave,
            bCityPopFunk,
            bRiverCurrent,
            bTwinCascadeSwap,
            bJazzPianoWaterfall,
            bGeometricDiamond,
            bClimaxBurst,
        ],
        canvas: [
            bCanvasBrushstrokes,
            bRapGallops,
            bRunwayChords,
            bFestivalJumps,
            bTwinCascadeSwap,
            bCityPopFunk,
            bClimaxBurst,
        ],
        geometric: [
            bGeometricDiamond,
            bGeometricRipples,
            bTwinCascadeSwap,
            bFestivalJumps,
            bCanvasBrushstrokes,
            bJazzPianoWaterfall,
            bClimaxBurst,
        ],
        tokoyo: [
            bJazzPianoWaterfall,
            bSinkingWave,
            bFestivalJumps,
            bRunwayChords,
            bTwinCascadeSwap,
            bGeometricDiamond,
            bClimaxBurst,
        ],
        unmei: [
            bFestivalJumps,
            bRapGallops,
            bRunwayChords,
            bTwinCascadeSwap,
            bJazzPianoWaterfall,
            bGeometricDiamond,
            bClimaxBurst,
        ],
        river: [
            bRiverCurrent,
            bSinkingWave,
            bTwinCascadeSwap,
            bJazzPianoWaterfall,
            bGeometricRipples,
            bCityPopFunk,
        ],
        carnival: [
            bFestivalJumps,
            bRapGallops,
            bRunwayChords,
            bCanvasBrushstrokes,
            bGeometricDiamond,
            bClimaxBurst,
        ],
    };

    const pool = poolsByStyle[style];
    // Shuffled deck without immediate repeats so you never feel like the same pattern is being looped!
    const recentIndices: number[] = [];
    const pickNextBlock = (t0: number): BlockBuilder => {
        // Dedicated solo section (e.g. 静寂の底へ jazz piano solo): prioritize sparkling piano waterfalls!
        if (musicalConfig?.soloWindows?.some(([s, e]) => t0 >= s - 0.1 && t0 < e - 0.5)) {
            return recentIndices[recentIndices.length - 1] === 99
                ? (recentIndices.push(98), bSinkingWave)
                : (recentIndices.push(99), bJazzPianoWaterfall);
        }

        const candidates: number[] = [];
        for (let i = 0; i < pool.length; i++) {
            if (!recentIndices.slice(-3).includes(i)) {
                candidates.push(i);
            }
        }
        const chosen =
            candidates.length > 0
                ? candidates[Math.floor(rng() * candidates.length)]
                : Math.floor(rng() * pool.length);
        recentIndices.push(chosen);
        return pool[chosen];
    };

    for (let t0 = anchor; t0 < maxEndTime - barDur; t0 += barDur * 2) {
        pickNextBlock(t0)(t0);
    }

    // Layer song-specific CELEBRATION-style buildups, recurring chorus motifs, quiet contrast, and silent breaks!
    let polished = out;
    if (musicalConfig) {
        if (musicalConfig.quietWindows.length > 0) {
            polished = polished.filter((n, idx) => {
                const inQuiet = musicalConfig.quietWindows.some(([s, e]) => n.time >= s && n.time < e);
                if (!inQuiet) return true;
                return Boolean(n.duration && n.duration > 0) || idx % 2 === 0;
            });
        }
        for (const chorusStart of musicalConfig.chorusMotifStarts) {
            const motifEnd = chorusStart + 16 * beatDur;
            if (motifEnd < maxEndTime - 0.5) {
                polished = replaceWindow(
                    polished,
                    chorusStart,
                    motifEnd - 0.08,
                    buildChorusMotif(chorusStart, beatDur)
                );
            }
        }
        for (const buildStart of musicalConfig.buildupStarts) {
            const buildEnd = buildStart + 8 * beatDur;
            if (buildEnd < maxEndTime - 0.5) {
                polished = replaceWindow(
                    polished,
                    buildStart,
                    buildEnd + 0.04,
                    buildPreChorusBuildup(buildStart, beatDur)
                );
            }
        }
        if (musicalConfig.silentWindows) {
            for (const [sStart, sEnd] of musicalConfig.silentWindows) {
                polished = replaceWindow(polished, sStart, sEnd, [
                    { id: 0, time: sStart, lane: 0, hit: false, missed: false, suppressed: false },
                    { id: 0, time: sStart, lane: 3, hit: false, missed: false, suppressed: false },
                ]);
            }
        }
    }

    // Final climax chord
    const finalT = Math.min(maxEndTime - 0.35, anchor + Math.floor((maxEndTime - anchor - 0.4) / beatDur) * beatDur);
    if (finalT > anchor + 4) {
        polished.push(
            { id: 0, time: finalT, lane: 0, hit: false, missed: false, suppressed: false },
            { id: 0, time: finalT, lane: 3, hit: false, missed: false, suppressed: false }
        );
    }

    polished.sort((a, b) => (Math.abs(a.time - b.time) > 0.004 ? a.time - b.time : a.lane - b.lane));
    const deduped: ChartNote[] = [];
    for (const n of polished) {
        const prev = deduped[deduped.length - 1];
        if (prev && Math.abs(prev.time - n.time) < 0.02 && prev.lane === n.lane) {
            continue;
        }
        deduped.push(n);
    }
    deduped.forEach((n, idx) => {
        n.id = idx + 1;
    });
    return deduped;
}

/**
 * Transforms Expert charts into true high-satisfaction difficulty inspired by Rhythm Hive (GRWM / CELEBRATION):
 * - Injects fast 16th-note runs, smooth wave staircases, and locked L-R trills
 * - Promotes frequent anchor notes into straight/diagonal/curved Hold Notes
 * - Applies song-specific CELEBRATION-style pre-chorus buildups (0:29-0:33), recurring chorus motifs,
 *   and spacious quiet-section contrast for maximum musical feel!
 */
function applyExpertHoldNotes(
    notes: ChartNote[],
    beatDur: number,
    maxEndTime: number,
    rng: () => number,
    musicalConfig?: ExpertMusicalConfig
): ChartNote[] {
    if (EXPERT_PRESET === "signature") {
        return buildSignatureExpert(notes, beatDur, maxEndTime, rng, musicalConfig);
    }
    if (EXPERT_PRESET === "insane") {
        return buildInsaneEuphoricExpert(notes, beatDur, maxEndTime, musicalConfig);
    }
    if (EXPERT_PRESET === "ultra") {
        return buildUltraEuphoricExpert(notes, beatDur, maxEndTime, musicalConfig);
    }
    const sixteenthDur = beatDur / 4;
    const eighthDur = beatDur / 2;

    // 1. Expand base Expert skeleton with controlled 16th-note accents (smooth neighboring steps, no wild jumps)
    const expanded: ChartNote[] = [];
    let lastBurstTime = -10;

    for (let i = 0; i < notes.length; i++) {
        const cur = notes[i];
        expanded.push(cur);

        const next = notes[i + 1];
        const gap = next ? next.time - cur.time : 0;

        // Add extra cross-hand simultaneous chord on ~22% of single notes (avoid right after a 16th burst)
        const isAlreadyChord =
            (i > 0 && Math.abs(notes[i - 1].time - cur.time) < 0.02) ||
            (next && Math.abs(next.time - cur.time) < 0.02);

        if (
            !isAlreadyChord &&
            cur.time > 2.2 &&
            cur.time < maxEndTime - 0.8 &&
            cur.time - lastBurstTime > 0.25 &&
            rng() < 0.38
        ) {
            const oppLane: 0 | 1 | 2 | 3 =
                cur.lane < 2 ? (rng() < 0.5 ? 2 : 3) : (rng() < 0.5 ? 0 : 1);
            expanded.push({
                id: 0,
                time: cur.time,
                lane: oppLane,
                hit: false,
                missed: false,
                suppressed: false,
            });
        }

        // Crisp 16th-note runs (up to 4 notes, 0.40s cooldown & smooth adjacent lane motion — Rhythm Hive Lv.17-18 feel)
        if (
            next &&
            gap >= eighthDur * 0.85 &&
            gap <= beatDur * 1.15 &&
            cur.time > 2.2 &&
            cur.time < maxEndTime - 0.9 &&
            cur.time - lastBurstTime >= 0.4
        ) {
            const stepsToFill = Math.min(4, Math.floor(gap / sixteenthDur) - 1);
            if (stepsToFill >= 1 && rng() < 0.56) {
                lastBurstTime = cur.time;
                let laneCursor: number = cur.lane;
                let dir = cur.lane <= 1 ? 1 : -1;
                for (let s = 1; s <= stepsToFill; s++) {
                    const t16 = cur.time + s * sixteenthDur;
                    if (t16 >= next.time - sixteenthDur * 0.42) break;
                    if (laneCursor + dir < 0 || laneCursor + dir > 3) dir = -dir;
                    laneCursor += dir;
                    expanded.push({
                        id: 0,
                        time: t16,
                        lane: laneCursor as 0 | 1 | 2 | 3,
                        hit: false,
                        missed: false,
                        suppressed: false,
                    });
                }
            }
        }
    }

    // Sort expanded notes chronologically
    expanded.sort((a, b) => (Math.abs(a.time - b.time) > 0.004 ? a.time - b.time : a.lane - b.lane));

    // 2. Promote frequent anchor notes into straight, diagonal, and curved Hold Notes (+ occasional symmetric dual slides!)
    const result: ChartNote[] = [];
    const holdBusyUntil: Record<TrackSide, number> = { left: -10, right: -10 };
    const nextHoldAllowedAt: Record<TrackSide, number> = { left: 2.0, right: 2.0 };
    const extraOppTaps: ChartNote[] = [];

    const configureHoldShape = (target: ChartNote, side: TrackSide): void => {
        const altLane: 0 | 1 | 2 | 3 =
            side === "left" ? (target.lane === 0 ? 1 : 0) : target.lane === 2 ? 3 : 2;
        const roll = rng();
        if (roll < 0.2) {
            target.curveKind = "straight";
            target.endLane = target.lane;
        } else if (roll < 0.65) {
            // Diagonal slide across the rod's 2 lanes (0 <-> 1 or 2 <-> 3)
            target.curveKind = "diagonal";
            target.endLane = altLane;
        } else {
            // Smooth arch/curve wave (e.g. 0 -> 1 -> 0 or 3 -> 2 -> 3)
            target.curveKind = "curve";
            target.endLane = target.lane;
            target.curvePeakLane = altLane;
        }
    };

    for (let i = 0; i < expanded.length; i++) {
        const note = expanded[i];
        const side: TrackSide = note.lane < 2 ? "left" : "right";
        const oppSide: TrackSide = side === "left" ? "right" : "left";

        // Skip any note that would collide with an active hold on the SAME side
        if (note.time <= holdBusyUntil[side]) {
            continue;
        }

        // Deduplicate same-time same-lane notes
        const prev = result[result.length - 1];
        if (prev && Math.abs(prev.time - note.time) < 0.02 && prev.lane === note.lane) {
            continue;
        }

        const canHold =
            note.time >= nextHoldAllowedAt[side] &&
            note.time + beatDur * 1.5 < maxEndTime &&
            !(holdBusyUntil[oppSide] > note.time + 0.1 && rng() < 0.62);

        if (canHold && rng() < 0.28) {
            const beats = rng() < 0.4 ? 1.5 : rng() < 0.78 ? 2 : 3;
            const holdDur = Math.min(beats * beatDur, maxEndTime - note.time - 0.5);
            if (holdDur >= beatDur * 1.1) {
                note.duration = holdDur;
                configureHoldShape(note, side);
                holdBusyUntil[side] = note.time + holdDur + 0.16;
                nextHoldAllowedAt[side] = note.time + holdDur + 1.35;

                // 28% chance for a symmetrical dual-hand sliding hold (Rhythm Hive signature!) when opposite side is free
                if (
                    note.time >= nextHoldAllowedAt[oppSide] &&
                    note.time > holdBusyUntil[oppSide] &&
                    rng() < 0.28
                ) {
                    const mirrorStart = (3 - note.lane) as 0 | 1 | 2 | 3;
                    const mirrorEnd = (3 - (note.endLane ?? note.lane)) as 0 | 1 | 2 | 3;
                    const dualHold: ChartNote = {
                        id: 0,
                        time: note.time,
                        lane: mirrorStart,
                        duration: holdDur,
                        endLane: mirrorEnd,
                        curveKind: note.curveKind,
                        curvePeakLane:
                            note.curvePeakLane !== undefined ? 3 - note.curvePeakLane : undefined,
                        hit: false,
                        missed: false,
                        suppressed: false,
                    };
                    holdBusyUntil[oppSide] = note.time + holdDur + 0.16;
                    nextHoldAllowedAt[oppSide] = note.time + holdDur + 1.5;
                    result.push(dualHold);
                } else {
                    // Single-hand sliding hold: place crisp 8th-note taps on the opposite hand!
                    const oppStep = rng() < 0.15 ? beatDur : eighthDur;
                    let toggle = rng() < 0.5;
                    for (let dt = oppStep; dt < holdDur - 0.08; dt += oppStep) {
                        const tapTime = note.time + dt;
                        if (tapTime <= holdBusyUntil[oppSide]) continue;
                        if (rng() < 0.55) toggle = !toggle;
                        const oppLane: 0 | 1 | 2 | 3 =
                            oppSide === "left" ? (toggle ? 0 : 1) : (toggle ? 2 : 3);
                        extraOppTaps.push({
                            id: 0,
                            time: tapTime,
                            lane: oppLane,
                            hit: false,
                            missed: false,
                            suppressed: false,
                        });
                    }
                }
            }
        }

        result.push(note);
    }

    // 3. Merge opposite-hand pressure taps without colliding with holds or existing close notes on the same side
    const merged = [...result];
    for (const tap of extraOppTaps) {
        const tapSide: TrackSide = tap.lane < 2 ? "left" : "right";
        const collides = merged.some((existing) => {
            const exSide: TrackSide = existing.lane < 2 ? "left" : "right";
            if (exSide !== tapSide) return false;
            if (existing.duration && existing.duration > 0) {
                return tap.time >= existing.time - 0.06 && tap.time <= existing.time + existing.duration + 0.16;
            }
            return Math.abs(existing.time - tap.time) < sixteenthDur * 0.75;
        });
        if (!collides) {
            merged.push(tap);
        }
    }

    // 4. Inject handcrafted euphoric Rhythm Hive-style phrases every ~6 bars:
    //    - Wave Staircases (0->1->2->3->2->1->0 + landing chord, like 0:42-0:45)
    //    - Locked L-R-L-R Continuous Trills (1->2->1->2... + outward chord, like 0:47-0:50)
    //    - Mirrored 4-Note Stair Pairs (0->1->2->3 / 3->2->1->0)
    const barDur = beatDur * 4;
    // Use 16th notes for <=135 BPM tracks and crisp 8th notes for high-BPM (158 BPM) tracks so every roll feels silky!
    const phraseStep = beatDur >= 0.44 ? sixteenthDur : eighthDur;
    const phrasePatterns: ((t0: number) => { endT: number; seq: { t: number; lane: 0 | 1 | 2 | 3 }[] })[] = [
        // Pattern 0 (0:42-0:45 style): Smooth ascending-descending 7-note wave staircase + double-hand landing chord
        (t0) => {
            const lanes: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3, 2, 1, 0];
            const seq: { t: number; lane: 0 | 1 | 2 | 3 }[] = lanes.map((lane, idx) => ({
                t: t0 + idx * phraseStep,
                lane,
            }));
            const landT = t0 + lanes.length * phraseStep + phraseStep;
            seq.push({ t: landT, lane: 0 }, { t: landT, lane: 3 });
            return { endT: landT + beatDur * 0.6, seq };
        },
        // Pattern 1 (0:47-0:50 style): Tight locked center L-R-L-R continuous trill (8 hits) + outward chord explosion
        (t0) => {
            const lanes: (0 | 1 | 2 | 3)[] = [1, 2, 1, 2, 1, 2, 1, 2];
            const seq: { t: number; lane: 0 | 1 | 2 | 3 }[] = lanes.map((lane, idx) => ({
                t: t0 + idx * phraseStep,
                lane,
            }));
            const landT = t0 + lanes.length * phraseStep + phraseStep;
            seq.push({ t: landT, lane: 0 }, { t: landT, lane: 3 });
            return { endT: landT + beatDur * 0.6, seq };
        },
        // Pattern 2 (0:42-0:45 mirrored): Descending-ascending wave staircase + landing chord
        (t0) => {
            const lanes: (0 | 1 | 2 | 3)[] = [3, 2, 1, 0, 1, 2, 3];
            const seq: { t: number; lane: 0 | 1 | 2 | 3 }[] = lanes.map((lane, idx) => ({
                t: t0 + idx * phraseStep,
                lane,
            }));
            const landT = t0 + lanes.length * phraseStep + phraseStep;
            seq.push({ t: landT, lane: 0 }, { t: landT, lane: 3 });
            return { endT: landT + beatDur * 0.6, seq };
        },
        // Pattern 3 (0:47-0:50 stepped trill): Outer-to-inner L-R continuous roll (0->3->0->3->1->2->1->2) + chord
        (t0) => {
            const lanes: (0 | 1 | 2 | 3)[] = [0, 3, 0, 3, 1, 2, 1, 2];
            const seq: { t: number; lane: 0 | 1 | 2 | 3 }[] = lanes.map((lane, idx) => ({
                t: t0 + idx * phraseStep,
                lane,
            }));
            const landT = t0 + lanes.length * phraseStep + phraseStep;
            seq.push({ t: landT, lane: 0 }, { t: landT, lane: 3 });
            return { endT: landT + beatDur * 0.6, seq };
        },
        // Pattern 4 (Extended Double-Wave Staircase): 10-note gliding wave (0->1->2->3->2->1->0->1->2->3) + landing chord
        (t0) => {
            const lanes: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3];
            const seq: { t: number; lane: 0 | 1 | 2 | 3 }[] = lanes.map((lane, idx) => ({
                t: t0 + idx * phraseStep,
                lane,
            }));
            const landT = t0 + lanes.length * phraseStep + phraseStep;
            seq.push({ t: landT, lane: 0 }, { t: landT, lane: 3 });
            return { endT: landT + beatDur * 0.6, seq };
        },
        // Pattern 5 (Punchy Chord + 8-Hit Center Roll + Chord): Instant burst of rhythmic adrenaline
        (t0) => {
            const seq: { t: number; lane: 0 | 1 | 2 | 3 }[] = [
                { t: t0, lane: 0 },
                { t: t0, lane: 3 },
            ];
            const roll: (0 | 1 | 2 | 3)[] = [1, 2, 1, 2, 1, 2, 1, 2];
            roll.forEach((lane, idx) => {
                seq.push({ t: t0 + (idx + 2) * phraseStep, lane });
            });
            const landT = t0 + (roll.length + 3) * phraseStep;
            seq.push({ t: landT, lane: 0 }, { t: landT, lane: 3 });
            return { endT: landT + beatDur * 0.6, seq };
        },
    ];

    // Anchor phrase times to the first note's bar grid (every 4 bars for rich, continuous上級者 thrill!)
    const baseAnchor = merged.length > 0 ? merged[0].time : 2.0;
    const phraseWindows: { startT: number; endT: number; seq: { t: number; lane: 0 | 1 | 2 | 3 }[] }[] = [];
    let phraseIdx = 0;

    for (let bar = 4; ; bar += 4) {
        const startT = baseAnchor + bar * barDur;
        if (startT > maxEndTime - 3.0) break;
        const built = phrasePatterns[phraseIdx % phrasePatterns.length](startT);
        phraseIdx++;
        if (built.endT < maxEndTime - 0.8) {
            phraseWindows.push({ startT, endT: built.endT, seq: built.seq });
        }
    }

    // Remove existing notes/holds that overlap any euphoric phrase window so each phrase reads crystal-clear
    const cleaned = merged.filter((n) => {
        const nStart = n.time;
        const nEnd = n.duration && n.duration > 0 ? n.time + n.duration : n.time;
        for (const pw of phraseWindows) {
            if (nEnd >= pw.startT - 0.18 && nStart <= pw.endT + 0.12) {
                return false;
            }
        }
        return true;
    });

    for (const pw of phraseWindows) {
        for (const item of pw.seq) {
            cleaned.push({
                id: 0,
                time: item.t,
                lane: item.lane,
                hit: false,
                missed: false,
                suppressed: false,
            });
        }
    }

    // 5. Apply song-specific CELEBRATION-style musical design (quiet contrast, pre-chorus buildups, recurring chorus motifs)
    let polished = cleaned;
    if (musicalConfig) {
        // Thin out quiet intro/pullback windows so the buildup & chorus hit with strong dynamic contrast
        if (musicalConfig.quietWindows.length > 0) {
            polished = polished.filter((n, idx) => {
                const inQuiet = musicalConfig.quietWindows.some(([qStart, qEnd]) => n.time >= qStart && n.time < qEnd);
                if (!inQuiet) return true;
                return Boolean(n.duration && n.duration > 0) || idx % 2 === 0;
            });
        }

        // Inject recurring 4-bar Chorus Motifs first
        for (const chorusStart of musicalConfig.chorusMotifStarts) {
            const motifEnd = chorusStart + 16 * beatDur;
            if (motifEnd < maxEndTime - 0.5) {
                polished = replaceWindow(
                    polished,
                    chorusStart,
                    motifEnd - 0.08,
                    buildChorusMotif(chorusStart, beatDur)
                );
            }
        }

        // Inject CELEBRATION 0:29-0:33 style 2-bar Pre-Chorus Buildup-Acceleration windows
        for (const buildStart of musicalConfig.buildupStarts) {
            const buildEnd = buildStart + 8 * beatDur;
            if (buildEnd < maxEndTime - 0.5) {
                polished = replaceWindow(
                    polished,
                    buildStart,
                    buildEnd + 0.04,
                    buildPreChorusBuildup(buildStart, beatDur)
                );
            }
        }
    }

    polished.sort((a, b) => (Math.abs(a.time - b.time) > 0.004 ? a.time - b.time : a.lane - b.lane));
    const deduped: ChartNote[] = [];
    for (const n of polished) {
        const prev = deduped[deduped.length - 1];
        if (prev && Math.abs(prev.time - n.time) < 0.02 && prev.lane === n.lane) {
            continue;
        }
        deduped.push(n);
    }
    deduped.forEach((n, idx) => {
        n.id = idx + 1;
    });
    return deduped;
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
                maxHp: difficulty === "easy" ? 5 : difficulty === "normal" ? 6 : difficulty === "hard" ? 7 : 12,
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
                    : difficulty === "hard"
                    ? isQuarter || rng() < 0.62
                    : isQuarter || rng() < 0.82;
            if (!playSoloStep) continue;

            const lane = soloSequence[soloCursor % soloSequence.length];
            soloCursor++;
            pushNote(time, lane);
            // Accent downbeats on Hard/Expert with a cross-hand chord (never same-side)
            if ((difficulty === "hard" || difficulty === "expert") && isDownbeat) {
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
        } else if (difficulty === "hard") {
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
        } else {
            // Expert: denser 8th-note grooves + hold notes applied below
            if (isIntroSoft) {
                spawnChance = isQuarter ? 0.92 : eighthInBar === 3 || eighthInBar === 7 ? 0.55 : 0.22;
            } else if (isIntroGroove) {
                spawnChance = isQuarter ? 0.96 : 0.62;
            } else if (isFinalChorus) {
                spawnChance = isQuarter ? 0.99 : 0.78;
            } else if (isChorus1) {
                spawnChance = isQuarter ? 0.98 : 0.7;
            } else if (isVerse1B || isVerse2B) {
                spawnChance = isQuarter ? 0.95 : 0.56;
            } else {
                spawnChance = isQuarter ? 0.9 : 0.45;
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

    const seijakuMusicalConfig: ExpertMusicalConfig = {
        // 静寂の底へ (120 BPM): 2-bar buildups into Chorus 1 (48s) & Final Chorus (128s) + Jazz Piano Solo
        style: "seijaku",
        buildupStarts: [44.0, 124.0],
        chorusMotifStarts: [48.0, 64.0, 128.0],
        quietWindows: [
            [0.0, 8.0],
            [80.0, 88.0],
        ],
        soloWindows: [[112.0, 124.0]],
    };

    const finalNotes =
        difficulty === "expert"
            ? applyExpertHoldNotes(notes, beatDur, duration - 1.0, rng, seijakuMusicalConfig)
            : polishLowerDifficultyChart(notes, difficulty, beatDur, duration - 1.0, seijakuMusicalConfig);

    return {
        notes: finalNotes,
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
                maxHp: difficulty === "easy" ? 5 : difficulty === "normal" ? 6 : difficulty === "hard" ? 7 : 12,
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
        } else if (difficulty === "hard") {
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
        } else {
            // Expert: high-intensity 8th-note streams + hold notes applied below
            if (isFinalChorus) {
                spawnChance = isQuarter ? 1.0 : 0.86;
            } else if (isChorus) {
                spawnChance = isQuarter ? 0.99 : 0.78;
            } else if (isPreChorus || isBridge) {
                spawnChance = isQuarter ? 0.96 : 0.64;
            } else if (isIntroRap) {
                spawnChance = isQuarter ? 0.94 : 0.62;
            } else {
                spawnChance = isQuarter ? 0.92 : 0.55;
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

    const canvasMusicalConfig: ExpertMusicalConfig = {
        // 나만의 Canvas (128 BPM): Brushstrokes, Rap Gallops, Buildups & Dramatic Laugh Pause
        style: "canvas",
        buildupStarts: [28.25, 71.35, 101.35],
        chorusMotifStarts: [32.0, 75.1, 110.7],
        quietWindows: [[47.0, 54.5]],
        silentWindows: [[105.1, 110.5]],
    };

    const finalNotes =
        difficulty === "expert"
            ? applyExpertHoldNotes(notes, beatDur, duration - 1.0, rng, canvasMusicalConfig)
            : polishLowerDifficultyChart(notes, difficulty, beatDur, duration - 1.0, canvasMusicalConfig);

    return {
        notes: finalNotes,
        raids,
        totalDuration: Math.max(duration + 2.0, 120.5),
    };
}

function generateGeometricTidesChart(
    song: SongInfo,
    difficulty: Difficulty,
    actualDurationSec: number
): GeneratedChart {
    // geometric tides (Pack E): 128 BPM crystalline synth groove (0.46875s / beat, 15.0s / 8 bars)
    const duration = Math.max(50, Math.min(actualDurationSec - 1.8, 85.5));
    const rng = createRng(`${song.id}:${difficulty}:geo_v1`);
    const beatDur = 60 / 128; // 0.46875s
    const eighthDur = beatDur / 2; // 0.234375s

    // Enemy raids: Pack E ("極高" threat), Expert strictly shares Hard's enemy stats & count!
    const raidSchedule: number[] =
        difficulty === "easy"
            ? [16.0, 34.0, 52.0, 70.0]
            : difficulty === "normal"
            ? [14.0, 28.0, 44.0, 58.0, 72.0]
            : [13.0, 25.0, 37.0, 49.0, 61.0, 73.0];

    const raids: EnemyRaidSpec[] = raidSchedule
        .filter((t) => t < duration - 9)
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
                maxHp: difficulty === "easy" ? 5 : difficulty === "normal" ? 6 : difficulty === "hard" ? 7 : 12,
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

    // Sparkling geometric arpeggio cascade for Main Themes (30s-45s & 60s-75s)
    const arpPattern: (0 | 1 | 2 | 3)[] = [0, 2, 1, 3, 0, 3, 1, 2, 3, 1, 2, 0, 1, 3, 2, 0];
    let arpIdx = 0;

    const totalEighths = Math.floor((duration - 1.0) / eighthDur);
    let outroPlaced = false;

    for (let step = 4; step <= totalEighths; step++) {
        const time = step * eighthDur;
        if (time > duration - 0.8) break;

        const isQuarter = step % 2 === 0;
        const eighthInBar = step % 8;
        const isDownbeat = eighthInBar === 0;
        const isBackbeat = eighthInBar === 4;

        // Exact 15s (8-bar) sections of geometric tides
        const isIntro = time < 15.0;
        const isSectionA = time >= 15.0 && time < 30.0;
        const isTheme1 = time >= 30.0 && time < 45.0;
        const isGrooveBreak = time >= 45.0 && time < 60.0;
        const isTheme2 = time >= 60.0 && time < 75.0;
        const isOutro = time >= 75.0;

        if (time >= duration - 1.2) {
            if (!outroPlaced) {
                pushNote(time, 0);
                pushNote(time, 3);
                outroPlaced = true;
            }
            break;
        }

        // Sparkling arpeggio phrasing on Theme 1 & Theme 2
        if ((isTheme1 || isTheme2) && (difficulty === "hard" || difficulty === "expert")) {
            const playArp =
                difficulty === "hard"
                    ? isQuarter || (eighthInBar === 3 || eighthInBar === 7 || (isTheme2 && rng() < 0.45))
                    : isQuarter || rng() < (isTheme2 ? 0.84 : 0.72);
            if (!playArp) continue;

            const lane = arpPattern[arpIdx % arpPattern.length];
            arpIdx++;
            pushNote(time, lane);
            if (isDownbeat && (isTheme2 || rng() < 0.55)) {
                pushNote(time, lane < 2 ? pickRight() : pickLeft());
            }
            continue;
        }

        let spawnChance = 0;
        if (difficulty === "easy") {
            if (!isQuarter) continue;
            if (isIntro) spawnChance = isDownbeat || isBackbeat ? 0.65 : 0.12;
            else if (isTheme1 || isTheme2) spawnChance = isDownbeat || isBackbeat ? 0.92 : 0.48;
            else if (isOutro) spawnChance = isDownbeat ? 0.72 : 0.15;
            else spawnChance = isDownbeat || isBackbeat ? 0.8 : 0.28;
        } else if (difficulty === "normal") {
            if (isIntro) {
                spawnChance = isQuarter ? (isDownbeat || isBackbeat ? 0.85 : 0.32) : 0;
            } else if (isTheme1 || isTheme2) {
                spawnChance = isQuarter ? 0.94 : eighthInBar === 3 || eighthInBar === 7 ? 0.48 : 0.12;
            } else if (isSectionA || isGrooveBreak) {
                spawnChance = isQuarter ? 0.84 : eighthInBar === 3 || eighthInBar === 7 ? 0.38 : 0.06;
            } else {
                spawnChance = isQuarter ? 0.72 : 0;
            }
        } else if (difficulty === "hard") {
            if (isIntro) {
                spawnChance = isQuarter ? 0.88 : eighthInBar === 3 || eighthInBar === 7 ? 0.4 : 0.12;
            } else if (isSectionA || isGrooveBreak) {
                spawnChance = isQuarter ? 0.92 : eighthInBar === 3 || eighthInBar === 7 ? 0.65 : 0.28;
            } else {
                spawnChance = isQuarter ? 0.8 : 0.22;
            }
        } else {
            // Expert: intense rhythmic syncopation + hold notes
            if (isIntro) {
                spawnChance = isQuarter ? 0.94 : 0.45;
            } else if (isSectionA || isGrooveBreak) {
                spawnChance = isQuarter ? 0.97 : 0.68;
            } else {
                spawnChance = isQuarter ? 0.88 : 0.42;
            }
        }

        if (rng() > spawnChance) continue;

        const isClimax = isTheme1 || isTheme2;
        const chordChance =
            difficulty === "easy"
                ? isClimax && isDownbeat
                    ? 0.25
                    : 0.0
                : difficulty === "normal"
                ? isClimax && isDownbeat
                    ? 0.48
                    : isDownbeat && isSectionA
                    ? 0.18
                    : 0.0
                : isDownbeat
                ? 0.42
                : isBackbeat && difficulty === "expert"
                ? 0.26
                : 0.0;

        if (rng() < chordChance) {
            pushNote(time, pickLeft());
            pushNote(time, pickRight());
        } else {
            if (rng() < 0.76) preferLeft = !preferLeft;
            pushNote(time, preferLeft ? pickLeft() : pickRight());
        }
    }

    const geoMusicalConfig: ExpertMusicalConfig = {
        // geometric tides (128 BPM): Mirrored Diamonds, Interlocking Tide Ripples & Buildups
        style: "geometric",
        buildupStarts: [26.25, 56.25],
        chorusMotifStarts: [30.0, 60.0],
        quietWindows: [
            [0.0, 11.25],
            [75.0, 84.0],
        ],
    };

    const finalNotes =
        difficulty === "expert"
            ? applyExpertHoldNotes(notes, beatDur, duration - 1.0, rng, geoMusicalConfig)
            : polishLowerDifficultyChart(notes, difficulty, beatDur, duration - 1.0, geoMusicalConfig);

    return {
        notes: finalNotes,
        raids,
        totalDuration: duration + 2.0,
    };
}

function generateTokoyoChart(
    song: SongInfo,
    difficulty: Difficulty,
    actualDurationSec: number
): GeneratedChart {
    // 常世の彼方へ (Pack C): 174 BPM symphonic electro-dance (0.3448s / beat, 1.3793s / bar)
    const duration = Math.max(55, Math.min(actualDurationSec - 2.0, 91.5));
    const rng = createRng(`${song.id}:${difficulty}:tokoyo_v1`);
    const beatDur = 60 / 174; // ~0.3448s
    const eighthDur = beatDur / 2; // ~0.1724s

    // Enemy raids: Pack C ("中" threat), Expert strictly matches Hard's raid count & stats!
    const raidSchedule: number[] =
        difficulty === "easy"
            ? [18.0, 48.0, 74.0]
            : difficulty === "normal"
            ? [16.0, 38.0, 58.0, 76.0]
            : [14.0, 32.0, 50.0, 66.0, 78.0];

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
                maxHp: difficulty === "easy" ? 5 : difficulty === "normal" ? 6 : difficulty === "hard" ? 7 : 12,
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
        const lane: 0 | 1 = rng() < 0.65 ? (lastLeftLane === 0 ? 1 : 0) : lastLeftLane;
        lastLeftLane = lane;
        return lane;
    };

    const pickRight = (): 2 | 3 => {
        const lane: 2 | 3 = rng() < 0.65 ? (lastRightLane === 2 ? 3 : 2) : lastRightLane;
        lastRightLane = lane;
        return lane;
    };

    // High-speed Touhou-style electro solo cascade (44.1s - 65.5s)
    const soloSeq: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3, 2, 1, 0, 2, 3, 1, 2, 0, 3, 2, 1, 0];
    let soloIdx = 0;

    const totalEighths = Math.floor((duration - 0.8) / eighthDur);
    let outroPlaced = false;

    for (let step = 4; step <= totalEighths; step++) {
        const time = step * eighthDur;
        if (time > duration - 0.8) break;

        const isQuarter = step % 2 === 0;
        const eighthInBar = step % 8;
        const isDownbeat = eighthInBar === 0;
        const isBackbeat = eighthInBar === 4;

        // Exact 174 BPM sections of 常世の彼方へ
        const isIntro = time < 11.03;
        const isVerse = time >= 11.03 && time < 22.07;
        const isChorus1 = time >= 22.07 && time < 44.14;
        const isElectroSolo = time >= 44.14 && time < 65.5;
        const isSoloStop = time >= 65.5 && time < 66.2;
        const isFinalChorus = time >= 66.2 && time < 88.28;

        // Brief dramatic stop right before Final Chorus explodes at 1:06.2!
        if (isSoloStop) continue;

        if (time >= 88.5) {
            if (!outroPlaced) {
                pushNote(time, 0);
                pushNote(time, 3);
                outroPlaced = true;
            }
            break;
        }

        // Sparkling Touhou-style Electro Solo (0:44 - 1:05.5)
        if (isElectroSolo && (difficulty === "hard" || difficulty === "expert")) {
            const playSolo =
                difficulty === "hard"
                    ? isQuarter || eighthInBar === 3 || eighthInBar === 7
                    : isQuarter || rng() < 0.72;
            if (!playSolo) continue;
            const lane = soloSeq[soloIdx % soloSeq.length];
            soloIdx++;
            pushNote(time, lane);
            if (isDownbeat && rng() < 0.55) {
                pushNote(time, lane < 2 ? pickRight() : pickLeft());
            }
            continue;
        }

        let spawnChance = 0;
        if (difficulty === "easy") {
            if (!isQuarter) continue;
            if (isIntro) spawnChance = isDownbeat || isBackbeat ? 0.72 : 0.15;
            else if (isChorus1 || isFinalChorus) spawnChance = isDownbeat || isBackbeat ? 0.92 : 0.5;
            else if (isElectroSolo) spawnChance = isDownbeat || isBackbeat ? 0.88 : 0.42;
            else spawnChance = isDownbeat || isBackbeat ? 0.78 : 0.28;
        } else if (difficulty === "normal") {
            if (!isQuarter) {
                spawnChance = (isChorus1 || isFinalChorus || isElectroSolo) && (eighthInBar === 3 || eighthInBar === 7) ? 0.32 : 0;
            } else if (isIntro) {
                spawnChance = isDownbeat || isBackbeat ? 0.88 : 0.45;
            } else if (isChorus1 || isFinalChorus) {
                spawnChance = 0.94;
            } else {
                spawnChance = isVerse ? 0.82 : 0.88;
            }
        } else if (difficulty === "hard") {
            if (isQuarter) {
                spawnChance = isChorus1 || isFinalChorus ? 0.96 : 0.86;
            } else {
                spawnChance = isChorus1 || isFinalChorus ? 0.52 : isIntro ? 0.25 : 0.35;
            }
        } else {
            // Expert base skeleton (enhanced via buildSignatureExpert with "tokoyo" style below!)
            if (isQuarter) {
                spawnChance = 0.98;
            } else {
                spawnChance = isChorus1 || isFinalChorus ? 0.78 : 0.58;
            }
        }

        if (rng() > spawnChance) continue;

        const isChorus = isChorus1 || isFinalChorus;
        const chordChance =
            difficulty === "easy"
                ? isChorus && isDownbeat
                    ? 0.24
                    : 0.0
                : difficulty === "normal"
                ? isChorus && isDownbeat
                    ? 0.48
                    : isDownbeat && isElectroSolo
                    ? 0.28
                    : 0.0
                : isChorus && isDownbeat
                ? 0.65
                : isChorus && isBackbeat
                ? 0.3
                : isDownbeat
                ? 0.28
                : 0.0;

        if (rng() < chordChance) {
            pushNote(time, pickLeft());
            pushNote(time, pickRight());
        } else {
            if (rng() < 0.76) preferLeft = !preferLeft;
            pushNote(time, preferLeft ? pickLeft() : pickRight());
        }
    }

    const finalNotes =
        difficulty === "expert"
            ? applyExpertHoldNotes(notes, beatDur, duration - 1.0, rng, {
                  // 常世の彼方へ (174 BPM): Pre-chorus buildups, recurring chorus motifs & electro solo waterfalls!
                  style: "tokoyo",
                  buildupStarts: [19.31, 63.45],
                  chorusMotifStarts: [22.07, 66.21],
                  quietWindows: [[0.0, 5.5]],
                  soloWindows: [[44.14, 63.45]],
              })
            : notes;

    return {
        notes: finalNotes,
        raids,
        totalDuration: duration + 2.0,
    };
}

/**
 * Strict 2-finger playability & anti-jack guarantor applied to every generated chart:
 * 1. NEVER allows two notes simultaneously on the same side (left: 0+1 or right: 2+3).
 * 2. NEVER allows any note on the same side while a Hold Note is active on that side
 *    (plus a clean 0.14s release buffer after the hold ends).
 * 3. Prevents cramped back-to-back vertical jacks on the exact same lane (< 0.23s gap)
 *    by smoothly alternating to the sibling lane on the same side (or dropping cramped overlaps).
 */
function enforceTwoFingerPlayable(notes: ChartNote[]): ChartNote[] {
    // Sort chronologically; when timestamps tie, prioritize Hold Notes first so they aren't dropped by a tap
    const sorted = [...notes].sort((a, b) => {
        if (Math.abs(a.time - b.time) > 0.004) return a.time - b.time;
        const aHold = a.duration && a.duration > 0 ? 0 : 1;
        const bHold = b.duration && b.duration > 0 ? 0 : 1;
        if (aHold !== bHold) return aHold - bHold;
        return a.lane - b.lane;
    });

    const kept: ChartNote[] = [];
    const lastNoteTimeOnSide: Record<TrackSide, number> = { left: -10, right: -10 };
    const lastNoteTimeOnLane: [number, number, number, number] = [-10, -10, -10, -10];
    const holdBusyUntil: Record<TrackSide, number> = { left: -10, right: -10 };
    const MIN_SAME_SIDE_GAP = 0.095; // prevents cramped <95ms double-hits on the same hand
    const MIN_SAME_LANE_GAP = 0.23;  // prevents tiring back-to-back vertical jacks on the same lane

    for (const note of sorted) {
        let lane: 0 | 1 | 2 | 3 = note.lane;
        const side: TrackSide = lane < 2 ? "left" : "right";

        // Rule 2: No note on this side while a Hold Note is active on this side
        if (note.time <= holdBusyUntil[side]) {
            continue;
        }

        // Rule 1: No simultaneous or overly cramped (< 95ms) notes on the same side
        if (note.time - lastNoteTimeOnSide[side] < MIN_SAME_SIDE_GAP) {
            continue;
        }

        // Rule 3: Prevent cramped back-to-back vertical jacks on the exact same lane
        if (note.time - lastNoteTimeOnLane[lane] < MIN_SAME_LANE_GAP) {
            const altLane: 0 | 1 | 2 | 3 =
                side === "left" ? (lane === 0 ? 1 : 0) : lane === 2 ? 3 : 2;
            const isHold = Boolean(note.duration && note.duration > 0);
            if (!isHold && note.time - lastNoteTimeOnLane[altLane] >= MIN_SAME_LANE_GAP) {
                lane = altLane;
            } else {
                continue;
            }
        }

        const cleanNote: ChartNote = lane === note.lane ? note : { ...note, lane };
        kept.push(cleanNote);
        lastNoteTimeOnSide[side] = cleanNote.time;
        lastNoteTimeOnLane[lane] = cleanNote.time;
        if (cleanNote.duration && cleanNote.duration > 0) {
            const endTime = cleanNote.time + cleanNote.duration;
            holdBusyUntil[side] = endTime + 0.14;
            const endLane = cleanNote.endLane ?? lane;
            lastNoteTimeOnLane[endLane] = Math.max(lastNoteTimeOnLane[endLane], endTime);
        }
    }

    kept.forEach((n, idx) => {
        n.id = idx + 1;
    });
    return kept;
}

function generateUnmeiChart(
    song: SongInfo,
    difficulty: Difficulty,
    actualDurationSec: number
): GeneratedChart {
    // 偽りの世界を壊せ (Pack B): 180 BPM high-energy Metalcore / J-Rock (0.3333s / beat, 1.3333s / bar)
    const duration = Math.max(55, Math.min(actualDurationSec - 1.5, 90.5));
    const rng = createRng(`${song.id}:${difficulty}:itsuwari_v1`);
    const beatDur = 60 / 180; // ~0.3333s
    const eighthDur = beatDur / 2; // ~0.1667s

    // Enemy raids: Pack B ("低" threat), Expert strictly matches Hard's raid count & stats!
    const raidSchedule: number[] =
        difficulty === "easy"
            ? [24.0, 62.0]
            : difficulty === "normal"
            ? [20.0, 48.0, 72.0]
            : [18.0, 42.0, 62.0, 76.0];

    const raids: EnemyRaidSpec[] = raidSchedule
        .filter((t) => t < duration - 9)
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
                maxHp: difficulty === "easy" ? 5 : difficulty === "normal" ? 6 : difficulty === "hard" ? 7 : 12,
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

    // Blazing guitar solo cascade (1:11.5 - 1:16.75)
    const soloSeq: (0 | 1 | 2 | 3)[] = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0, 2, 1, 3];
    let soloIdx = 0;

    const totalEighths = Math.floor((duration - 0.8) / eighthDur);
    let outroPlaced = false;

    for (let step = 6; step <= totalEighths; step++) {
        const time = step * eighthDur;
        if (time > duration - 0.6) break;

        const isQuarter = step % 2 === 0;
        const eighthInBar = step % 8;
        const isDownbeat = eighthInBar === 0;
        const isBackbeat = eighthInBar === 4;

        // Exact 183 BPM sections of 運命を塗り替えて
        const isScreamIntro = time < 10.5;
        const isVerse = time >= 10.5 && time < 31.5;
        const isPreChorus = time >= 31.5 && time < 40.0;
        const isChorus1 = time >= 40.0 && time < 61.0;
        const isBreakdown = time >= 61.0 && time < 71.5;
        const isGuitarSolo = time >= 71.5 && time < 76.75;
        const isFinalChorus = time >= 76.75 && time < 88.2;

        if (time >= 88.2) {
            if (!outroPlaced) {
                pushNote(time, 0);
                pushNote(time, 3);
                outroPlaced = true;
            }
            break;
        }

        // Shredding Guitar Solo (1:11.5 - 1:16.75)
        if (isGuitarSolo && (difficulty === "hard" || difficulty === "expert")) {
            const playSolo = difficulty === "hard" ? isQuarter || eighthInBar === 3 || eighthInBar === 7 : true;
            if (!playSolo) continue;
            pushNote(time, soloSeq[soloIdx % soloSeq.length]);
            soloIdx++;
            continue;
        }

        // Metalcore Breakdown (1:01.0 - 1:11.5): heavy half-time chug chords!
        if (isBreakdown) {
            if (!isQuarter) continue;
            if (isDownbeat || isBackbeat) {
                pushNote(time, isDownbeat ? 0 : 1);
                if (difficulty !== "easy") pushNote(time, isDownbeat ? 3 : 2);
            } else if (difficulty === "hard" || difficulty === "expert") {
                pushNote(time, preferLeft ? pickLeft() : pickRight());
                preferLeft = !preferLeft;
            }
            continue;
        }

        let spawnChance = 0;
        if (difficulty === "easy") {
            if (!isQuarter) continue;
            if (isScreamIntro) spawnChance = isDownbeat ? 0.78 : 0.15;
            else if (isChorus1 || isFinalChorus) spawnChance = isDownbeat || isBackbeat ? 0.92 : 0.45;
            else if (isPreChorus) spawnChance = isDownbeat || isBackbeat ? 0.82 : 0.3;
            else spawnChance = isDownbeat || isBackbeat ? 0.75 : 0.22;
        } else if (difficulty === "normal") {
            if (!isQuarter) {
                spawnChance = (isChorus1 || isFinalChorus) && (eighthInBar === 3 || eighthInBar === 7) ? 0.28 : 0;
            } else if (isScreamIntro) {
                spawnChance = isDownbeat || isBackbeat ? 0.88 : 0.35;
            } else if (isChorus1 || isFinalChorus) {
                spawnChance = 0.92;
            } else {
                spawnChance = isVerse ? 0.78 : 0.86;
            }
        } else if (difficulty === "hard") {
            if (isQuarter) {
                spawnChance = isChorus1 || isFinalChorus ? 0.96 : 0.84;
            } else {
                spawnChance = isChorus1 || isFinalChorus ? 0.48 : isPreChorus ? 0.38 : 0.25;
            }
        } else {
            spawnChance = isQuarter ? 0.98 : 0.72;
        }

        if (rng() > spawnChance) continue;

        const isChorus = isChorus1 || isFinalChorus;
        const chordChance =
            difficulty === "easy"
                ? isChorus && isDownbeat
                    ? 0.22
                    : 0.0
                : difficulty === "normal"
                ? isChorus && isDownbeat
                    ? 0.48
                    : isDownbeat && isScreamIntro
                    ? 0.3
                    : 0.0
                : isChorus && isDownbeat
                ? 0.65
                : isDownbeat && (isScreamIntro || isPreChorus)
                ? 0.38
                : 0.0;

        if (rng() < chordChance) {
            pushNote(time, pickLeft());
            pushNote(time, pickRight());
        } else {
            if (rng() < 0.76) preferLeft = !preferLeft;
            pushNote(time, preferLeft ? pickLeft() : pickRight());
        }
    }

    const unmeiMusicalConfig: ExpertMusicalConfig = {
        // 運命を塗り替えて (183 BPM): Rock/Metalcore buildups, soaring choruses, breakdown & shredding guitar solo!
        style: "unmei",
        buildupStarts: [37.38, 74.18],
        chorusMotifStarts: [40.0, 50.5, 76.75],
        quietWindows: [[10.5, 15.8]],
        soloWindows: [[71.5, 76.75]],
    };

    const finalNotes =
        difficulty === "expert"
            ? applyExpertHoldNotes(notes, beatDur, duration - 0.8, rng, unmeiMusicalConfig)
            : polishLowerDifficultyChart(notes, difficulty, beatDur, duration - 0.8, unmeiMusicalConfig);

    return {
        notes: finalNotes,
        raids,
        totalDuration: duration + 2.0,
    };
}

const START_SAFE_MARGIN_SEC = 1.8;
const END_SAFE_MARGIN_SEC = 2.2;

function trimChartMargins(
    notes: ChartNote[],
    rawTotalDuration: number,
    actualDurationSec: number
): { notes: ChartNote[]; totalDuration: number } {
    const baseTotal = Math.max(rawTotalDuration, actualDurationSec);
    const maxNoteEnd = Math.max(START_SAFE_MARGIN_SEC + 5, baseTotal - END_SAFE_MARGIN_SEC);

    const trimmed: ChartNote[] = [];
    let lastNoteEnd = START_SAFE_MARGIN_SEC;

    for (const n of notes) {
        if (n.time < START_SAFE_MARGIN_SEC || n.time > maxNoteEnd) continue;
        if (n.duration && n.duration > 0) {
            const clampedDur = Math.min(n.duration, maxNoteEnd - n.time);
            if (clampedDur >= 0.25) {
                trimmed.push({ ...n, duration: clampedDur });
                lastNoteEnd = Math.max(lastNoteEnd, n.time + clampedDur);
            } else {
                const { duration: _d, endLane: _e, curveKind: _c, curvePeakLane: _p, ...tapOnly } = n;
                trimmed.push(tapOnly);
                lastNoteEnd = Math.max(lastNoteEnd, n.time);
            }
        } else {
            trimmed.push(n);
            lastNoteEnd = Math.max(lastNoteEnd, n.time);
        }
    }

    const finalTotalDuration = Math.max(rawTotalDuration, lastNoteEnd + END_SAFE_MARGIN_SEC);
    return { notes: trimmed, totalDuration: finalTotalDuration };
}

export function generateChart(
    song: SongInfo,
    difficulty: Difficulty,
    actualDurationSec: number,
    audioAnalysis?: SongAudioAnalysis | null
): GeneratedChart {
    let generated: GeneratedChart;
    if (song.audioTrack === "seijaku") {
        generated = generateSeijakuChart(song, difficulty, actualDurationSec);
    } else if (song.audioTrack === "unmei") {
        generated = generateUnmeiChart(song, difficulty, actualDurationSec);
    } else if (song.audioTrack === "packC") {
        generated = generatePackCChart(song, difficulty, actualDurationSec);
    } else if (song.audioTrack === "tokoyo") {
        generated = generateTokoyoChart(song, difficulty, actualDurationSec);
    } else if (song.audioTrack === "geometricTides") {
        generated = generateGeometricTidesChart(song, difficulty, actualDurationSec);
    } else {
        generated = generateDefaultMainChart(song, difficulty, actualDurationSec);
    }

    // When real decoded audio analysis is available, compile sample-accurate sound-synced notes
    // locked to the song's true beat offset, onsets, pitch contour, and sustained holds!
    if (audioAnalysis && audioAnalysis.onsets.length >= 25) {
        const syncedNotes = compileAudioSyncedNotes(song, difficulty, audioAnalysis);
        if (syncedNotes.length >= 20) {
            const playable = enforceTwoFingerPlayable(syncedNotes);
            const margined = trimChartMargins(playable, generated.totalDuration, actualDurationSec);
            return {
                ...generated,
                notes: margined.notes,
                totalDuration: margined.totalDuration,
                beatOffsetSec: audioAnalysis.beatOffsetSec,
            };
        }
    }

    const playable = enforceTwoFingerPlayable(generated.notes);
    const margined = trimChartMargins(playable, generated.totalDuration, actualDurationSec);
    return {
        ...generated,
        notes: margined.notes,
        totalDuration: margined.totalDuration,
        beatOffsetSec: 0,
    };
}

function generateDefaultMainChart(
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
            difficulty === "easy" ? 5 :
            difficulty === "normal" ? 6 :
            difficulty === "hard" ? 7 : 12;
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

    const stepSubdivision = difficulty === "hard" || difficulty === "expert" ? 2 : 1; // 8th notes on Hard/Expert, quarter beats on Easy/Normal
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
        } else if (difficulty === "hard") {
            // Hard: quarter beats + 8th note runs in chorus & drop
            if (isQuarterBeat) {
                spawnChance = isChorus || isDrop ? 0.96 : 0.82;
            } else {
                spawnChance = isChorus ? 0.48 : isDrop ? 0.55 : isPreChorus ? 0.28 : 0.16;
            }
        } else {
            // Expert: intense 8th-note streams + hold notes applied below
            if (isQuarterBeat) {
                spawnChance = isChorus || isDrop ? 0.99 : 0.92;
            } else {
                spawnChance = isChorus ? 0.72 : isDrop ? 0.78 : isPreChorus ? 0.52 : 0.36;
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

    const finalNotes =
        difficulty === "expert"
            ? applyExpertHoldNotes(notes, beatDur, duration - 1.2, rng, {
                  // main_song.mp3 (158 BPM): River Breeze vs Coral Carnival distinct style!
                  style: song.id === "river-breeze" ? "river" : "carnival",
                  buildupStarts: [34.16, 59.96],
                  chorusMotifStarts: [37.2, 63.0],
                  quietWindows: [[0.0, 5.5]],
              })
            : notes;

    return {
        notes: finalNotes,
        raids,
        totalDuration: duration + 2.0,
    };
}
