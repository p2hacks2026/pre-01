import type { HabitatType } from "../../fishData/type/habitType.ts";
import { isRotationPromptVisible } from "../../ui/gameDisplay.ts";

type AudioWindow = Window & {
    webkitAudioContext?: typeof AudioContext;
    __menuBgmActiveStoppers?: Set<() => void>;
};

interface HabitatAcousticProfile {
    filterFreq: number;
    reverbWet: number;
    reverbDry: number;
    ambienceGain: number;
    dropletChance: number;
}

const HABITAT_PROFILES: Record<HabitatType, HabitatAcousticProfile> = {
    sea: {
        filterFreq: 6800,
        reverbWet: 0.48,
        reverbDry: 0.78,
        ambienceGain: 0.032,
        dropletChance: 0.28,
    },
    river: {
        filterFreq: 8600,
        reverbWet: 0.36,
        reverbDry: 0.86,
        ambienceGain: 0.038,
        dropletChance: 0.36,
    },
    deepSea: {
        filterFreq: 2500,
        reverbWet: 0.68,
        reverbDry: 0.62,
        ambienceGain: 0.044,
        dropletChance: 0.20,
    },
    extra: {
        filterFreq: 4600,
        reverbWet: 0.58,
        reverbDry: 0.70,
        ambienceGain: 0.024,
        dropletChance: 0.24,
    },
};

// 72 BPM -> eighth note = 0.4167s, 1 bar (8 steps) = 3.333s, 16-bar cycle = 53.33s
const STEP_DURATION_SEC = 60 / 72 / 2;
const LOOKAHEAD_SEC = 0.16;
const SCHEDULER_INTERVAL_MS = 55;
const BASE_MASTER_GAIN = 0.52;

interface BarHarmony {
    bass: number;
    pad: readonly number[];
    chord: readonly number[];
}

// Luminous aquarium progression in F major / Lydian-leaning voicings (16 bars = Section A + Section B)
const PROGRESSION: readonly BarHarmony[] = [
    // Section A (Bars 0..7): serene sunlit entry
    { bass: 41, pad: [53, 60, 64, 67], chord: [60, 64, 67, 69, 72] }, // Fmaj9
    { bass: 43, pad: [55, 60, 64, 69], chord: [59, 62, 67, 69, 74] }, // G6/9
    { bass: 40, pad: [52, 59, 62, 67], chord: [59, 62, 64, 67, 71] }, // Em7
    { bass: 45, pad: [57, 60, 64, 67], chord: [60, 64, 67, 71, 72] }, // Am9
    { bass: 38, pad: [50, 57, 60, 64], chord: [57, 60, 64, 65, 69] }, // Dm9
    { bass: 46, pad: [53, 58, 62, 65], chord: [58, 62, 65, 69, 72] }, // Bbmaj9
    { bass: 43, pad: [55, 58, 62, 65], chord: [58, 62, 65, 69, 74] }, // Gm9
    { bass: 48, pad: [55, 60, 62, 65], chord: [58, 62, 65, 69, 72] }, // C13sus4

    // Section B (Bars 8..15): floating underwater gallery lift
    { bass: 46, pad: [53, 58, 62, 69], chord: [58, 62, 65, 69, 74] }, // Bbmaj9(#11 feel)
    { bass: 48, pad: [55, 60, 64, 67], chord: [60, 64, 67, 69, 74] }, // C6/9
    { bass: 45, pad: [57, 60, 64, 71], chord: [60, 64, 67, 71, 76] }, // Am9
    { bass: 38, pad: [50, 57, 60, 64], chord: [57, 60, 64, 67, 72] }, // Dm11
    { bass: 43, pad: [55, 58, 62, 65], chord: [58, 62, 65, 69, 72] }, // Gm9
    { bass: 45, pad: [57, 60, 64, 67], chord: [60, 64, 67, 72, 74] }, // Am7add11
    { bass: 46, pad: [53, 58, 62, 65], chord: [58, 62, 65, 69, 74] }, // Bbmaj9
    { bass: 48, pad: [55, 60, 62, 67], chord: [60, 62, 65, 67, 72] }, // C9sus4
];

// Spacious crystalline celesta/glass-marimba melody (MIDI notes or null for breath/rest), 8 eighth-note steps per bar
const MELODY_BY_BAR: readonly (readonly (number | null)[])[] = [
    // Section A
    [null, null, 72, null, 76, null, 79, null],
    [77, null, 76, null, 74, null, null, null],
    [null, null, 71, null, 74, null, 76, null],
    [72, null, null, 74, 76, null, null, null],
    [null, null, 69, null, 72, null, 76, null],
    [74, null, 72, null, 69, null, null, null],
    [null, 74, null, 72, null, 69, null, 72],
    [74, null, null, null, 72, null, null, null],

    // Section B
    [null, null, 74, null, 77, null, 81, null],
    [79, null, 76, null, 74, null, 72, null],
    [null, null, 76, null, 79, null, 84, null],
    [81, null, 79, null, 76, null, null, null],
    [null, null, 74, null, 77, null, 79, null],
    [76, null, 74, null, 72, null, 76, null],
    [74, null, null, 72, 69, null, 72, null],
    [72, null, null, null, null, null, null, null],
];

// Soft water-harp sparkle accents on off-beats
const SPARKLE_BY_BAR: readonly (readonly (number | null)[])[] = [
    [null, null, null, null, null, 84, null, 79],
    [null, null, null, 81, null, null, 79, null],
    [null, null, null, null, null, 83, null, null],
    [null, null, 84, null, null, null, 79, null],
    [null, null, null, null, null, 81, null, null],
    [null, null, null, 81, null, null, 77, null],
    [null, null, null, null, 81, null, null, null],
    [null, null, 79, null, null, 84, null, null],

    [null, null, null, 86, null, null, 81, null],
    [null, null, null, null, null, 84, null, 79],
    [null, null, null, 83, null, null, null, 88],
    [null, null, null, null, null, 84, null, 81],
    [null, null, null, 81, null, null, 86, null],
    [null, null, null, null, null, 84, null, null],
    [null, null, 81, null, null, 86, null, null],
    [null, null, 79, null, 84, null, null, null],
];

function midiToFreq(midi: number): number {
    return 440 * Math.pow(2, (midi - 69) / 12);
}

function getGlobalStoppers(): Set<() => void> {
    const win = window as AudioWindow;
    if (!win.__menuBgmActiveStoppers) {
        win.__menuBgmActiveStoppers = new Set();
    }
    return win.__menuBgmActiveStoppers;
}

function stopAllMenuBgmInstances(): void {
    for (const stop of Array.from(getGlobalStoppers())) {
        try {
            stop();
        } catch {
            // ignore cleanup errors
        }
    }
}

function holdParamAtNow(param: AudioParam, now: number): void {
    if (typeof param.cancelAndHoldAtTime === "function") {
        param.cancelAndHoldAtTime(now);
    } else {
        param.cancelScheduledValues(now);
        param.setValueAtTime(param.value, now);
    }
}

function createAquariumReverbIR(ctx: AudioContext): AudioBuffer {
    const durationSec = 3.1;
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
        const data = buffer.getChannelData(ch);
        let lp1 = 0;
        let lp2 = 0;
        const preDelaySamples = Math.floor(sampleRate * (ch === 0 ? 0.018 : 0.024));
        for (let i = 0; i < length; i++) {
            if (i < preDelaySamples) {
                data[i] = 0;
                continue;
            }
            const t = (i - preDelaySamples) / (length - preDelaySamples);
            const attack = Math.min(1, (i - preDelaySamples) / (sampleRate * 0.045));
            const decay = Math.pow(1 - t, 2.55);
            const white = Math.random() * 2 - 1;
            // Warm two-pole lowpass so the hall tail sounds lush and aquatic, never metallic
            lp1 = lp1 * 0.68 + white * 0.32;
            lp2 = lp2 * 0.64 + lp1 * 0.36;
            data[i] = lp2 * attack * decay * 0.72;
        }
    }
    return buffer;
}

function createPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const durationSec = 6;
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
        const data = buffer.getChannelData(ch);
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        let b3 = 0;
        let b4 = 0;
        let b5 = 0;
        let b6 = 0;
        for (let i = 0; i < length; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
            b6 = white * 0.115926;
            // Crossfade loop edges smoothly
            const fadeSamples = Math.floor(ctx.sampleRate * 0.25);
            let env = 1;
            if (i < fadeSamples) env = i / fadeSamples;
            else if (i > length - fadeSamples) env = (length - i) / fadeSamples;
            data[i] = pink * env;
        }
    }
    return buffer;
}

export class MenuAquariumBgm {
    private ctx: AudioContext | null = null;
    private masterGain: GainNode | null = null;
    private habitatFilter: BiquadFilterNode | null = null;
    private dryGain: GainNode | null = null;
    private wetGain: GainNode | null = null;
    private musicBus: GainNode | null = null;
    private echoSend: GainNode | null = null;
    private ambienceGain: GainNode | null = null;
    private ambienceSource: AudioBufferSourceNode | null = null;
    private ambienceLfo: OscillatorNode | null = null;

    private schedulerTimer: number | null = null;
    private nextStepTime = 0;
    private stepIndex = 0;
    private masterVolume = 0.8;
    private habitat: HabitatType = "sea";
    private started = false;
    private disposed = false;
    private suspendedByVisibility = false;

    private readonly unlockController = new AbortController();
    private readonly globalStopper: () => void;

    constructor(initialVolume: number, initialHabitat: HabitatType) {
        stopAllMenuBgmInstances();
        this.masterVolume = this.clampVolume(initialVolume);
        this.habitat = initialHabitat;
        this.globalStopper = () => this.dispose();
        getGlobalStoppers().add(this.globalStopper);

        document.addEventListener("visibilitychange", this.handleVisibilityChange, {
            signal: this.unlockController.signal,
        });
    }

    public start(): void {
        if (this.disposed || this.started) return;
        this.started = true;

        if (!this.ensureGraph()) return;
        const ctx = this.ctx!;

        if (ctx.state === "running") {
            this.beginPlayback(1.4);
        } else {
            void ctx
                .resume()
                .then(() => {
                    if (!this.disposed && ctx.state === "running") {
                        this.beginPlayback(1.4);
                    } else {
                        this.armGestureUnlock();
                    }
                })
                .catch(() => {
                    this.armGestureUnlock();
                });
        }
    }

    public setVolume(volume: number, rampSec = 0.14): void {
        this.masterVolume = this.clampVolume(volume);
        if (this.disposed) return;

        if (this.masterVolume > 0 && this.ctx && this.ctx.state === "suspended" && !this.suspendedByVisibility) {
            void this.ctx
                .resume()
                .then(() => {
                    if (!this.disposed && this.ctx?.state === "running") {
                        this.beginPlayback(0.8);
                    }
                })
                .catch(() => {});
        }

        if (!this.ctx || !this.masterGain || this.ctx.state === "closed") return;
        const now = this.ctx.currentTime;
        const param = this.masterGain.gain;
        holdParamAtNow(param, now);
        param.linearRampToValueAtTime(this.getTargetGain(), now + Math.max(0.015, rampSec));
    }

    public setHabitat(nextHabitat: HabitatType): void {
        if (this.habitat === nextHabitat) return;
        this.habitat = nextHabitat;
        if (this.disposed || !this.ctx || this.ctx.state === "closed") return;

        const profile = HABITAT_PROFILES[nextHabitat];
        const now = this.ctx.currentTime;
        const ramp = 0.85;

        if (this.habitatFilter) {
            holdParamAtNow(this.habitatFilter.frequency, now);
            this.habitatFilter.frequency.exponentialRampToValueAtTime(profile.filterFreq, now + ramp);
        }
        if (this.dryGain) {
            holdParamAtNow(this.dryGain.gain, now);
            this.dryGain.gain.linearRampToValueAtTime(profile.reverbDry, now + ramp);
        }
        if (this.wetGain) {
            holdParamAtNow(this.wetGain.gain, now);
            this.wetGain.gain.linearRampToValueAtTime(profile.reverbWet, now + ramp);
        }
        if (this.ambienceGain) {
            holdParamAtNow(this.ambienceGain.gain, now);
            this.ambienceGain.gain.linearRampToValueAtTime(profile.ambienceGain, now + ramp);
        }
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.unlockController.abort();
        getGlobalStoppers().delete(this.globalStopper);

        if (this.schedulerTimer !== null) {
            window.clearInterval(this.schedulerTimer);
            this.schedulerTimer = null;
        }

        try {
            this.ambienceSource?.stop();
        } catch {
            // ignore
        }
        try {
            this.ambienceLfo?.stop();
        } catch {
            // ignore
        }

        const ctx = this.ctx;
        this.ctx = null;
        this.masterGain = null;
        this.habitatFilter = null;
        this.dryGain = null;
        this.wetGain = null;
        this.musicBus = null;
        this.echoSend = null;
        this.ambienceGain = null;
        this.ambienceSource = null;
        this.ambienceLfo = null;

        if (ctx && ctx.state !== "closed") {
            void ctx.close().catch(() => {});
        }
    }

    private clampVolume(value: number): number {
        return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    }

    private getTargetGain(): number {
        return this.masterVolume * BASE_MASTER_GAIN;
    }

    private handleVisibilityChange = (): void => {
        if (this.disposed || !this.ctx || this.ctx.state === "closed") return;
        if (document.hidden) {
            if (this.ctx.state === "running") {
                this.suspendedByVisibility = true;
                void this.ctx.suspend().catch(() => {});
            }
        } else if (this.suspendedByVisibility) {
            this.suspendedByVisibility = false;
            void this.ctx
                .resume()
                .then(() => {
                    if (!this.disposed && this.ctx?.state === "running") {
                        this.nextStepTime = Math.max(this.nextStepTime, this.ctx.currentTime + 0.08);
                    }
                })
                .catch(() => {});
        }
    };

    private armGestureUnlock(): void {
        if (this.disposed) return;
        const { signal } = this.unlockController;
        const localAbort = new AbortController();
        signal.addEventListener("abort", () => localAbort.abort(), { once: true });

        const unlock = (): void => {
            if (this.disposed || !this.ctx || this.ctx.state === "closed") {
                localAbort.abort();
                return;
            }
            if (isRotationPromptVisible()) return;
            void this.ctx
                .resume()
                .then(() => {
                    if (!this.disposed && this.ctx?.state === "running") {
                        localAbort.abort();
                        this.beginPlayback(1.2);
                    }
                })
                .catch(() => {});
        };
        window.addEventListener("pointerdown", unlock, { passive: true, signal: localAbort.signal });
        window.addEventListener("keydown", unlock, { signal: localAbort.signal });
    }

    private ensureGraph(): boolean {
        if (this.ctx && this.ctx.state !== "closed") return true;
        const AudioCtx = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
        if (!AudioCtx) return false;

        const ctx = new AudioCtx();
        const profile = HABITAT_PROFILES[this.habitat];

        const musicBus = ctx.createGain();
        musicBus.gain.value = 1;

        const habitatFilter = ctx.createBiquadFilter();
        habitatFilter.type = "lowpass";
        habitatFilter.frequency.value = profile.filterFreq;
        habitatFilter.Q.value = 0.65;

        const dryGain = ctx.createGain();
        dryGain.gain.value = profile.reverbDry;

        const convolver = ctx.createConvolver();
        convolver.buffer = createAquariumReverbIR(ctx);

        const wetGain = ctx.createGain();
        wetGain.gain.value = profile.reverbWet;

        // Soft dotted-eighth underwater echo for celesta & water-droplet shimmer
        const echoSend = ctx.createGain();
        echoSend.gain.value = 0.28;
        const delayNode = ctx.createDelay(1.5);
        delayNode.delayTime.value = STEP_DURATION_SEC * 1.5;
        const delayFilter = ctx.createBiquadFilter();
        delayFilter.type = "lowpass";
        delayFilter.frequency.value = 2600;
        const delayFeedback = ctx.createGain();
        delayFeedback.gain.value = 0.36;

        echoSend.connect(delayNode);
        delayNode.connect(delayFilter);
        delayFilter.connect(delayFeedback);
        delayFeedback.connect(delayNode);
        delayFilter.connect(convolver);
        delayFilter.connect(dryGain);

        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -16;
        compressor.knee.value = 18;
        compressor.ratio.value = 3;
        compressor.attack.value = 0.02;
        compressor.release.value = 0.25;

        const masterGain = ctx.createGain();
        masterGain.gain.value = 0.0001;

        musicBus.connect(habitatFilter);
        habitatFilter.connect(dryGain);
        habitatFilter.connect(convolver);
        convolver.connect(wetGain);

        dryGain.connect(compressor);
        wetGain.connect(compressor);
        compressor.connect(masterGain);
        masterGain.connect(ctx.destination);

        // Subtle continuous underwater water-hush ambience
        const ambienceSource = ctx.createBufferSource();
        ambienceSource.buffer = createPinkNoiseBuffer(ctx);
        ambienceSource.loop = true;

        const ambienceFilter = ctx.createBiquadFilter();
        ambienceFilter.type = "bandpass";
        ambienceFilter.frequency.value = 360;
        ambienceFilter.Q.value = 1.2;

        const ambienceLfo = ctx.createOscillator();
        ambienceLfo.type = "sine";
        ambienceLfo.frequency.value = 0.085;
        const ambienceLfoDepth = ctx.createGain();
        ambienceLfoDepth.gain.value = 130;
        ambienceLfo.connect(ambienceLfoDepth);
        ambienceLfoDepth.connect(ambienceFilter.frequency);

        const ambienceGain = ctx.createGain();
        ambienceGain.gain.value = profile.ambienceGain;

        ambienceSource.connect(ambienceFilter);
        ambienceFilter.connect(ambienceGain);
        ambienceGain.connect(compressor);

        ambienceSource.start();
        ambienceLfo.start();

        this.ctx = ctx;
        this.musicBus = musicBus;
        this.habitatFilter = habitatFilter;
        this.dryGain = dryGain;
        this.wetGain = wetGain;
        this.echoSend = echoSend;
        this.masterGain = masterGain;
        this.ambienceGain = ambienceGain;
        this.ambienceSource = ambienceSource;
        this.ambienceLfo = ambienceLfo;
        return true;
    }

    private beginPlayback(fadeInSec: number): void {
        if (this.disposed || !this.ctx || !this.masterGain) return;
        const now = this.ctx.currentTime;

        const gainParam = this.masterGain.gain;
        holdParamAtNow(gainParam, now);
        gainParam.linearRampToValueAtTime(this.getTargetGain(), now + Math.max(0.05, fadeInSec));

        if (this.schedulerTimer !== null) return;
        this.nextStepTime = now + 0.08;
        this.scheduleAhead();
        this.schedulerTimer = window.setInterval(() => this.scheduleAhead(), SCHEDULER_INTERVAL_MS);
    }

    private scheduleAhead(): void {
        if (this.disposed || !this.ctx || this.ctx.state !== "running") return;
        const horizon = this.ctx.currentTime + LOOKAHEAD_SEC;
        while (this.nextStepTime < horizon) {
            this.scheduleStep(this.stepIndex, this.nextStepTime);
            this.nextStepTime += STEP_DURATION_SEC;
            this.stepIndex = (this.stepIndex + 1) % (PROGRESSION.length * 8);
        }
    }

    private scheduleStep(step: number, time: number): void {
        const bar = Math.floor(step / 8);
        const beatStep = step % 8;
        const harmony = PROGRESSION[bar];
        const barDuration = STEP_DURATION_SEC * 8;

        // 1. Bar downbeat: warm aquarium pad + deep sub-bass + rolled felt-piano chord
        if (beatStep === 0) {
            this.triggerUnderwaterPad(harmony.pad, time, barDuration + 0.9);
            this.triggerSubBass(harmony.bass, time, barDuration * 0.92);
            this.triggerRolledChord(harmony.chord, time, 0.052, -0.14);
        }

        // 2. Gentle syncopated harp/piano accompaniment on step 4 (beat 3) & step 6 (beat 4)
        if (beatStep === 4) {
            const upperVoicing = harmony.chord.slice(1, 4);
            this.triggerRolledChord(upperVoicing, time, 0.036, 0.16);
        } else if (beatStep === 6) {
            const arpNote = harmony.chord[harmony.chord.length - 1];
            this.triggerFeltKey(arpNote, time, 1.35, 0.034, -0.22);
        }

        // 3. Crystalline celesta / water-glass melody
        const melodyNote = MELODY_BY_BAR[bar][beatStep];
        if (melodyNote !== null) {
            const pan = ((bar + beatStep) % 2 === 0 ? 1 : -1) * 0.18;
            this.triggerGlassCelesta(melodyNote, time, 2.2, 0.056, pan);
        }

        // 4. Delicate upper water-harp sparkle
        const sparkleNote = SPARKLE_BY_BAR[bar][beatStep];
        if (sparkleNote !== null) {
            const pan = beatStep % 2 === 0 ? -0.34 : 0.34;
            this.triggerGlassCelesta(sparkleNote, time + 0.015, 1.65, 0.026, pan);
        }

        // 5. Occasional gentle underwater bubble droplet
        const profile = HABITAT_PROFILES[this.habitat];
        if ((beatStep === 2 || beatStep === 5 || beatStep === 7) && Math.random() < profile.dropletChance) {
            const offset = Math.random() * STEP_DURATION_SEC * 0.65;
            this.triggerWaterDroplet(time + offset);
        }
    }

    private triggerUnderwaterPad(notes: readonly number[], startTime: number, duration: number): void {
        if (!this.ctx || !this.musicBus) return;
        const ctx = this.ctx;

        const padGain = ctx.createGain();
        padGain.gain.setValueAtTime(0.0001, startTime);
        padGain.gain.linearRampToValueAtTime(0.088, startTime + 1.05);
        padGain.gain.setValueAtTime(0.082, startTime + Math.max(1.1, duration - 1.35));
        padGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        const padFilter = ctx.createBiquadFilter();
        padFilter.type = "lowpass";
        padFilter.frequency.setValueAtTime(520, startTime);
        padFilter.frequency.linearRampToValueAtTime(920, startTime + duration * 0.45);
        padFilter.frequency.linearRampToValueAtTime(480, startTime + duration);
        padFilter.Q.value = 0.7;

        padFilter.connect(padGain);
        padGain.connect(this.musicBus);

        notes.forEach((midi, idx) => {
            const freq = midiToFreq(midi);
            const osc = ctx.createOscillator();
            osc.type = idx % 2 === 0 ? "triangle" : "sine";
            osc.frequency.setValueAtTime(freq, startTime);
            // Gentle chorus detune for liquid warmth
            osc.detune.setValueAtTime(idx % 2 === 0 ? -5 : 5, startTime);

            const voiceGain = ctx.createGain();
            voiceGain.gain.value = 1 / notes.length;

            osc.connect(voiceGain);
            voiceGain.connect(padFilter);
            osc.start(startTime);
            osc.stop(startTime + duration + 0.08);
        });
    }

    private triggerSubBass(midi: number, startTime: number, duration: number): void {
        if (!this.ctx || !this.musicBus) return;
        const ctx = this.ctx;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = "sine";
        osc.frequency.setValueAtTime(midiToFreq(midi), startTime);

        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(0.115, startTime + 0.28);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        osc.connect(gain);
        gain.connect(this.musicBus);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.05);
    }

    private triggerRolledChord(notes: readonly number[], startTime: number, peakGain: number, pan: number): void {
        notes.forEach((midi, idx) => {
            const rollDelay = idx * 0.042;
            const spreadPan = Math.max(-0.55, Math.min(0.55, pan + (idx - (notes.length - 1) / 2) * 0.08));
            this.triggerFeltKey(midi, startTime + rollDelay, 2.05, peakGain / Math.sqrt(notes.length), spreadPan);
        });
    }

    private triggerFeltKey(midi: number, startTime: number, duration: number, peakGain: number, pan: number): void {
        if (!this.ctx || !this.musicBus) return;
        const ctx = this.ctx;
        const freq = midiToFreq(midi);

        const fund = ctx.createOscillator();
        fund.type = "sine";
        fund.frequency.setValueAtTime(freq, startTime);

        const harmonic = ctx.createOscillator();
        harmonic.type = "triangle";
        harmonic.frequency.setValueAtTime(freq * 2, startTime);

        const harmonicGain = ctx.createGain();
        harmonicGain.gain.setValueAtTime(0.18, startTime);
        harmonicGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.35);

        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(Math.min(2800, freq * 4.5), startTime);
        filter.frequency.exponentialRampToValueAtTime(Math.max(500, freq * 1.8), startTime + duration);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(peakGain, startTime + 0.025);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        const panner = this.createPanner(pan);

        fund.connect(filter);
        harmonic.connect(harmonicGain);
        harmonicGain.connect(filter);
        filter.connect(env);
        env.connect(panner);
        panner.connect(this.musicBus);

        fund.start(startTime);
        harmonic.start(startTime);
        fund.stop(startTime + duration + 0.05);
        harmonic.stop(startTime + duration + 0.05);
    }

    private triggerGlassCelesta(midi: number, startTime: number, duration: number, peakGain: number, pan: number): void {
        if (!this.ctx || !this.musicBus) return;
        const ctx = this.ctx;
        const freq = midiToFreq(midi);

        const mainOsc = ctx.createOscillator();
        mainOsc.type = "sine";
        mainOsc.frequency.setValueAtTime(freq, startTime);

        const shimmerOsc = ctx.createOscillator();
        shimmerOsc.type = "sine";
        shimmerOsc.frequency.setValueAtTime(freq * 2, startTime);

        const bellOverOsc = ctx.createOscillator();
        bellOverOsc.type = "sine";
        bellOverOsc.frequency.setValueAtTime(freq * 3, startTime);

        const shimmerGain = ctx.createGain();
        shimmerGain.gain.setValueAtTime(0.24, startTime);
        shimmerGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.45);

        const bellOverGain = ctx.createGain();
        bellOverGain.gain.setValueAtTime(0.075, startTime);
        bellOverGain.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.16);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        const panner = this.createPanner(pan);

        mainOsc.connect(env);
        shimmerOsc.connect(shimmerGain);
        shimmerGain.connect(env);
        bellOverOsc.connect(bellOverGain);
        bellOverGain.connect(env);

        env.connect(panner);
        panner.connect(this.musicBus);
        if (this.echoSend) {
            panner.connect(this.echoSend);
        }

        mainOsc.start(startTime);
        shimmerOsc.start(startTime);
        bellOverOsc.start(startTime);
        mainOsc.stop(startTime + duration + 0.05);
        shimmerOsc.stop(startTime + duration + 0.05);
        bellOverOsc.stop(startTime + duration + 0.05);
    }

    private triggerWaterDroplet(startTime: number): void {
        if (!this.ctx || !this.musicBus) return;
        const ctx = this.ctx;
        const baseFreq = 360 + Math.random() * 280;
        const endFreq = baseFreq * (1.55 + Math.random() * 0.35);
        const dur = 0.085 + Math.random() * 0.045;

        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(baseFreq, startTime);
        osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + dur);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(0.016, startTime + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

        const panner = this.createPanner((Math.random() - 0.5) * 1.1);

        osc.connect(gain);
        gain.connect(panner);
        panner.connect(this.musicBus);
        if (this.echoSend) {
            panner.connect(this.echoSend);
        }

        osc.start(startTime);
        osc.stop(startTime + dur + 0.03);
    }

    private createPanner(pan: number): AudioNode {
        const ctx = this.ctx!;
        if (typeof ctx.createStereoPanner === "function") {
            const panner = ctx.createStereoPanner();
            panner.pan.value = Math.max(-1, Math.min(1, pan));
            return panner;
        }
        return ctx.createGain();
    }
}
