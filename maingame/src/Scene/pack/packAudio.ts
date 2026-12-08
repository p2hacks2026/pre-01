import type { Rarity } from "../../fishData/type/rarity.ts";

export interface PackAudioController {
    ensure(): void;
    isMuted(): boolean;
    toggleMute(): boolean;
    playClick(): void;
    playTick(): void;
    playWhoosh(): void;
    playRipStep(progress: number): void;
    playTearSnap(): void;
    playBubbleBurst(): void;
    playTearChime(maxRank: number): void;
    playPromoHold(stepIdx: number): void;
    playPromoUpgrade(tier: 1 | 2 | 3): void;
    playPromoQuestion(isFourth: boolean): void;
    playReveal(rarity: Rarity): void;
    dispose(): void;
}

export function createPackAudio(): PackAudioController {
    let audioCtx: AudioContext | null = null;
    let muted = false;

    function ensureContext(): AudioContext | null {
        if (muted) return null;
        if (!audioCtx) {
            const AudioCtor = window.AudioContext
                ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (AudioCtor) audioCtx = new AudioCtor();
        }
        if (audioCtx && audioCtx.state === "suspended") {
            void audioCtx.resume().catch(() => {});
        }
        return audioCtx;
    }

    function playTone(
        freq: number,
        dur: number,
        type: OscillatorType = "sine",
        vol = 0.08,
        delay = 0,
    ): void {
        const ctx = ensureContext();
        if (!ctx) return;
        const now = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(vol, now + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + dur + 0.02);
    }

    return {
        ensure(): void {
            ensureContext();
        },

        isMuted(): boolean {
            return muted;
        },

        toggleMute(): boolean {
            muted = !muted;
            return muted;
        },

        playClick(): void {
            playTone(760, 0.05, "triangle", 0.055);
        },

        playTick(): void {
            playTone(1040, 0.025, "sine", 0.035);
        },

        playWhoosh(): void {
            playTone(380, 0.09, "sine", 0.05);
            playTone(560, 0.08, "triangle", 0.04, 0.03);
        },

        playRipStep(progress: number): void {
            const ctx = ensureContext();
            if (!ctx) return;
            const len = Math.floor(ctx.sampleRate * 0.045);
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const data = buf.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
            const src = ctx.createBufferSource();
            src.buffer = buf;
            const filter = ctx.createBiquadFilter();
            filter.type = "bandpass";
            filter.Q.value = 3.2;
            const baseFreq = 2200 + progress * 2400;
            filter.frequency.setValueAtTime(baseFreq, ctx.currentTime);
            filter.frequency.exponentialRampToValueAtTime(baseFreq * 1.25, ctx.currentTime + 0.04);
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0.085, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.045);
            src.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);
            src.start();
        },

        playTearSnap(): void {
            const ctx = ensureContext();
            if (!ctx) return;
            const len = Math.floor(ctx.sampleRate * 0.14);
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const data = buf.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.6);
            const src = ctx.createBufferSource();
            src.buffer = buf;
            const filter = ctx.createBiquadFilter();
            filter.type = "highpass";
            filter.frequency.setValueAtTime(2800, ctx.currentTime);
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0.2, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
            src.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);
            src.start();
            playTone(1320, 0.14, "sine", 0.09, 0);
            playTone(1760, 0.18, "triangle", 0.07, 0.02);
        },

        playBubbleBurst(): void {
            const ctx = ensureContext();
            if (!ctx) return;
            const freqs = [340, 440, 560, 680, 820, 980, 1180];
            freqs.forEach((f, idx) => {
                const start = ctx.currentTime + idx * 0.032 + Math.random() * 0.015;
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = "sine";
                osc.frequency.setValueAtTime(f * 0.85, start);
                osc.frequency.exponentialRampToValueAtTime(f * 1.65, start + 0.07);
                gain.gain.setValueAtTime(0.0001, start);
                gain.gain.exponentialRampToValueAtTime(0.055, start + 0.014);
                gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.08);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(start);
                osc.stop(start + 0.09);
            });
        },

        playTearChime(maxRank: number): void {
            const chord = maxRank >= 4 ? [523, 659, 784, 1046, 1318, 1568] : [523, 659, 784, 1046];
            chord.forEach((f, i) => playTone(f, 0.36, "triangle", 0.09, i * 0.045));
        },

        playPromoHold(stepIdx: number): void {
            const base = 330 + stepIdx * 28;
            playTone(base, 0.11, "sine", 0.055, 0);
        },

        playPromoUpgrade(tier: 1 | 2 | 3): void {
            if (tier === 1) {
                playTone(523, 0.16, "triangle", 0.085, 0);
                playTone(659, 0.2, "triangle", 0.085, 0.05);
            } else if (tier === 2) {
                playTone(659, 0.18, "triangle", 0.09, 0);
                playTone(830, 0.2, "triangle", 0.09, 0.045);
                playTone(988, 0.24, "sine", 0.085, 0.09);
            } else {
                [784, 988, 1175, 1568].forEach((f, i) => playTone(f, 0.32, "triangle", 0.095, i * 0.042));
            }
        },

        playPromoQuestion(isFourth: boolean): void {
            playTone(isFourth ? 196 : 165, 0.34, "sawtooth", 0.06, 0);
            [523, 659, 784, 1046, 1318, 1568, 2093].forEach((f, i) => {
                playTone(f, 0.38, "sine", 0.095, 0.04 + i * 0.042);
            });
        },

        playReveal(rarity: Rarity): void {
            if (rarity === "?R" || rarity === "!R") {
                [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => playTone(f, 0.3, "sine", 0.09, i * 0.045));
            } else if (rarity === "SR") {
                [587, 740, 880, 1174].forEach((f, i) => playTone(f, 0.28, "triangle", 0.09, i * 0.05));
            } else if (rarity === "R") {
                playTone(587, 0.16, "triangle", 0.08, 0);
                playTone(880, 0.22, "triangle", 0.08, 0.07);
            } else {
                playTone(523, 0.09, "sine", 0.05, 0);
            }
        },

        dispose(): void {
            if (audioCtx) {
                void audioCtx.close().catch(() => {});
                audioCtx = null;
            }
        },
    };
}
