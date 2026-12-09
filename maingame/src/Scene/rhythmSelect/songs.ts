import type { PackCounts, PackId } from "../../SaveData/rewards.ts";
import type { FishId } from "../../fishData/interface/fishId.ts";
import type { HabitatType } from "../../fishData/type/habitType.ts";

export type Difficulty = "easy" | "normal" | "hard" | "expert";
export type SongAudioTrack = "seijaku" | "unmei" | "packC" | "tokoyo" | "geometricTides" | "main";

export interface SongTheme {
    skyTop: string;
    waterTop: string;
    waterMid: string;
    waterBottom: string;
    accent: string;
    noteGlow: string;
    hasIsland: boolean;
}

export interface SongMusicProfile {
    rootMidi: number;
    scale: number[];
    chords: number[][];
    melodyPattern: number[];
    bassPattern: number[];
    waveLead: OscillatorType;
    wavePad: OscillatorType;
    swing: number;
}

export interface SongInfo {
    id: string;
    packId: PackId;
    audioTrack: SongAudioTrack;
    title: string;
    subtitle: string;
    bpm: number;
    durationSec: number;
    previewStartSec: number;
    packName: string;
    packHabitat: HabitatType;
    enemyThreat: "低" | "中" | "高" | "極高";
    levels: Record<Difficulty, number>;
    theme: SongTheme;
    music: SongMusicProfile;
}

export interface RhythmPlayResult {
    songId: string;
    packId: PackId;
    songTitle: string;
    packName: string;
    difficulty: Difficulty;
    score: number;
    maxCombo: number;
    accuracy: number;
    rank: "S!" | "A" | "B" | "C" | "D";
    isCleared: boolean;
    isFullCombo: boolean;
    isAllPerfect: boolean;
    isTankWiped: boolean;
    isNewRecord: boolean;
    judgments: {
        perfect: number;
        great: number;
        good: number;
        bad: number;
        miss: number;
    };
    missCanceledCount: number;
    newlyEvolvedFish: string[];
    enemiesDefeated: number;
    enemiesTotal: number;
    remainingTankHp: number;
    coinsEarned: number;
    packsEarned: PackCounts;
    caughtFishIds: FishId[];
}

export interface HighScoreRecord {
    bestScore: number;
    bestRank: "S!" | "A" | "B" | "C" | "D";
    fullCombo: boolean;
}

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
    easy: "Easy",
    normal: "Normal",
    hard: "Hard",
    expert: "Expert",
};

export const SONGS: SongInfo[] = [
    {
        id: "seijaku-no-soko-e",
        packId: "pack01",
        audioTrack: "seijaku",
        title: "静寂の底へ",
        subtitle: "静かな海の底へ沈む、蒼くきらめくグルーヴ",
        bpm: 120,
        durationSec: 147,
        previewStartSec: 48.0,
        packName: "通常海パック",
        packHabitat: "sea",
        enemyThreat: "低",
        levels: { easy: 3, normal: 6, hard: 9, expert: 16 },
        theme: {
            skyTop: "#49c6e5",
            waterTop: "#1f9ec9",
            waterMid: "#1374a8",
            waterBottom: "#0a4b78",
            accent: "#5ce1e6",
            noteGlow: "#7cf3ff",
            hasIsland: true,
        },
        music: {
            rootMidi: 60, // C4
            scale: [0, 2, 4, 7, 9, 12, 14, 16],
            chords: [
                [0, 4, 7],
                [5, 9, 12],
                [7, 11, 14],
                [4, 7, 11],
            ],
            melodyPattern: [0, 2, 3, 4, 5, 4, 3, 2, 3, 4, 5, 7, 5, 4, 2, 0],
            bassPattern: [0, 0, 5, 5, 7, 7, 4, 2],
            waveLead: "triangle",
            wavePad: "sine",
            swing: 0,
        },
    },
    {
        id: "unmei-wo-nurikaete",
        packId: "pack02",
        audioTrack: "unmei",
        title: "運命を塗り替えて",
        subtitle: "限界を超えて未来を掴む、魂の疾走ロックアンセム",
        bpm: 183,
        durationSec: 90,
        previewStartSec: 40.0,
        packName: "清流・川パック",
        packHabitat: "river",
        enemyThreat: "低",
        levels: { easy: 4, normal: 7, hard: 11, expert: 18 },
        theme: {
            skyTop: "#7f1d1d",
            waterTop: "#1e3a5f",
            waterMid: "#132944",
            waterBottom: "#081424",
            accent: "#fb7185",
            noteGlow: "#fda4af",
            hasIsland: true,
        },
        music: {
            rootMidi: 62, // D4
            scale: [0, 2, 4, 7, 9, 12, 14, 16],
            chords: [
                [0, 4, 7],
                [9, 12, 16],
                [5, 9, 12],
                [7, 11, 14],
            ],
            melodyPattern: [2, 3, 4, 2, 5, 4, 3, 0, 2, 4, 5, 4, 3, 2, 0, 2],
            bassPattern: [0, 0, -3, -3, 5, 5, 7, 7],
            waveLead: "sine",
            wavePad: "triangle",
            swing: 0.04,
        },
    },
    {
        id: "abyssal-pulse",
        packId: "pack03",
        audioTrack: "packC",
        title: "나만의 Canvas",
        subtitle: "暗闇の深海を光で描き出す、疾走ダンスビート",
        bpm: 128,
        durationSec: 121,
        previewStartSec: 32.0,
        packName: "深海パック",
        packHabitat: "deepSea",
        enemyThreat: "中",
        levels: { easy: 4, normal: 7, hard: 10, expert: 17 },
        theme: {
            skyTop: "#274c77",
            waterTop: "#16355e",
            waterMid: "#0d1f40",
            waterBottom: "#060e24",
            accent: "#60a5fa",
            noteGlow: "#93c5fd",
            hasIsland: false,
        },
        music: {
            rootMidi: 57, // A3 minor
            scale: [0, 2, 3, 5, 7, 8, 10, 12],
            chords: [
                [0, 3, 7],
                [8, 12, 15],
                [3, 7, 10],
                [5, 8, 12],
            ],
            melodyPattern: [0, 3, 4, 7, 6, 4, 3, 2, 0, 2, 3, 4, 5, 4, 3, 0],
            bassPattern: [0, 0, 8, 8, 3, 3, 5, 7],
            waveLead: "sawtooth",
            wavePad: "sine",
            swing: 0,
        },
    },
    {
        id: "tokoyo-no-kanata-e",
        packId: "pack04",
        audioTrack: "tokoyo",
        title: "常世の彼方へ",
        subtitle: "結界を越え、永遠の夜へ舞い踊る疾走シンフォニックビート",
        bpm: 174,
        durationSec: 93,
        previewStartSec: 22.0,
        packName: "サンゴ礁パック",
        packHabitat: "sea",
        enemyThreat: "高",
        levels: { easy: 5, normal: 8, hard: 12, expert: 18 },
        theme: {
            skyTop: "#312e81",
            waterTop: "#1e1b4b",
            waterMid: "#17143a",
            waterBottom: "#09071a",
            accent: "#a78bfa",
            noteGlow: "#c4b5fd",
            hasIsland: false,
        },
        music: {
            rootMidi: 62, // D4 minor
            scale: [0, 2, 3, 5, 7, 8, 10, 12],
            chords: [
                [0, 3, 7],
                [8, 12, 15],
                [10, 14, 17],
                [7, 11, 14],
            ],
            melodyPattern: [0, 2, 3, 5, 7, 8, 7, 5, 3, 2, 3, 5, 7, 5, 3, 0],
            bassPattern: [0, 0, 8, 8, 10, 10, 7, 7],
            waveLead: "sawtooth",
            wavePad: "triangle",
            swing: 0,
        },
    },
    {
        id: "geometric-tides",
        packId: "pack05",
        audioTrack: "geometricTides",
        title: "geometric tides",
        subtitle: "幾何学の波紋が響く、深層リズムの海洋防衛戦",
        bpm: 128,
        durationSec: 87,
        previewStartSec: 30.0,
        packName: "海洋防衛パック",
        packHabitat: "land",
        enemyThreat: "極高",
        levels: { easy: 6, normal: 9, hard: 12, expert: 20 },
        theme: {
            skyTop: "#475569",
            waterTop: "#1e3a5f",
            waterMid: "#172554",
            waterBottom: "#0f172a",
            accent: "#f97316",
            noteGlow: "#fdba74",
            hasIsland: false,
        },
        music: {
            rootMidi: 64, // E4 minor
            scale: [0, 2, 3, 5, 7, 8, 10, 12],
            chords: [
                [0, 3, 7],
                [10, 14, 17],
                [8, 12, 15],
                [7, 11, 14],
            ],
            melodyPattern: [0, 0, 3, 4, 7, 6, 4, 3, 5, 4, 3, 2, 4, 3, 2, 0],
            bassPattern: [0, 0, 10, 10, 8, 8, 7, 7],
            waveLead: "sawtooth",
            wavePad: "square",
            swing: 0,
        },
    },
];

// Shared in-memory session state across the 3 rhythm scenes
interface RhythmSessionState {
    selectedSongId: string;
    selectedDifficulty: Difficulty;
    noteSpeed: number; // 1.0 to 4.5
    lastResult: RhythmPlayResult | null;
}

const SCORE_STORAGE_KEY = "rhythmFishing_highScores_v1";
const TANK_STAMINA_STORAGE_KEY = "rhythmFishing_tankStamina_v1";
const NOTE_SPEED_STORAGE_KEY = "rhythmFishing_noteSpeed_v1";
const BASE_TANK_REGEN_PER_SEC = 0.2; // Base off-play recovery: 0.2 HP/sec (~8m20s for 0 -> 100)

function loadSavedNoteSpeed(): number {
    try {
        const raw = localStorage.getItem(NOTE_SPEED_STORAGE_KEY);
        if (raw !== null) {
            const parsed = Number(raw);
            if (Number.isFinite(parsed)) {
                return Math.max(1.0, Math.min(4.5, Math.round(parsed * 10) / 10));
            }
        }
    } catch {
        // Ignore storage errors
    }
    return 1.5;
}

const sessionState: RhythmSessionState = {
    selectedSongId: SONGS[0].id,
    selectedDifficulty: "easy",
    noteSpeed: loadSavedNoteSpeed(),
    lastResult: null,
};

interface TankStaminaRecord {
    hp: number;
    updatedAt: number;
}

export function getTankRegenRatePerSec(regenBuff: number): number {
    return Math.max(0.1, BASE_TANK_REGEN_PER_SEC + Math.max(0, regenBuff) * 3.0);
}

/**
 * Reads persisted aquarium stamina HP and applies off-play regeneration for elapsed time
 * since the last rhythm game ended.
 */
export function getCurrentTankHp(maxTankHp: number, regenBuff: number): number {
    try {
        const raw = localStorage.getItem(TANK_STAMINA_STORAGE_KEY);
        if (!raw) return maxTankHp;
        const parsed = JSON.parse(raw) as Partial<TankStaminaRecord>;
        if (typeof parsed.hp !== "number" || typeof parsed.updatedAt !== "number") {
            return maxTankHp;
        }
        const elapsedSec = Math.max(0, (Date.now() - parsed.updatedAt) / 1000);
        const rate = getTankRegenRatePerSec(regenBuff);
        const recovered = parsed.hp + elapsedSec * rate;
        return Math.max(0, Math.min(maxTankHp, recovered));
    } catch {
        return maxTankHp;
    }
}

/**
 * Persists the aquarium's remaining HP at the end/exit of a rhythm game so the next play
 * resumes from this HP (plus any off-play regeneration accumulated in between).
 */
export function saveTankHp(currentHp: number, maxTankHp: number): void {
    const clamped = Math.max(0, Math.min(maxTankHp, currentHp));
    const record: TankStaminaRecord = {
        hp: clamped,
        updatedAt: Date.now(),
    };
    try {
        localStorage.setItem(TANK_STAMINA_STORAGE_KEY, JSON.stringify(record));
    } catch {
        // Ignore storage errors
    }
}

export function getSelectedSong(): SongInfo {
    return SONGS.find((s) => s.id === sessionState.selectedSongId) ?? SONGS[0];
}

export function setSelectedSongId(id: string): void {
    if (SONGS.some((s) => s.id === id)) {
        sessionState.selectedSongId = id;
    }
}

export function getSelectedDifficulty(): Difficulty {
    return sessionState.selectedDifficulty;
}

export function setSelectedDifficulty(diff: Difficulty): void {
    sessionState.selectedDifficulty = diff;
}

export function getNoteSpeed(): number {
    return sessionState.noteSpeed;
}

export function setNoteSpeed(speed: number): void {
    const clamped = Math.max(1.0, Math.min(4.5, Math.round(speed * 10) / 10));
    sessionState.noteSpeed = clamped;
    try {
        localStorage.setItem(NOTE_SPEED_STORAGE_KEY, String(clamped));
    } catch {
        // Ignore storage errors
    }
}

export function resetRhythmSaveData(): void {
    sessionState.lastResult = null;
    try {
        localStorage.removeItem(SCORE_STORAGE_KEY);
        localStorage.removeItem(TANK_STAMINA_STORAGE_KEY);
    } catch {
        // Ignore storage errors
    }
}

export function getLastResult(): RhythmPlayResult | null {
    return sessionState.lastResult;
}

export function setLastResult(result: RhythmPlayResult): void {
    sessionState.lastResult = result;
}

function getScoreKey(songId: string, diff: Difficulty): string {
    return `${songId}__${diff}`;
}

export function loadHighScores(): Record<string, HighScoreRecord> {
    try {
        const raw = localStorage.getItem(SCORE_STORAGE_KEY);
        if (!raw) return {};
        return JSON.parse(raw) as Record<string, HighScoreRecord>;
    } catch {
        return {};
    }
}

export function getHighScore(songId: string, diff: Difficulty): HighScoreRecord | null {
    const all = loadHighScores();
    return all[getScoreKey(songId, diff)] ?? null;
}

export function saveHighScore(
    songId: string,
    diff: Difficulty,
    score: number,
    rank: "S!" | "A" | "B" | "C" | "D",
    fullCombo: boolean
): boolean {
    const all = loadHighScores();
    const key = getScoreKey(songId, diff);
    const prev = all[key];
    const isNewRecord = !prev || score > prev.bestScore;
    if (isNewRecord) {
        all[key] = {
            bestScore: score,
            bestRank: rank,
            fullCombo: fullCombo || (prev?.fullCombo ?? false),
        };
    } else if (fullCombo && !prev.fullCombo) {
        all[key] = { ...prev, fullCombo: true };
    }
    try {
        localStorage.setItem(SCORE_STORAGE_KEY, JSON.stringify(all));
    } catch {
        // Ignore storage quota errors
    }
    return isNewRecord;
}
