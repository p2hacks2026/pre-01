import dreamyPianoUrl from "./audio/bgm_dreamy_piano.wav";
import dreamySteelpanUrl from "./audio/bgm_dreamy_steelpan.wav";
import dreamyMarimbaUrl from "./audio/bgm_dreamy_marimba.wav";
import dreamyGlockenspielUrl from "./audio/bgm_dreamy_glockenspiel.wav";

import tropicalPianoUrl from "./audio/bgm_tropical_piano.wav";
import tropicalSteelpanUrl from "./audio/bgm_tropical_steelpan.wav";
import tropicalMarimbaUrl from "./audio/bgm_tropical_marimba.wav";
import tropicalGlockenspielUrl from "./audio/bgm_tropical_glockenspiel.wav";

import crescendoPianoUrl from "./audio/bgm_crescendo_piano.wav";
import crescendoSteelpanUrl from "./audio/bgm_crescendo_steelpan.wav";
import crescendoMarimbaUrl from "./audio/bgm_crescendo_marimba.wav";
import crescendoGlockenspielUrl from "./audio/bgm_crescendo_glockenspiel.wav";

export type BgmMood = "dreamy" | "tropical" | "crescendo";
export type BgmStageKey = "ocean" | "deep" | "river" | "tank";
type InstrumentKey = "piano" | "steelpan" | "marimba" | "glockenspiel";

const INSTRUMENTS: readonly InstrumentKey[] = [
    "piano",
    "steelpan",
    "marimba",
    "glockenspiel",
];

export const BGM_META: Record<BgmMood, { label: string; bpm: number }> = {
    dreamy: { label: "幻想的 (BPM 76)", bpm: 76 },
    tropical: { label: "トロピカル (BPM 105)", bpm: 105 },
    crescendo: { label: "展開あり (BPM 88)", bpm: 88 },
};

const STEM_URLS: Record<BgmMood, Record<InstrumentKey, string>> = {
    dreamy: {
        piano: dreamyPianoUrl,
        steelpan: dreamySteelpanUrl,
        marimba: dreamyMarimbaUrl,
        glockenspiel: dreamyGlockenspielUrl,
    },
    tropical: {
        piano: tropicalPianoUrl,
        steelpan: tropicalSteelpanUrl,
        marimba: tropicalMarimbaUrl,
        glockenspiel: tropicalGlockenspielUrl,
    },
    crescendo: {
        piano: crescendoPianoUrl,
        steelpan: crescendoSteelpanUrl,
        marimba: crescendoMarimbaUrl,
        glockenspiel: crescendoGlockenspielUrl,
    },
};

const INSTRUMENT_PAN: Record<InstrumentKey, number> = {
    piano: -0.12,
    steelpan: 0.18,
    marimba: -0.28,
    glockenspiel: 0.30,
};

interface StageAudioProfile {
    gains: Record<InstrumentKey, number>;
    filterFreq: number;
    reverbWet: number;
    reverbDry: number;
}

const STAGE_PROFILES: Record<BgmStageKey, StageAudioProfile> = {
    ocean: {
        gains: { piano: 0.54, steelpan: 0.74, marimba: 0.48, glockenspiel: 0.46 },
        filterFreq: 9800,
        reverbWet: 0.34,
        reverbDry: 0.88,
    },
    deep: {
        gains: { piano: 0.70, steelpan: 0.24, marimba: 0.20, glockenspiel: 0.78 },
        filterFreq: 3100,
        reverbWet: 0.64,
        reverbDry: 0.66,
    },
    river: {
        gains: { piano: 0.48, steelpan: 0.56, marimba: 0.80, glockenspiel: 0.52 },
        filterFreq: 11800,
        reverbWet: 0.20,
        reverbDry: 0.94,
    },
    tank: {
        gains: { piano: 0.64, steelpan: 0.50, marimba: 0.52, glockenspiel: 0.74 },
        filterFreq: 10600,
        reverbWet: 0.44,
        reverbDry: 0.84,
    },
};

interface ActivePlaybackGroup {
    sources: AudioBufferSourceNode[];
    nodes: AudioNode[];
    masterGain: GainNode;
    cleanupTimer: number | null;
}

type AudioWindow = Window & {
    webkitAudioContext?: typeof AudioContext;
    __titleBgmActiveStoppers?: Set<() => void>;
};

const BASE_MASTER_GAIN = 0.82;

// Cached per-AudioContext decoded buffers across scene re-entries
let sharedAudioCtx: AudioContext | null = null;
let sharedReverbBuffer: AudioBuffer | null = null;
const decodedCache = new Map<BgmMood, Record<InstrumentKey, AudioBuffer>>();
const pendingDecodes = new Map<BgmMood, Promise<Record<InstrumentKey, AudioBuffer>>>();

function getGlobalStoppers(): Set<() => void> {
    const win = window as AudioWindow;
    if (!win.__titleBgmActiveStoppers) {
        win.__titleBgmActiveStoppers = new Set();
    }
    return win.__titleBgmActiveStoppers;
}

export function stopAllTitleBgmInstances(): void {
    const stoppers = Array.from(getGlobalStoppers());
    stoppers.forEach((stop) => {
        try {
            stop();
        } catch {
            // ignore
        }
    });
}

export function getSharedAudioContext(): AudioContext | null {
    if (sharedAudioCtx && sharedAudioCtx.state === "closed") {
        sharedAudioCtx = null;
        sharedReverbBuffer = null;
        decodedCache.clear();
        pendingDecodes.clear();
    }
    if (!sharedAudioCtx) {
        const win = window as AudioWindow;
        const AC = window.AudioContext ?? win.webkitAudioContext;
        if (AC) sharedAudioCtx = new AC();
    }
    return sharedAudioCtx;
}

function getOrCreateReverbIR(ac: AudioContext): AudioBuffer {
    if (sharedReverbBuffer && sharedReverbBuffer.sampleRate === ac.sampleRate) {
        return sharedReverbBuffer;
    }
    const duration = 2.3;
    const length = Math.floor(ac.sampleRate * duration);
    const ir = ac.createBuffer(2, length, ac.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < length; i++) {
            const t = i / length;
            const attack = Math.min(1, i / (ac.sampleRate * 0.018));
            const decay = Math.pow(1 - t, 2.75);
            const white = Math.random() * 2 - 1;
            lp = lp * 0.58 + white * 0.42;
            data[i] = lp * attack * decay * 0.65;
        }
    }
    sharedReverbBuffer = ir;
    return ir;
}

async function loadMoodBuffers(
    ac: AudioContext,
    mood: BgmMood,
): Promise<Record<InstrumentKey, AudioBuffer>> {
    const cached = decodedCache.get(mood);
    if (cached) return cached;

    const inflight = pendingDecodes.get(mood);
    if (inflight) return inflight;

    const urls = STEM_URLS[mood];
    const promise = Promise.all(
        INSTRUMENTS.map(async (inst) => {
            const res = await fetch(urls[inst]);
            if (!res.ok) {
                throw new Error(`Failed to load title BGM stem "${inst}" (${res.status})`);
            }
            const arr = await res.arrayBuffer();
            const audioBuf = await ac.decodeAudioData(arr);
            return [inst, audioBuf] as const;
        }),
    )
        .then((entries) => {
            const record = Object.fromEntries(entries) as Record<InstrumentKey, AudioBuffer>;
            decodedCache.set(mood, record);
            pendingDecodes.delete(mood);
            return record;
        })
        .catch((err) => {
            pendingDecodes.delete(mood);
            throw err;
        });

    pendingDecodes.set(mood, promise);
    return promise;
}

function hardStopGroup(group: ActivePlaybackGroup): void {
    if (group.cleanupTimer !== null) {
        window.clearTimeout(group.cleanupTimer);
        group.cleanupTimer = null;
    }
    group.sources.forEach((src) => {
        try {
            src.stop();
        } catch {
            // already stopped
        }
    });
    group.nodes.forEach((node) => {
        try {
            node.disconnect();
        } catch {
            // already disconnected
        }
    });
}

function holdParamAtNow(param: AudioParam, now: number): void {
    if (typeof param.cancelAndHoldAtTime === "function") {
        param.cancelAndHoldAtTime(now);
    } else {
        param.cancelScheduledValues(now);
        param.setValueAtTime(param.value, now);
    }
}

export class TitleBgmPlayer {
    private enabled = true;
    private lockedStopped = false;
    private disposed = false;
    private masterVolume = 1;
    private mood: BgmMood = "dreamy";
    private stage: BgmStageKey = "ocean";
    private playToken = 0;

    private activeGroup: ActivePlaybackGroup | null = null;
    private fadingGroups = new Set<ActivePlaybackGroup>();

    private stemGains: Partial<Record<InstrumentKey, GainNode>> = {};
    private stageFilter: BiquadFilterNode | null = null;
    private dryGain: GainNode | null = null;
    private wetGain: GainNode | null = null;

    private readonly globalStopper: () => void;

    constructor() {
        // Ensure no orphaned BGM from HMR or prior scene entry is still playing
        stopAllTitleBgmInstances();
        this.globalStopper = () => {
            this.dispose();
        };
        getGlobalStoppers().add(this.globalStopper);
    }

    public getMood(): BgmMood {
        return this.mood;
    }

    public getBpm(): number {
        return BGM_META[this.mood].bpm;
    }

    public isEnabled(): boolean {
        return this.enabled;
    }

    public setMasterVolume(volume: number, rampSec = 0.12): void {
        if (this.disposed) return;
        const clamped = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0;
        this.masterVolume = clamped;

        const ac = sharedAudioCtx;
        if (!ac || ac.state === "closed" || !this.activeGroup) return;

        const now = ac.currentTime;
        const gainParam = this.activeGroup.masterGain.gain;
        holdParamAtNow(gainParam, now);
        gainParam.linearRampToValueAtTime(this.getTargetMasterGain(), now + Math.max(0.01, rampSec));
    }

    public preload(mood: BgmMood = this.mood): void {
        const ac = getSharedAudioContext();
        if (!ac) return;
        loadMoodBuffers(ac, mood).catch(() => {});
    }

    /**
     * Try starting BGM immediately only if AudioContext is already unlocked.
     * Avoids creating a dangling ac.resume() promise before any user gesture.
     */
    public tryAutoStartIfUnlocked(): void {
        if (
            this.disposed ||
            this.lockedStopped ||
            !this.enabled ||
            this.masterVolume <= 0 ||
            this.activeGroup
        ) {
            return;
        }
        const ac = getSharedAudioContext();
        if (!ac || ac.state !== "running") return;
        void this.startCurrentMood(ac, 0.7);
    }

    /**
     * Call inside a user gesture to unlock AudioContext and start BGM.
     */
    public async startOrResume(): Promise<void> {
        if (this.disposed || this.lockedStopped || !this.enabled || this.masterVolume <= 0) return;
        if (this.activeGroup) return;

        const ac = getSharedAudioContext();
        if (!ac) return;

        const token = ++this.playToken;

        if (ac.state === "suspended") {
            try {
                await ac.resume();
            } catch {
                return;
            }
        }

        if (
            this.disposed ||
            this.lockedStopped ||
            !this.enabled ||
            this.masterVolume <= 0 ||
            token !== this.playToken ||
            ac.state !== "running"
        ) {
            return;
        }

        if (this.activeGroup) return;
        await this.startCurrentMoodWithToken(ac, token, 0.65);
    }

    public setEnabled(next: boolean): void {
        if (this.disposed || this.lockedStopped) return;
        this.enabled = next;

        if (!next) {
            this.playToken++;
            this.fadeOutActive(0.08);
        } else {
            void this.startOrResume();
        }
    }

    public setMood(nextMood: BgmMood): void {
        if (this.disposed || this.lockedStopped) return;
        const moodChanged = this.mood !== nextMood;
        this.mood = nextMood;
        this.preload(nextMood);

        if (!this.enabled || this.masterVolume <= 0) return;
        if (!moodChanged && this.activeGroup) return;

        const ac = getSharedAudioContext();
        if (!ac) return;

        const token = ++this.playToken;
        if (ac.state === "suspended") {
            ac.resume()
                .then(() => {
                    if (
                        !this.disposed &&
                        !this.lockedStopped &&
                        this.enabled &&
                        token === this.playToken &&
                        ac.state === "running"
                    ) {
                        void this.startCurrentMoodWithToken(ac, token, 0.45);
                    }
                })
                .catch(() => {});
            return;
        }

        void this.startCurrentMoodWithToken(ac, token, 0.45);
    }

    public setStage(nextStage: BgmStageKey): void {
        this.stage = nextStage;
        this.applyStageProfile(0.55);
    }

    /**
     * Permanently fade out and lock this player against any further restarts
     * (used when TAP TO START transitions out of the title scene).
     */
    public fadeOutAndLock(durationSec = 0.6): void {
        this.lockedStopped = true;
        this.enabled = false;
        this.playToken++;
        this.fadeOutActive(durationSec);
    }

    public dispose(): void {
        this.disposed = true;
        this.lockedStopped = true;
        this.enabled = false;
        this.playToken++;
        getGlobalStoppers().delete(this.globalStopper);
        this.hardStopAll();
    }

    private async startCurrentMood(ac: AudioContext, fadeInSec: number): Promise<void> {
        const token = ++this.playToken;
        await this.startCurrentMoodWithToken(ac, token, fadeInSec);
    }

    private async startCurrentMoodWithToken(
        ac: AudioContext,
        token: number,
        fadeInSec: number,
    ): Promise<void> {
        const targetMood = this.mood;

        let buffers: Record<InstrumentKey, AudioBuffer>;
        try {
            buffers = await loadMoodBuffers(ac, targetMood);
        } catch {
            return;
        }

        if (
            this.disposed ||
            this.lockedStopped ||
            !this.enabled ||
            this.masterVolume <= 0 ||
            token !== this.playToken ||
            ac.state !== "running"
        ) {
            return;
        }

        // Stop any previous active or fading playback cleanly
        this.hardStopAll();

        const now = ac.currentTime;
        const startAt = now + 0.03;
        const profile = STAGE_PROFILES[this.stage];

        const stageFilter = ac.createBiquadFilter();
        stageFilter.type = "lowpass";
        stageFilter.frequency.setValueAtTime(profile.filterFreq, now);
        stageFilter.Q.setValueAtTime(0.65, now);

        const dryGain = ac.createGain();
        dryGain.gain.setValueAtTime(profile.reverbDry, now);

        const wetGain = ac.createGain();
        wetGain.gain.setValueAtTime(profile.reverbWet, now);

        const convolver = ac.createConvolver();
        convolver.buffer = getOrCreateReverbIR(ac);

        const compressor = ac.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-10, now);
        compressor.knee.setValueAtTime(14, now);
        compressor.ratio.setValueAtTime(3, now);
        compressor.attack.setValueAtTime(0.01, now);
        compressor.release.setValueAtTime(0.18, now);

        const masterGain = ac.createGain();
        masterGain.gain.setValueAtTime(0.0001, now);
        masterGain.gain.linearRampToValueAtTime(this.getTargetMasterGain(), startAt + fadeInSec);

        stageFilter.connect(dryGain);
        stageFilter.connect(convolver);
        convolver.connect(wetGain);
        dryGain.connect(compressor);
        wetGain.connect(compressor);
        compressor.connect(masterGain);
        masterGain.connect(ac.destination);

        const nodes: AudioNode[] = [
            stageFilter,
            dryGain,
            wetGain,
            convolver,
            compressor,
            masterGain,
        ];
        const sources: AudioBufferSourceNode[] = [];
        const stemGains: Partial<Record<InstrumentKey, GainNode>> = {};

        for (const inst of INSTRUMENTS) {
            const src = ac.createBufferSource();
            src.buffer = buffers[inst];
            src.loop = true;

            const gain = ac.createGain();
            gain.gain.setValueAtTime(profile.gains[inst], now);

            const panner = ac.createStereoPanner();
            panner.pan.setValueAtTime(INSTRUMENT_PAN[inst], now);

            src.connect(gain);
            gain.connect(panner);
            panner.connect(stageFilter);

            src.start(startAt);
            sources.push(src);
            stemGains[inst] = gain;
            nodes.push(src, gain, panner);
        }

        this.activeGroup = {
            sources,
            nodes,
            masterGain,
            cleanupTimer: null,
        };
        this.stemGains = stemGains;
        this.stageFilter = stageFilter;
        this.dryGain = dryGain;
        this.wetGain = wetGain;
    }

    private getTargetMasterGain(): number {
        return BASE_MASTER_GAIN * this.masterVolume;
    }

    private applyStageProfile(rampSec: number): void {
        const ac = sharedAudioCtx;
        if (!ac || ac.state === "closed" || !this.activeGroup) return;

        const now = ac.currentTime;
        const profile = STAGE_PROFILES[this.stage];

        for (const inst of INSTRUMENTS) {
            const gainNode = this.stemGains[inst];
            if (gainNode) {
                holdParamAtNow(gainNode.gain, now);
                gainNode.gain.linearRampToValueAtTime(profile.gains[inst], now + rampSec);
            }
        }

        if (this.stageFilter) {
            holdParamAtNow(this.stageFilter.frequency, now);
            this.stageFilter.frequency.exponentialRampToValueAtTime(profile.filterFreq, now + rampSec);
        }

        if (this.dryGain) {
            holdParamAtNow(this.dryGain.gain, now);
            this.dryGain.gain.linearRampToValueAtTime(profile.reverbDry, now + rampSec);
        }

        if (this.wetGain) {
            holdParamAtNow(this.wetGain.gain, now);
            this.wetGain.gain.linearRampToValueAtTime(profile.reverbWet, now + rampSec);
        }
    }

    private fadeOutActive(durationSec: number): void {
        // Hard-stop any previously fading groups immediately
        this.fadingGroups.forEach((g) => hardStopGroup(g));
        this.fadingGroups.clear();

        const group = this.activeGroup;
        this.activeGroup = null;
        this.stemGains = {};
        this.stageFilter = null;
        this.dryGain = null;
        this.wetGain = null;

        if (!group) return;

        const ac = sharedAudioCtx;
        if (!ac || ac.state === "closed" || durationSec <= 0.01) {
            hardStopGroup(group);
            return;
        }

        const now = ac.currentTime;
        const stopAt = now + durationSec;

        holdParamAtNow(group.masterGain.gain, now);
        group.masterGain.gain.linearRampToValueAtTime(0.0, stopAt);

        // Schedule sample-accurate stop directly on the Web Audio clock
        group.sources.forEach((src) => {
            try {
                src.stop(stopAt + 0.01);
            } catch {
                // ignore
            }
        });

        this.fadingGroups.add(group);
        group.cleanupTimer = window.setTimeout(() => {
            this.fadingGroups.delete(group);
            hardStopGroup(group);
        }, Math.ceil((durationSec + 0.05) * 1000));
    }

    private hardStopAll(): void {
        if (this.activeGroup) {
            hardStopGroup(this.activeGroup);
            this.activeGroup = null;
        }
        this.fadingGroups.forEach((g) => hardStopGroup(g));
        this.fadingGroups.clear();
        this.stemGains = {};
        this.stageFilter = null;
        this.dryGain = null;
        this.wetGain = null;
    }
}

if (import.meta.hot) {
    import.meta.hot.dispose(() => {
        stopAllTitleBgmInstances();
    });
}
