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

export class RhythmAudioEngine {
    private ctx: AudioContext | null = null;
    private masterGain: GainNode | null = null;
    private musicGain: GainNode | null = null;
    private sfxGain: GainNode | null = null;
    private noiseBuffer: AudioBuffer | null = null;

    private decodedSongBuffers = new Map<SongAudioTrack, AudioBuffer>();
    private loadPromises = new Map<SongAudioTrack, Promise<AudioBuffer | null>>();
    private activeSongBuffer: AudioBuffer | null = null;
    private currentSource: AudioBufferSourceNode | null = null;

    private isPlaying = false;
    private isPaused = false;
    private songStartAudioTime = 0;
    private pausedSongTime = 0;
    private leadInSec = 2.0;
    private previewStopTimer: number | null = null;

    private ensureContext(): AudioContext {
        if (!this.ctx) {
            const AudioCtx =
                window.AudioContext ||
                (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            this.ctx = new AudioCtx();
            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = getMasterVolume();
            this.masterGain.connect(this.ctx.destination);

            this.musicGain = this.ctx.createGain();
            this.musicGain.gain.value = 0.78;
            this.musicGain.connect(this.masterGain);

            this.sfxGain = this.ctx.createGain();
            this.sfxGain.gain.value = 0.85;
            this.sfxGain.connect(this.masterGain);

            // White noise buffer for water splash / hit effects
            const len = Math.floor(this.ctx.sampleRate * 0.5);
            this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
            const data = this.noiseBuffer.getChannelData(0);
            for (let i = 0; i < len; i++) {
                data[i] = Math.random() * 2 - 1;
            }
        }
        if (this.ctx.state === "suspended") {
            void this.ctx.resume();
        }
        if (this.masterGain) {
            this.masterGain.gain.setValueAtTime(getMasterVolume(), this.ctx.currentTime);
        }
        return this.ctx;
    }

    public async preloadSong(track: SongAudioTrack): Promise<AudioBuffer | null> {
        const ctx = this.ensureContext();
        const cached = this.decodedSongBuffers.get(track);
        if (cached) {
            return cached;
        }
        let promise = this.loadPromises.get(track);
        if (!promise) {
            const url = AUDIO_TRACK_URLS[track];
            promise = fetch(url)
                .then((res) => res.arrayBuffer())
                .then((buf) => ctx.decodeAudioData(buf))
                .then((decoded) => {
                    this.decodedSongBuffers.set(track, decoded);
                    return decoded;
                })
                .catch((err) => {
                    console.warn(`Failed to decode audio track (${track}):`, err);
                    this.loadPromises.delete(track);
                    return null;
                });
            this.loadPromises.set(track, promise);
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

        this.leadInSec = leadInSec;
        this.isPlaying = true;
        this.isPaused = false;
        this.songStartAudioTime = ctx.currentTime + leadInSec;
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
            void this.ctx.resume();
        }
        const now = this.ctx.currentTime;
        this.songStartAudioTime = now - this.pausedSongTime;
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
        this.isPlaying = false;
        this.isPaused = false;
        if (this.previewStopTimer !== null) {
            window.clearTimeout(this.previewStopTimer);
            this.previewStopTimer = null;
        }
        this.stopCurrentSource();
    }

    public dispose(): void {
        this.stop();
        if (this.ctx) {
            void this.ctx.close();
            this.ctx = null;
            this.masterGain = null;
            this.musicGain = null;
            this.sfxGain = null;
            this.noiseBuffer = null;
            this.decodedSongBuffers.clear();
            this.loadPromises.clear();
            this.activeSongBuffer = null;
        }
    }

    public getLeadInSec(): number {
        return this.leadInSec;
    }

    // Play a short chorus preview in Song Select
    public async playPreview(song: SongInfo): Promise<void> {
        this.stop();
        const ctx = this.ensureContext();
        const buffer = await this.preloadSong(song.audioTrack);
        if (!buffer || !this.musicGain) return;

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
        src.start(now, startOffset, previewDuration);
        this.currentSource = src;
        this.isPlaying = true;

        this.previewStopTimer = window.setTimeout(() => {
            this.stop();
        }, previewDuration * 1000 + 100);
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
