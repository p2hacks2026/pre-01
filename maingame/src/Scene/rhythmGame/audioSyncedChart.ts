import type { Difficulty, SongInfo } from "../rhythmSelect/songs.ts";
import type { MusicalOnset, SongAudioAnalysis } from "./audioAnalyzer.ts";
import type { ChartNote, HoldCurveKind } from "./chartGenerator.ts";

interface DifficultyProfile {
    minGapSec: number;
    quarterThresh: number;
    eighthThresh: number;
    sixteenthThresh: number;
    allowSixteenths: boolean;
    minHoldBeats: number;
    maxHoldBeats: number;
    allowDiagonalHolds: boolean;
    allowCurvedHolds: boolean;
    allowOppositeHandDuringHold: boolean;
    chordStrengthThresh: number;
    allowChords: boolean;
    /** Target max notes/sec cap so high-BPM tracks never become unreadable spam */
    maxLocalNps: number;
}

function getProfile(difficulty: Difficulty, bpm: number): DifficultyProfile {
    const fastScale = bpm >= 165 ? 1.08 : 1.0;
    switch (difficulty) {
        case "easy":
            return {
                minGapSec: Math.max(0.42, (60 / bpm) * 0.92),
                quarterThresh: 0.24,
                eighthThresh: 0.64,
                sixteenthThresh: 99,
                allowSixteenths: false,
                minHoldBeats: 1.45,
                maxHoldBeats: 2.5,
                allowDiagonalHolds: false,
                allowCurvedHolds: false,
                allowOppositeHandDuringHold: false,
                chordStrengthThresh: 0.94,
                allowChords: false,
                maxLocalNps: 2.4,
            };
        case "normal":
            return {
                minGapSec: Math.max(0.24, (60 / bpm) * 0.48),
                quarterThresh: 0.18,
                eighthThresh: 0.36 * fastScale,
                sixteenthThresh: 99,
                allowSixteenths: false,
                minHoldBeats: 0.95,
                maxHoldBeats: 3.0,
                allowDiagonalHolds: false,
                allowCurvedHolds: false,
                allowOppositeHandDuringHold: false,
                chordStrengthThresh: 0.80,
                allowChords: true,
                maxLocalNps: 4.0,
            };
        case "hard":
            return {
                minGapSec: Math.max(0.145, (60 / bpm) * 0.24),
                quarterThresh: 0.14,
                eighthThresh: 0.24 * fastScale,
                sixteenthThresh: 0.62 * fastScale,
                allowSixteenths: true,
                minHoldBeats: 0.72,
                maxHoldBeats: 3.25,
                allowDiagonalHolds: true,
                allowCurvedHolds: false,
                allowOppositeHandDuringHold: true,
                chordStrengthThresh: 0.68,
                allowChords: true,
                maxLocalNps: 6.2,
            };
        case "expert":
            return {
                minGapSec: Math.max(0.082, (60 / bpm) * 0.22),
                quarterThresh: 0.08,
                eighthThresh: 0.12 * fastScale,
                sixteenthThresh: 0.26 * fastScale,
                allowSixteenths: true,
                minHoldBeats: 0.72,
                maxHoldBeats: 3.5,
                allowDiagonalHolds: true,
                allowCurvedHolds: true,
                allowOppositeHandDuringHold: true,
                chordStrengthThresh: 0.48,
                allowChords: true,
                maxLocalNps: 12.5,
            };
    }
}

function clampLane(v: number): 0 | 1 | 2 | 3 {
    const r = Math.round(v);
    if (r <= 0) return 0;
    if (r >= 3) return 3;
    return r as 1 | 2;
}

/**
 * Compiles a musical, sample-accurate chart directly from real decoded audio onsets:
 * - Only places notes where actual sound events occur (zero phantom notes in breaks/rests)
 * - Mirrors vocal/arpeggio pitch contour with natural left-to-right lane flow
 * - Turns sustained vocals & chords into exact-length holds (and curved holds on Expert)
 * - Places 2-hand simultaneous chords on genuine kick+vocal/snare accent impacts
 * - Respects strict 2-finger playability (left hand = lanes 0-1, right hand = lanes 2-3)
 */
export function compileAudioSyncedNotes(
    _song: SongInfo,
    difficulty: Difficulty,
    analysis: SongAudioAnalysis
): ChartNote[] {
    const profile = getProfile(difficulty, analysis.bpm);
    const beatSec = analysis.beatSec;

    // 1. Filter onsets according to difficulty sensitivity & real musical hierarchy
    const selected: MusicalOnset[] = [];
    const recentTimes: number[] = [];

    for (const onset of analysis.onsets) {
        const isQuarter = onset.stepInBar % 4 === 0;
        const isEighth = onset.stepInBar % 2 === 0;

        if (!isEighth && !profile.allowSixteenths) continue;

        // Slightly lower 16th threshold during high-energy drops/choruses, stricter during calm verses
        const energyBoost = onset.sectionEnergy > 0.65 ? 0.88 : onset.sectionEnergy < 0.35 ? 1.18 : 1.0;
        const thresh = isQuarter
            ? profile.quarterThresh
            : isEighth
            ? profile.eighthThresh * energyBoost
            : profile.sixteenthThresh * energyBoost;

        if (onset.strength < thresh) continue;

        // Minimum spacing guard
        if (selected.length > 0) {
            const prev = selected[selected.length - 1];
            const gap = onset.time - prev.time;
            if (gap < profile.minGapSec) {
                // If this new onset is on a stronger beat and much more prominent, replace the weaker pickup
                if (isQuarter && prev.stepInBar % 4 !== 0 && onset.strength > prev.strength + 0.12) {
                    selected[selected.length - 1] = onset;
                    recentTimes[recentTimes.length - 1] = onset.time;
                }
                continue;
            }
        }

        // Rolling 1.0s density cap so fast 174-183 BPM tracks stay crisp & enjoyable
        while (recentTimes.length > 0 && onset.time - recentTimes[0] > 1.0) {
            recentTimes.shift();
        }
        if (recentTimes.length >= profile.maxLocalNps && !isQuarter) {
            continue;
        }

        selected.push(onset);
        recentTimes.push(onset.time);
    }

    // 2. Assign musical lanes, holds, curved holds, and 2-hand chords
    const notes: ChartNote[] = [];
    let nextId = 1;

    // Track each hand's busy-until time & last lane for ergonomic 2-finger flow
    let leftBusyUntil = -1;
    let rightBusyUntil = -1;
    let lastLane: 0 | 1 | 2 | 3 = 1;
    let lastLeftLane: 0 | 1 = 0;
    let lastRightLane: 2 | 3 = 2;
    let lastHand: "left" | "right" = "right";
    let lastPitch = 0.5;
    let lastNoteTime = -10;
    let lastChordTime = -10;

    const pickLaneForHand = (
        hand: "left" | "right",
        pitchNorm: number,
        onsetTime: number
    ): 0 | 1 | 2 | 3 => {
        if (hand === "left") {
            const preferred: 0 | 1 = pitchNorm >= 0.42 ? 1 : 0;
            // Avoid tight same-lane vertical repeat
            if (preferred === lastLeftLane && onsetTime - lastNoteTime < 0.28) {
                return preferred === 0 ? 1 : 0;
            }
            return preferred;
        } else {
            const preferred: 2 | 3 = pitchNorm >= 0.62 ? 3 : 2;
            if (preferred === lastRightLane && onsetTime - lastNoteTime < 0.28) {
                return preferred === 2 ? 3 : 2;
            }
            return preferred;
        }
    };

    for (let i = 0; i < selected.length; i++) {
        const o = selected[i];
        const nextOnset = selected[i + 1];
        const leftFree = o.time >= leftBusyUntil + 0.08;
        const rightFree = o.time >= rightBusyUntil + 0.08;

        if (!leftFree && !rightFree) continue;

        // If a hold is active on one hand and difficulty forbids opposite-hand taps, skip
        if ((!leftFree || !rightFree) && !profile.allowOppositeHandDuringHold) {
            continue;
        }

        // Compute available hold duration before next onset (or before same-hand conflict)
        const desiredHoldBeats = o.sustainSec / beatSec;
        const canHold =
            desiredHoldBeats >= profile.minHoldBeats &&
            (o.band === "vocal" || o.band === "accent" || o.isMelodicSustainPassage);

        let holdDur = 0;
        if (canHold) {
            const maxAllowed = Math.min(o.sustainSec, profile.maxHoldBeats * beatSec);
            if (!profile.allowOppositeHandDuringHold && nextOnset) {
                // End cleanly before next note on Easy/Normal
                const room = nextOnset.time - o.time - beatSec * 0.25;
                if (room >= profile.minHoldBeats * beatSec) {
                    holdDur = Math.min(maxAllowed, room);
                }
            } else {
                // On Hard/Expert, allow full expressive sustain while the opposite hand plays!
                // If this is a soaring melodic sustain passage, let the hold breathe!
                holdDur = maxAllowed;
            }
        }

        // Case A: Strong 2-hand simultaneous accent chord (chorus downbeat / drop impact)
        const chordCooldown = difficulty === "expert" ? beatSec * 0.92 : beatSec * 1.45;
        const wantsChord =
            profile.allowChords &&
            leftFree &&
            rightFree &&
            (o.isStrongAccent || (difficulty === "expert" && o.stepInBar % 4 === 0 && o.sectionEnergy >= 0.58)) &&
            o.strength >= profile.chordStrengthThresh &&
            o.time - lastChordTime >= chordCooldown;

        if (wantsChord) {
            const lLane: 0 | 1 = o.stepInBar === 0 ? 0 : o.pitchNorm > 0.5 ? 1 : 0;
            const rLane: 2 | 3 = o.stepInBar === 0 ? 3 : o.pitchNorm > 0.5 ? 3 : 2;

            // Soaring intro/chorus chord hold (just like HOT intro 0:05-0:11!)
            const chordHoldDur =
                o.isMelodicSustainPassage && holdDur >= beatSec * 1.0 ? holdDur : 0;

            notes.push({
                id: nextId++,
                time: o.time,
                lane: lLane,
                ...(chordHoldDur > 0 ? { duration: chordHoldDur, curveKind: "straight" as HoldCurveKind } : {}),
                hit: false,
                missed: false,
                suppressed: false,
            });
            notes.push({
                id: nextId++,
                time: o.time,
                lane: rLane,
                ...(chordHoldDur > 0 ? { duration: chordHoldDur, curveKind: "straight" as HoldCurveKind } : {}),
                hit: false,
                missed: false,
                suppressed: false,
            });

            if (chordHoldDur > 0) {
                leftBusyUntil = o.time + chordHoldDur;
                rightBusyUntil = o.time + chordHoldDur;
            }
            lastLeftLane = lLane;
            lastRightLane = rLane;
            lastLane = rLane;
            lastChordTime = o.time;
            lastNoteTime = o.time;
            lastPitch = o.pitchNorm;
            continue;
        }

        // Case B: Single tap or expressive hold/curved-hold following real pitch contour
        let hand: "left" | "right";
        if (!leftFree) {
            hand = "right";
        } else if (!rightFree) {
            hand = "left";
        } else if (o.time - lastNoteTime < beatSec * 0.6) {
            // Fast 8th/16th passages: alternate hands naturally for smooth 2-finger flow
            hand = lastHand === "left" ? "right" : "left";
        } else {
            // Moderate passages: map pitch contour directly across the 4 lanes (low=left, high=right)
            const pitchDelta = o.pitchNorm - lastPitch;
            if (Math.abs(pitchDelta) >= 0.14) {
                const targetLane = clampLane(lastLane + (pitchDelta > 0 ? 1 : -1));
                hand = targetLane <= 1 ? "left" : "right";
            } else {
                hand = o.pitchNorm >= 0.5 ? "right" : "left";
                // Gently alternate if same hand just played
                if (hand === lastHand && o.time - lastNoteTime < beatSec * 1.1) {
                    hand = lastHand === "left" ? "right" : "left";
                }
            }
        }

        const lane = pickLaneForHand(hand, o.pitchNorm, o.time);

        // Build curved or diagonal hold path if this note is a sustained vocal/synth
        let curveKind: HoldCurveKind | undefined;
        let endLane: 0 | 1 | 2 | 3 | undefined;
        let curvePeakLane: number | undefined;

        if (holdDur > 0) {
            curveKind = "straight";
            const contour = o.sustainPitchContour;
            const contourDelta =
                contour.length >= 2 ? contour[contour.length - 1] - contour[0] : 0;

            if (profile.allowCurvedHolds && holdDur >= beatSec * 1.0 && Math.abs(contourDelta) >= 0.12) {
                const otherLaneInHand: 0 | 1 | 2 | 3 =
                    hand === "left" ? (lane === 0 ? 1 : 0) : (lane === 2 ? 3 : 2);
                if (o.isMelodicSustainPassage && leftFree && rightFree) {
                    // Sweeping arch across lanes during a soaring melodic sustain passage
                    const dir = contourDelta > 0 ? 1 : -1;
                    const targetEnd = clampLane(lane + dir * 2);
                    curveKind = "curve";
                    endLane = targetEnd;
                    curvePeakLane = Math.max(0, Math.min(3, (lane + targetEnd) * 0.5 + (dir > 0 ? 0.45 : -0.45)));
                    leftBusyUntil = Math.max(leftBusyUntil, o.time + holdDur * 0.85);
                    rightBusyUntil = Math.max(rightBusyUntil, o.time + holdDur * 0.85);
                } else if (holdDur >= beatSec * 1.45) {
                    // S-wave vocal vibrato curve within this hand's 2 lanes (opposite hand stays 100% free!)
                    curveKind = "curve";
                    endLane = lane;
                    curvePeakLane = otherLaneInHand;
                } else {
                    // Smooth diagonal slide within this hand's 2 lanes
                    curveKind = "diagonal";
                    endLane = otherLaneInHand;
                }
            } else if (profile.allowDiagonalHolds && holdDur >= beatSec * 1.1 && Math.abs(contourDelta) >= 0.18) {
                const otherLaneInHand: 0 | 1 | 2 | 3 =
                    hand === "left" ? (lane === 0 ? 1 : 0) : (lane === 2 ? 3 : 2);
                curveKind = "diagonal";
                endLane = otherLaneInHand;
            }
        }

        notes.push({
            id: nextId++,
            time: o.time,
            lane,
            ...(holdDur > 0 ? { duration: holdDur, curveKind } : {}),
            ...(endLane !== undefined && endLane !== lane ? { endLane } : {}),
            ...(curvePeakLane !== undefined ? { curvePeakLane } : {}),
            hit: false,
            missed: false,
            suppressed: false,
        });

        if (holdDur > 0) {
            if (hand === "left") leftBusyUntil = Math.max(leftBusyUntil, o.time + holdDur);
            else rightBusyUntil = Math.max(rightBusyUntil, o.time + holdDur);
        }

        lastHand = hand;
        lastLane = endLane ?? lane;
        if (hand === "left") lastLeftLane = (endLane !== undefined && endLane <= 1 ? endLane : lane) as 0 | 1;
        else lastRightLane = (endLane !== undefined && endLane >= 2 ? endLane : lane) as 2 | 3;
        lastNoteTime = o.time;
        lastPitch = o.pitchNorm;
    }

    return notes;
}
