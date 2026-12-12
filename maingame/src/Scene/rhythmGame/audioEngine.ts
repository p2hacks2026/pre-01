import type { SongAudioTrack, SongInfo } from "../rhythmSelect/songs.ts";
import { getMasterVolume } from "../../settings/audioSettings.ts";
import mainSongUrl from "./main_song.mp3";
import seijakuSongUrl from "./seijaku_no_soko_e.mp4";
import unmeiSongUrl from "./unmei_wo_nurikaete.mp3";
import packCSongUrl from "./pack_c_song.mp3";
import tokoyoSongUrl from "./tokoyo_no_kanata_e.mp3";
import geometricTidesSongUrl from "./geometric_tides.mp3";

const AUDIO_TRACK_URLS: Record<SongAudioTrack, string> = {
    main: mainSongUrl,
    seijaku: seijakuSongUrl,
    unmei: unmeiSongUrl,
    packC: packCSongUrl,
    tokoyo: tokoyoSongUrl,
    geometricTides: geometricTidesSongUrl,
};

// Shared AudioContext & decoded buffer cache across RhythmSelect and RhythmGame.
// Reusing a single context prevents iPadOS/iOS Safari from hitting its AudioContext limit
// and makes songs that were previewed in Song Select start instantaneously!
let sharedAudioCtx: AudioContext | null = null;
let sharedNoiseBuffer: AudioBuffer | null = null;
const sharedDecodedBuffers = new Map<SongAudioTrack, AudioBuffer>();
const sharedLoadPromises = new Map<SongAudioTrack, Promise<AudioBuffer | null>>();

function getOrCreateSharedAudioContext(): AudioContext {
    if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
        const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        sharedAudioCtx = new AudioCtx();
        const len = Math.floor(sharedAudioCtx.sampleRate * 0.5);
        sharedNoiseBuffer = sharedAudioCtx.createBuffer(1, len, sharedAudioCtx.sampleRate);
        const data = sharedNoiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) {
            data[i] = Math.random() * 2 - 1;
        }
    }
    return sharedAudioCtx;
}

async function fetchArrayBufferWithTimeout(
    url: string,
    timeoutMs: number,
    bypassCache = false
): Promise<ArrayBuffer> {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = window.setTimeout(() => controller?.abort(), timeoutMs);
    try {
        const res = await fetch(url, {
            ...(controller ? { signal: controller.signal } : {}),
            cache: bypassCache ? "reload" : "default",
        });
        if (!res.ok) {
            throw new Error(`HTTP ${res.status} while fetching ${url}`);
        }
        return await res.arrayBuffer();
    } finally {
        window.clearTimeout(timer);
    }
}

function decodeAudioDataWithTimeout(ctx: AudioContext, buf: ArrayBuffer, timeoutMs: number): Promise<AudioBuffer> {
    return new Promise<AudioBuffer>((resolve, reject) => {
        let settled = false;
        const timer = window.setTimeout(() => {
            if (!settled) {
                settled = true;
                reject(new Error("decodeAudioData timed out"));
            }
        }, timeoutMs);

        const done = (decoded: AudioBuffer) => {
            if (!settled) {
                settled = true;
                window.clearTimeout(timer);
                resolve(decoded);
            }
        };
        const fail = (err: unknown) => {
            if (!settled) {
                settled = true;
                window.clearTimeout(timer);
                reject(err);
            }
        };

        try {
            const p = ctx.decodeAudioData(buf.slice(0), done, fail);
            if (p && typeof p.then === "function") {
                p.then(done, fail);
            }
        } catch (err) {
            fail(err);
        }
    });
}

export class RhythmAudioEngine {
    private ctx: AudioContext | null = null;
    private masterGain: GainNode | null = null;
    private musicGain: GainNode | null = null;
    private sfxGain: GainNode | null = null;
    private noiseBuffer: AudioBuffer | null = null;

    private activeSongBuffer: AudioBuffer | null = null;
    private currentSource: AudioBufferSourceNode | null = null;

    private isPlaying = false;
    private isPaused = false;
    private songStartAudioTime = 0;
    private songStartPerfMs = 0;
    private pausedSongTime = 0;
    private leadInSec = 2.0;
    private previewRequestId = 0;

    private ensureContext(): AudioContext {
        const shared = getOrCreateSharedAudioContext();
        if (this.ctx !== shared || !this.masterGain) {
            this.ctx = shared;
            this.noiseBuffer = sharedNoiseBuffer;

            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = getMasterVolume();
            this.masterGain.connect(this.ctx.destination);

            this.musicGain = this.ctx.createGain();
            this.musicGain.gain.value = 0.78;
            this.musicGain.connect(this.masterGain);

            this.sfxGain = this.ctx.createGain();
            this.sfxGain.gain.value = 0.85;
            this.sfxGain.connect(this.masterGain);
        }
        if (this.ctx.state === "suspended") {
            void this.ctx.resume().catch(() => {});
        }
        if (this.masterGain) {
            this.masterGain.gain.setValueAtTime(getMasterVolume(), this.ctx.currentTime);
        }
        return this.ctx;
    }

    public unlock(): void {
        const ctx = this.ensureContext();
        if (ctx.state === "suspended") {
            void ctx.resume().catch(() => {});
        }
    }

    public async preloadSong(track: SongAudioTrack): Promise<AudioBuffer | null> {
        const ctx = this.ensureContext();
        const cached = sharedDecodedBuffers.get(track);
        if (cached) {
            return cached;
        }
        let promise = sharedLoadPromises.get(track);
        if (!promise) {
            const url = AUDIO_TRACK_URLS[track];
            promise = (async () => {
                // Retry once (bypassing browser cache) on transient network / Safari decode hiccup
                for (let attempt = 0; attempt < 2; attempt++) {
                    try {
                        const rawBuf = await fetchArrayBufferWithTimeout(url, 12000, attempt > 0);
                        const decoded = await decodeAudioDataWithTimeout(ctx, rawBuf, 10000);
                        sharedDecodedBuffers.set(track, decoded);
                        return decoded;
                    } catch (err) {
                        console.warn(`Audio load attempt ${attempt + 1} failed (${track}):`, err);
                    }
                }
                sharedLoadPromises.delete(track);
                return null;
            })();
            sharedLoadPromises.set(track, promise);
        }
        return promise;
    }

    public setMuted(muted: boolean): void {
        if (this.ctx && this.masterGain) {
            const target = muted ? 0 : getMasterVolume();
            this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
        }
    }

    public async startSong(song: SongInfo, leadInSec = 2.0): Promise<number> {
        this.stop();
        const ctx = this.ensureContext();
        const buffer = await this.preloadSong(song.audioTrack);
        this.activeSongBuffer = buffer;
        const duration = buffer ? buffer.duration : song.durationSec;

        if (ctx.state === "suspended") {
            await Promise.race([
                ctx.resume().catch(() => {}),
                new Promise<void>((r) => window.setTimeout(r, 400)),
            ]);
        }

        this.leadInSec = leadInSec;
        this.isPlaying = true;
        this.isPaused = false;
        this.songStartAudioTime = ctx.currentTime + leadInSec;
        this.songStartPerfMs = performance.now() + leadInSec * 1000;
        this.pausedSongTime = -leadInSec;

        if (buffer && this.musicGain) {
            const src = ctx.createBufferSource();
            src.buffer = buffer;
            src.connect(this.musicGain);
            src.start(this.songStartAudioTime, 0);
            this.currentSource = src;
        }

        return duration;
    }

    public getSongTime(): number {
        if (!this.isPlaying) return this.pausedSongTime;
        if (this.isPaused || !this.ctx) return this.pausedSongTime;
        if (this.ctx.state !== "running") {
            return (performance.now() - this.songStartPerfMs) / 1000;
        }
        return this.ctx.currentTime - this.songStartAudioTime;
    }

    public pause(): void {
        if (!this.isPlaying || this.isPaused || !this.ctx) return;
        this.pausedSongTime = this.getSongTime();
        this.isPaused = true;
        this.stopCurrentSource();
    }

    public resume(): void {
        if (!this.isPlaying || !this.isPaused || !this.ctx) return;
        if (this.ctx.state === "suspended") {
            void this.ctx.resume().catch(() => {});
        }
        const now = this.ctx.currentTime;
        this.songStartAudioTime = now - this.pausedSongTime;
        this.songStartPerfMs = performance.now() - this.pausedSongTime * 1000;
        this.isPaused = false;

        if (this.activeSongBuffer && this.musicGain) {
            const src = this.ctx.createBufferSource();
            src.buffer = this.activeSongBuffer;
            src.connect(this.musicGain);
            if (this.pausedSongTime < 0) {
                src.start(now + Math.abs(this.pausedSongTime), 0);
            } else if (this.pausedSongTime < this.activeSongBuffer.duration) {
                src.start(now, this.pausedSongTime);
            }
            this.currentSource = src;
        }
    }

    private stopCurrentSource(): void {
        if (this.currentSource) {
            try {
                this.currentSource.stop();
            } catch {
                // Already stopped
            }
            try {
                this.currentSource.disconnect();
            } catch {
                // Ignore
            }
            this.currentSource = null;
        }
    }

    public stop(): void {
        this.previewRequestId += 1;
        this.isPlaying = false;
        this.isPaused = false;
        this.stopCurrentSource();
    }

    public dispose(): void {
        this.stop();
        // Disconnect per-instance gain nodes without closing the shared AudioContext
        try {
            this.musicGain?.disconnect();
            this.sfxGain?.disconnect();
            this.masterGain?.disconnect();
        } catch {
            // Ignore
        }
        this.ctx = null;
        this.masterGain = null;
        this.musicGain = null;
        this.sfxGain = null;
        this.noiseBuffer = null;
        this.activeSongBuffer = null;
    }

    public getLeadInSec(): number {
        return this.leadInSec;
    }

    public getActiveSongBuffer(): AudioBuffer | null {
        return this.activeSongBuffer;
    }

    // Play a short chorus preview in Song Select
    public async playPreview(song: SongInfo, onFinished: () => void): Promise<void> {
        this.stop();
        const requestId = this.previewRequestId;
        const ctx = this.ensureContext();
        const buffer = await this.preloadSong(song.audioTrack);
        if (requestId !== this.previewRequestId) return;
        if (!buffer || !this.musicGain) {
            onFinished();
            return;
        }

        const startOffset = Math.min(song.previewStartSec, Math.max(0, buffer.duration - 10));
        const previewDuration = 10;

        const src = ctx.createBufferSource();
        src.buffer = buffer;

        const fadeGain = ctx.createGain();
        const now = ctx.currentTime;
        fadeGain.gain.setValueAtTime(0.001, now);
        fadeGain.gain.linearRampToValueAtTime(1.0, now + 0.35);
        fadeGain.gain.setValueAtTime(1.0, now + previewDuration - 1.2);
        fadeGain.gain.linearRampToValueAtTime(0.001, now + previewDuration);

        src.connect(fadeGain);
        fadeGain.connect(this.musicGain);
        src.onended = () => {
            fadeGain.disconnect();
            if (requestId !== this.previewRequestId) return;
            this.stop();
            onFinished();
        };
        src.start(now, startOffset, previewDuration);
        this.currentSource = src;
        this.isPlaying = true;
    }

    // ---- Gameplay SFX ----

    public playHitSfx(quality: "perfect" | "great" | "good"): void {
        const ctx = this.ensureContext();
        if (!this.sfxGain) return;
        const now = ctx.currentTime;

        // 1. Short unpitched tactile body thump (18ms pitch drop — zero melodic key clash!)
        const bodyOsc = ctx.createOscillator();
        const bodyGain = ctx.createGain();
        bodyOsc.type = "sine";
        const startHz = quality === "perfect" ? 280 : quality === "great" ? 235 : 185;
        bodyOsc.frequency.setValueAtTime(startHz, now);
        bodyOsc.frequency.exponentialRampToValueAtTime(75, now + 0.02);

        const bodyVol = quality === "perfect" ? 0.16 : quality === "great" ? 0.13 : 0.09;
        bodyGain.gain.setValueAtTime(bodyVol, now);
        bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.026);

        bodyOsc.connect(bodyGain);
        bodyGain.connect(this.sfxGain);
        bodyOsc.start(now);
        bodyOsc.stop(now + 0.03);

        // 2. Crisp percussive rim/tick transient (Rhythm Hive-style clean "カッ/チッ" tap)
        if (this.noiseBuffer) {
            const clickSrc = ctx.createBufferSource();
            clickSrc.buffer = this.noiseBuffer;

            const bp = ctx.createBiquadFilter();
            bp.type = "bandpass";
            bp.frequency.setValueAtTime(
                quality === "perfect" ? 4200 : quality === "great" ? 3300 : 2100,
                now
            );
            bp.Q.setValueAtTime(1.4, now);

            const clickGain = ctx.createGain();
            const clickVol = quality === "perfect" ? 0.22 : quality === "great" ? 0.16 : 0.11;
            clickGain.gain.setValueAtTime(clickVol, now);
            clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.024);

            clickSrc.connect(bp);
            bp.connect(clickGain);
            clickGain.connect(this.sfxGain);
            clickSrc.start(now);
            clickSrc.stop(now + 0.03);

            // 3. Delicate high-air shimmer on PERFECT only (crisp & unobtrusive)
            if (quality === "perfect") {
                const airSrc = ctx.createBufferSource();
                airSrc.buffer = this.noiseBuffer;

                const hp = ctx.createBiquadFilter();
                hp.type = "highpass";
                hp.frequency.setValueAtTime(6800, now);

                const airGain = ctx.createGain();
                airGain.gain.setValueAtTime(0.065, now);
                airGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

                airSrc.connect(hp);
                hp.connect(airGain);
                airGain.connect(this.sfxGain);
                airSrc.start(now);
                airSrc.stop(now + 0.036);
            }
        }
    }

    public playMissSfx(): void {
        const ctx = this.ensureContext();
        if (!this.sfxGain) return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.exponentialRampToValueAtTime(95, now + 0.12);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.14);
    }

    public playShotSfx(): void {
        const ctx = this.ensureContext();
        if (!this.sfxGain) return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "square";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.08);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.1);
    }

    public playEnemyDefeatSfx(): void {
        const ctx = this.ensureContext();
        if (!this.sfxGain) return;
        const now = ctx.currentTime;
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
            const t = now + idx * 0.055;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(0.22, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
            osc.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(t);
            osc.stop(t + 0.19);
        });
    }

    public playEnemyAmbushSfx(): void {
        const ctx = this.ensureContext();
        if (!this.sfxGain) return;
        const now = ctx.currentTime;

        // Sharp danger siren double-beep
        [0, 0.11].forEach((offset) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sawtooth";
            osc.frequency.setValueAtTime(880, now + offset);
            osc.frequency.exponentialRampToValueAtTime(440, now + offset + 0.09);
            gain.gain.setValueAtTime(0.24, now + offset);
            gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.1);
            osc.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(now + offset);
            osc.stop(now + offset + 0.11);
        });

        // Heavy bass impact for sudden monster reveal
        const sub = ctx.createOscillator();
        const subGain = ctx.createGain();
        sub.type = "triangle";
        sub.frequency.setValueAtTime(140, now);
        sub.frequency.exponentialRampToValueAtTime(38, now + 0.28);
        subGain.gain.setValueAtTime(0.38, now);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        sub.connect(subGain);
        subGain.connect(this.sfxGain);
        sub.start(now);
        sub.stop(now + 0.32);
    }

    public playTankDamageSfx(): void {
        const ctx = this.ensureContext();
        if (!this.sfxGain) return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(130, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.25);
        gain.gain.setValueAtTime(0.32, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.28);
    }

    public playPackDropSfx(isRare: boolean): void {
        const ctx = this.ensureContext();
        if (!this.sfxGain) return;
        const now = ctx.currentTime;
        const freqs = isRare ? [880, 1174.66, 1567.98] : [783.99, 1046.5];
        freqs.forEach((f, i) => {
            const t = now + i * 0.045;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(f, t);
            gain.gain.setValueAtTime(0.16, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
            osc.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(t);
            osc.stop(t + 0.16);
        });
    }

    public playUiClick(): void {
        const ctx = this.ensureContext();
        if (!this.sfxGain) return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(740, now);
        osc.frequency.exponentialRampToValueAtTime(980, now + 0.045);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.065);
    }

    public playGameClearSfx(tier: "clear" | "allGreat" | "allPerfect"): void {
        const ctx = this.ensureContext();
        if (!this.sfxGain) return;
        const now = ctx.currentTime;

        const arp =
            tier === "allPerfect"
                ? [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98]
                : tier === "allGreat"
                ? [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98]
                : [523.25, 659.25, 783.99, 1046.5];

        // Shimmering ascending bell arpeggio
        arp.forEach((freq, i) => {
            const t = now + i * 0.065;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(freq, t);

            const isFinal = i === arp.length - 1;
            const dur = isFinal ? 0.95 : 0.32;
            gain.gain.setValueAtTime(0.001, t);
            gain.gain.linearRampToValueAtTime(isFinal ? 0.24 : 0.16, t + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

            osc.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(t);
            osc.stop(t + dur + 0.02);
        });

        // Warm sustained resolution chord underneath
        const chordStart = now + (arp.length - 1) * 0.065;
        const chordFreqs = tier === "allPerfect" ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
        chordFreqs.forEach((freq) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(freq, chordStart);
            gain.gain.setValueAtTime(0.001, chordStart);
            gain.gain.linearRampToValueAtTime(0.09, chordStart + 0.05);
            gain.gain.exponentialRampToValueAtTime(0.001, chordStart + 1.15);
            osc.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(chordStart);
            osc.stop(chordStart + 1.2);
        });
    }

    public playGameFailedSfx(): void {
        const ctx = this.ensureContext();
        if (!this.sfxGain) return;
        const now = ctx.currentTime;

        // Heavy descending minor power-down tones
        const notes = [311.13, 277.18, 233.08, 174.61];
        notes.forEach((freq, i) => {
            const t = now + i * 0.14;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sawtooth";
            osc.frequency.setValueAtTime(freq, t);
            osc.frequency.exponentialRampToValueAtTime(freq * 0.92, t + 0.24);

            const lp = ctx.createBiquadFilter();
            lp.type = "lowpass";
            lp.frequency.setValueAtTime(950 - i * 150, t);

            const isLast = i === notes.length - 1;
            const dur = isLast ? 0.72 : 0.24;
            gain.gain.setValueAtTime(0.14, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

            osc.connect(lp);
            lp.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(t);
            osc.stop(t + dur + 0.02);
        });

        // Deep sub-bass drop impact
        const sub = ctx.createOscillator();
        const subGain = ctx.createGain();
        sub.type = "triangle";
        sub.frequency.setValueAtTime(110, now);
        sub.frequency.exponentialRampToValueAtTime(34, now + 0.75);
        subGain.gain.setValueAtTime(0.32, now);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
        sub.connect(subGain);
        subGain.connect(this.sfxGain);
        sub.start(now);
        sub.stop(now + 0.85);
    }
}
