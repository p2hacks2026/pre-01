import type { SongAudioTrack } from "../rhythmSelect/songs.ts";

export type OnsetBand = "kick" | "vocal" | "arp" | "accent";

export interface MusicalOnset {
    /** Sample-accurate time in seconds (snapped to the song's true beat grid) */
    time: number;
    /** 16th-note grid index relative to beatOffsetSec (0 = beat 1, 4 = beat 2, etc.) */
    gridIndex: number;
    /** 0..15 position within a 4/4 measure */
    stepInBar: number;
    /** Normalized musical prominence (0..1) */
    strength: number;
    /** Local section energy (0 = quiet/calm, 1 = full chorus/drop) */
    sectionEnergy: number;
    /** Dominant frequency band driving this sound */
    band: OnsetBand;
    /** Estimated pitch/register contour (0 = low/warm, 1 = high/bright) */
    pitchNorm: number;
    /** Sustained note length in seconds (0 if percussive/staccato, >0 if held vocal/chord) */
    sustainSec: number;
    /** Pitch contour samples across the sustain window (0..1 each) for curved hold direction */
    sustainPitchContour: number[];
    /** True when strong low+mid impact occurs on a major beat (ideal for 2-hand chord) */
    isStrongAccent: boolean;
    /** True when the surrounding 1.2s is a melodic/vocal sustain passage with little percussion */
    isMelodicSustainPassage: boolean;
}

export interface SongAudioAnalysis {
    track: SongAudioTrack;
    durationSec: number;
    bpm: number;
    beatSec: number;
    /** Exact offset of beat 1 in seconds, measured directly on the decoded AudioBuffer */
    beatOffsetSec: number;
    onsets: MusicalOnset[];
}

const analysisCache = new Map<SongAudioTrack, SongAudioAnalysis>();

export function getCachedAudioAnalysis(track: SongAudioTrack): SongAudioAnalysis | null {
    return analysisCache.get(track) ?? null;
}

/**
 * Fast, sample-accurate DSP analyzer running directly on the decoded Web Audio AudioBuffer.
 * Extracts:
 *  - Exact 1st-beat offset (eliminating MP3 priming delay & start-silence drift)
 *  - Multi-band onset strength (low=kick/bass, mid=vocal/melody/snare, high=hi-hat/arp)
 *  - Real sustained vocal/chord durations for hold & curved-hold notes
 *  - Pitch/brightness contour for musical left-right lane movement
 *  - True silence/break detection so notes never appear during rests
 */
export function analyzeSongAudioBuffer(
    track: SongAudioTrack,
    buffer: AudioBuffer,
    nominalBpm: number
): SongAudioAnalysis {
    const cached = analysisCache.get(track);
    if (cached && Math.abs(cached.durationSec - buffer.duration) < 0.25) {
        return cached;
    }

    const srcRate = buffer.sampleRate;
    const totalSamples = buffer.length;
    const durationSec = buffer.duration;

    // 1. Downmix to mono & downsample ~4x to ~11kHz for fast, crisp multi-band DSP (<25ms)
    const decimate = Math.max(1, Math.round(srcRate / 11025));
    const fs = srcRate / decimate;
    const monoLen = Math.floor(totalSamples / decimate);
    const mono = new Float32Array(monoLen);

    const ch0 = buffer.getChannelData(0);
    const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
    if (ch1) {
        for (let i = 0; i < monoLen; i++) {
            const idx = i * decimate;
            mono[i] = 0.5 * (ch0[idx] + ch1[idx]);
        }
    } else {
        for (let i = 0; i < monoLen; i++) {
            mono[i] = ch0[i * decimate];
        }
    }

    // 2. Single-pass 3-band recursive filterbank (Low <180Hz, Mid 260-2400Hz, High >2600Hz)
    //    computed into 10ms frames (100 fps)
    const hopSamples = Math.max(1, Math.round(fs * 0.01));
    const hopSec = hopSamples / fs;
    const numFrames = Math.floor(monoLen / hopSamples);

    const lowE = new Float32Array(numFrames);
    const midE = new Float32Array(numFrames);
    const highE = new Float32Array(numFrames);
    const totalRms = new Float32Array(numFrames);
    const midZcr = new Float32Array(numFrames);

    // One-pole lowpass coefficients: alpha = 1 - exp(-2*pi*fc/fs)
    const aLow = 1 - Math.exp((-2 * Math.PI * 180) / fs);
    const aMidLo = 1 - Math.exp((-2 * Math.PI * 260) / fs);
    const aMidHi = 1 - Math.exp((-2 * Math.PI * 2400) / fs);

    let lpLow = 0;
    let lpMidLo = 0;
    let lpMidHi = 0;
    let prevMid = 0;

    for (let f = 0; f < numFrames; f++) {
        let sumLow = 0;
        let sumMid = 0;
        let sumHigh = 0;
        let sumTot = 0;
        let zc = 0;
        const base = f * hopSamples;
        for (let j = 0; j < hopSamples; j++) {
            const x = mono[base + j];
            lpLow += aLow * (x - lpLow);
            lpMidLo += aMidLo * (x - lpMidLo);
            lpMidHi += aMidHi * (x - lpMidHi);

            const low = lpLow;
            const mid = lpMidHi - lpMidLo;
            const high = x - lpMidHi;

            sumLow += low * low;
            sumMid += mid * mid;
            sumHigh += high * high;
            sumTot += x * x;

            if ((mid >= 0 && prevMid < 0) || (mid < 0 && prevMid >= 0)) {
                zc++;
            }
            prevMid = mid;
        }
        const inv = 1 / hopSamples;
        lowE[f] = Math.sqrt(sumLow * inv);
        midE[f] = Math.sqrt(sumMid * inv);
        highE[f] = Math.sqrt(sumHigh * inv);
        totalRms[f] = Math.sqrt(sumTot * inv);
        midZcr[f] = zc * inv; // ~0.04..0.38 proportional to mid-band center frequency
    }

    // 3. Log-compressed half-wave-rectified onset flux per band
    const lowFlux = new Float32Array(numFrames);
    const midFlux = new Float32Array(numFrames);
    const highFlux = new Float32Array(numFrames);
    const combinedFlux = new Float32Array(numFrames);

    const logComp = (v: number): number => Math.log(1 + 28 * v);

    for (let f = 2; f < numFrames; f++) {
        const dl = Math.max(0, logComp(lowE[f]) - logComp(0.5 * (lowE[f - 1] + lowE[f - 2])));
        const dm = Math.max(0, logComp(midE[f]) - logComp(0.5 * (midE[f - 1] + midE[f - 2])));
        const dh = Math.max(0, logComp(highE[f]) - logComp(0.5 * (highE[f - 1] + highE[f - 2])));
        lowFlux[f] = dl;
        midFlux[f] = dm;
        highFlux[f] = dh;
        combinedFlux[f] = dl * 1.15 + dm * 0.95 + dh * 0.45;
    }

    // Global RMS 90th percentile for robust silence & energy normalization
    const sortedRms = Float32Array.from(totalRms).sort();
    const rmsP90 = Math.max(0.015, sortedRms[Math.floor(numFrames * 0.9)] || 0.1);
    const silenceFloor = rmsP90 * 0.085;

    // 4. Find exact first-beat offset (phase) by correlating combinedFlux against the nominal BPM grid
    const beatSec = 60 / nominalBpm;
    const phaseSteps = Math.max(40, Math.round(beatSec / 0.004)); // ~4ms resolution
    let bestPhase = 0;
    let bestScore = -1;

    // Evaluate across the active middle 80% of the song for rock-solid phase lock
    const evalStart = Math.min(durationSec * 0.12, 8);
    const evalEnd = Math.max(evalStart + 10, durationSec - 4);

    for (let s = 0; s < phaseSteps; s++) {
        const phase = (s / phaseSteps) * beatSec;
        let score = 0;
        let k = Math.ceil((evalStart - phase) / beatSec);
        while (true) {
            const bt = phase + k * beatSec;
            if (bt >= evalEnd) break;
            const fi = Math.round(bt / hopSec);
            if (fi >= 1 && fi < numFrames - 1) {
                // Strong weight on beat (kick/snare), smaller weight on off-beat 8th
                const peak = Math.max(combinedFlux[fi - 1], combinedFlux[fi], combinedFlux[fi + 1]);
                score += peak * (k % 2 === 0 ? 1.15 : 1.0);
            }
            const halfFi = Math.round((bt + beatSec * 0.5) / hopSec);
            if (halfFi >= 1 && halfFi < numFrames - 1) {
                const halfPeak = Math.max(combinedFlux[halfFi - 1], combinedFlux[halfFi], combinedFlux[halfFi + 1]);
                score += halfPeak * 0.32;
            }
            k++;
        }
        if (score > bestScore) {
            bestScore = score;
            bestPhase = phase;
        }
    }

    // Fine-refine phase within ±12ms at 1ms steps
    const coarsePhase = bestPhase;
    for (let deltaMs = -12; deltaMs <= 12; deltaMs++) {
        const phase = ((coarsePhase + deltaMs * 0.001) % beatSec + beatSec) % beatSec;
        let score = 0;
        let k = Math.ceil((evalStart - phase) / beatSec);
        while (true) {
            const bt = phase + k * beatSec;
            if (bt >= evalEnd) break;
            const fi = Math.round(bt / hopSec);
            if (fi >= 0 && fi < numFrames) {
                score += combinedFlux[fi] * (k % 2 === 0 ? 1.15 : 1.0);
            }
            k++;
        }
        if (score > bestScore) {
            bestScore = score;
            bestPhase = phase;
        }
    }

    // 5. Compute rolling 2-second section energy & local adaptive onset baselines
    const winFrames = Math.max(10, Math.round(1.0 / hopSec)); // ±1.0s
    const sectionEnergyArr = new Float32Array(numFrames);
    const localFluxMean = new Float32Array(numFrames);
    const localLowFluxMean = new Float32Array(numFrames);

    // Prefix sums for O(N) rolling averages
    const prefRms = new Float64Array(numFrames + 1);
    const prefFlux = new Float64Array(numFrames + 1);
    const prefLowFlux = new Float64Array(numFrames + 1);
    for (let f = 0; f < numFrames; f++) {
        prefRms[f + 1] = prefRms[f] + totalRms[f];
        prefFlux[f + 1] = prefFlux[f] + combinedFlux[f];
        prefLowFlux[f + 1] = prefLowFlux[f] + lowFlux[f];
    }

    for (let f = 0; f < numFrames; f++) {
        const lo = Math.max(0, f - winFrames);
        const hi = Math.min(numFrames, f + winFrames);
        const cnt = Math.max(1, hi - lo);
        sectionEnergyArr[f] = Math.min(1, (prefRms[hi] - prefRms[lo]) / cnt / rmsP90);
        localFluxMean[f] = (prefFlux[hi] - prefFlux[lo]) / cnt;
        localLowFluxMean[f] = (prefLowFlux[hi] - prefLowFlux[lo]) / cnt;
    }

    // Compute pitch/brightness percentile range for clean 0..1 normalization
    const pitchRaw = new Float32Array(numFrames);
    for (let f = 0; f < numFrames; f++) {
        const bright = highE[f] / (lowE[f] + midE[f] + 1e-4);
        pitchRaw[f] = midZcr[f] * 2.2 + Math.min(1.5, bright) * 0.35;
    }
    const sortedPitch = Float32Array.from(pitchRaw).sort();
    const pitchP15 = sortedPitch[Math.floor(numFrames * 0.15)] || 0.1;
    const pitchP85 = Math.max(pitchP15 + 0.05, sortedPitch[Math.floor(numFrames * 0.85)] || 0.6);

    const getPitchNormAt = (fi: number): number => {
        const c = Math.max(0, Math.min(numFrames - 1, fi));
        const avg =
            (pitchRaw[Math.max(0, c - 1)] + pitchRaw[c] * 2 + pitchRaw[Math.min(numFrames - 1, c + 1)]) * 0.25;
        return Math.max(0, Math.min(1, (avg - pitchP15) / (pitchP85 - pitchP15)));
    };

    // 6. Quantize & extract every real musical onset onto the exact 16th-note grid
    const stepSec = beatSec / 4;
    const totalGridSteps = Math.floor((durationSec - 0.8 - bestPhase) / stepSec);
    const searchHalfFrames = Math.max(1, Math.min(3, Math.round((stepSec * 0.36) / hopSec)));

    const rawOnsets: MusicalOnset[] = [];
    const globalFluxSorted = Float32Array.from(combinedFlux).sort();
    const fluxP85 = Math.max(0.05, globalFluxSorted[Math.floor(numFrames * 0.85)] || 0.25);

    for (let g = 0; g <= totalGridSteps; g++) {
        const t = bestPhase + g * stepSec;
        // Leave clean breathing room after the opening countdown and before the GAME CLEAR finish
        if (t < 1.8 || t > durationSec - 2.4) continue;

        const fi = Math.round(t / hopSec);
        if (fi < 2 || fi >= numFrames - 2) continue;

        // Check if this moment is in a silent break / rest
        let localMaxRms = 0;
        let peakLow = 0;
        let peakMid = 0;
        let peakHigh = 0;
        let peakComb = 0;
        let peakFi = fi;

        for (let d = -searchHalfFrames; d <= searchHalfFrames; d++) {
            const idx = fi + d;
            if (idx < 0 || idx >= numFrames) continue;
            if (totalRms[idx] > localMaxRms) localMaxRms = totalRms[idx];
            if (lowFlux[idx] > peakLow) peakLow = lowFlux[idx];
            if (midFlux[idx] > peakMid) peakMid = midFlux[idx];
            if (highFlux[idx] > peakHigh) peakHigh = highFlux[idx];
            if (combinedFlux[idx] > peakComb) {
                peakComb = combinedFlux[idx];
                peakFi = idx;
            }
        }

        if (localMaxRms < silenceFloor) continue;

        const stepInBar = ((g % 16) + 16) % 16;
        const isQuarter = stepInBar % 4 === 0;
        const isEighth = stepInBar % 2 === 0;

        // Adaptive threshold: capture crisp 8th/16th vocal & arpeggio transients while rejecting noise
        const localBase = Math.max(localFluxMean[fi], fluxP85 * 0.12);
        const mult = isQuarter ? 1.0 : isEighth ? 1.18 : 1.42;
        if (peakComb < localBase * mult) continue;

        // Ensure peak is a true local maximum (avoid double-triggering the same transient across adjacent 16ths)
        const prevComb = combinedFlux[Math.max(0, peakFi - 2)];
        const nextComb = combinedFlux[Math.min(numFrames - 1, peakFi + 2)];
        if (peakComb < prevComb * 0.95 && peakComb < nextComb * 0.95) continue;

        // Classify dominant musical band
        const lowScore = peakLow * 1.15;
        const midScore = peakMid * 1.0;
        const highScore = peakHigh * 0.72;
        let band: OnsetBand = "vocal";
        if (lowScore > fluxP85 * 0.42 && midScore > fluxP85 * 0.36) {
            band = "accent";
        } else if (lowScore >= midScore && lowScore >= highScore) {
            band = "kick";
        } else if (highScore > midScore * 1.15) {
            band = "arp";
        } else {
            band = "vocal";
        }

        // Normalized prominence (0..1)
        const relToLocal = peakComb / Math.max(0.02, localBase * 2.4);
        const relToGlobal = peakComb / Math.max(0.04, fluxP85 * 1.45);
        const strength = Math.max(0.05, Math.min(1, relToLocal * 0.58 + relToGlobal * 0.42));

        // Measure sustain (held vocal / synth pad / chord) after this onset
        const peakMidEnergy = Math.max(
            midE[peakFi],
            midE[Math.min(numFrames - 1, peakFi + 2)],
            midE[Math.min(numFrames - 1, peakFi + 4)]
        );
        let sustainSec = 0;
        const sustainPitchContour: number[] = [];

        if (peakMidEnergy > rmsP90 * 0.16 && (band === "vocal" || band === "accent" || isEighth)) {
            const maxScanFrames = Math.min(numFrames - 1, peakFi + Math.round((beatSec * 3.5) / hopSec));
            const minHoldFrames = Math.round((beatSec * 0.7) / hopSec);
            let holdEndFi = peakFi;
            let quietStreak = 0;

            for (let sf = peakFi + 4; sf <= maxScanFrames; sf++) {
                // Stop sustain if a strong new vocal/melody attack starts
                if (sf > peakFi + 8 && midFlux[sf] > localFluxMean[sf] * 2.1 && midFlux[sf] > fluxP85 * 0.45) {
                    break;
                }
                if (midE[sf] >= peakMidEnergy * 0.48) {
                    holdEndFi = sf;
                    quietStreak = 0;
                } else {
                    quietStreak++;
                    if (quietStreak >= 5) break; // 50ms decay -> note ended
                }
            }

            if (holdEndFi - peakFi >= minHoldFrames) {
                // Quantize sustain length cleanly to nearest 8th-note multiple
                const rawDur = (holdEndFi - peakFi) * hopSec;
                const quantDur = Math.round(rawDur / (beatSec * 0.5)) * (beatSec * 0.5);
                if (quantDur >= beatSec * 0.72) {
                    sustainSec = Math.min(beatSec * 3.5, quantDur);
                    // Sample 4 points of pitch contour across the hold for curved-hold shaping
                    for (let c = 0; c < 4; c++) {
                        const cFi = Math.round(peakFi + ((holdEndFi - peakFi) * c) / 3);
                        sustainPitchContour.push(getPitchNormAt(cFi));
                    }
                }
            }
        }

        const sectionEnergy = sectionEnergyArr[fi];
        const isMelodicSustainPassage =
            midE[fi] > rmsP90 * 0.2 && localLowFluxMean[fi] < fluxP85 * 0.24 && sustainSec >= beatSec * 1.25;

        const isStrongAccent =
            (band === "accent" || (isQuarter && strength >= 0.68)) &&
            sectionEnergy >= 0.45 &&
            (stepInBar === 0 || stepInBar === 8 || (strength >= 0.82 && isQuarter));

        rawOnsets.push({
            time: t,
            gridIndex: g,
            stepInBar,
            strength,
            sectionEnergy,
            band,
            pitchNorm: getPitchNormAt(peakFi),
            sustainSec,
            sustainPitchContour,
            isStrongAccent,
            isMelodicSustainPassage,
        });
    }

    const analysis: SongAudioAnalysis = {
        track,
        durationSec,
        bpm: nominalBpm,
        beatSec,
        beatOffsetSec: bestPhase,
        onsets: rawOnsets,
    };
    analysisCache.set(track, analysis);
    return analysis;
}
