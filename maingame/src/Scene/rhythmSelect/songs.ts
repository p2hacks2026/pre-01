import type { Rarity } from "../../fishData/type/rarity.ts";
import type { HabitatType } from "../../fishData/type/habitType.ts";

export type Difficulty = "easy" | "normal" | "hard";

export type PackId = "pack01" | "pack02" | "pack03" | "pack04" | "pack05";

export type PackRarity = "normal" | "R" | "SR" | "?R";

export type CardRarity = Rarity;

export const HABITAT_LABELS: Record<HabitatType, string> = {
    river: "川",
    sea: "通常海",
    deepSea: "深海",
    land: "陸上",
};

export interface DirectCardDrop {
    name: string;
    habitat: HabitatType;
    rarity: CardRarity;
    effect: string;
}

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
    title: string;
    subtitle: string;
    bpm: number;
    durationSec: number;
    packName: string;
    packHabitat: HabitatType;
    enemyThreat: "低" | "中" | "高" | "極高";
    levels: Record<Difficulty, number>;
    theme: SongTheme;
    music: SongMusicProfile;
    directCards: DirectCardDrop[];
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
    packsEarned: Record<PackRarity, number>;
    directCards: DirectCardDrop[];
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
};

export const SONGS: SongInfo[] = [
    {
        id: "ocean-symphony",
        packId: "pack01",
        title: "Ocean Symphony",
        subtitle: "きらめく南国の海で釣り始め！",
        bpm: 118,
        durationSec: 90,
        packName: "通常海パック",
        packHabitat: "sea",
        enemyThreat: "低",
        levels: { easy: 3, normal: 6, hard: 9 },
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
        directCards: [
            { name: "マダイ", habitat: "sea", rarity: "C", effect: "コイン獲得量 +5%" },
            { name: "カクレクマノミ", habitat: "sea", rarity: "R", effect: "パック獲得確率 +3%" },
            { name: "クロマグロ", habitat: "sea", rarity: "SR", effect: "コイン獲得量 +20%" },
            { name: "リュウグウノツカイ", habitat: "sea", rarity: "?R", effect: "反転進化で全ステータス大上昇!" },
        ],
    },
    {
        id: "river-breeze",
        packId: "pack02",
        title: "River Breeze",
        subtitle: "せせらぎと木漏れ日の清流フィッシング",
        bpm: 108,
        durationSec: 88,
        packName: "清流・川パック",
        packHabitat: "river",
        enemyThreat: "低",
        levels: { easy: 2, normal: 5, hard: 8 },
        theme: {
            skyTop: "#6be5c4",
            waterTop: "#1db29a",
            waterMid: "#127c78",
            waterBottom: "#0a4c56",
            accent: "#72f7d4",
            noteGlow: "#8affea",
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
        directCards: [
            { name: "ヤマメ", habitat: "river", rarity: "C", effect: "飼育場HP +5%" },
            { name: "ニジマス", habitat: "river", rarity: "R", effect: "飼育場HP自動回復" },
            { name: "イトウ", habitat: "river", rarity: "SR", effect: "たまにミスが取り消される" },
            { name: "ブラックバス", habitat: "river", rarity: "?R", effect: "外来種デバフ → !Rで防御力特大UP" },
        ],
    },
    {
        id: "abyssal-pulse",
        packId: "pack03",
        title: "Abyssal Pulse",
        subtitle: "光の届かぬ深海からの神秘的なビート",
        bpm: 128,
        durationSec: 92,
        packName: "深海パック",
        packHabitat: "deepSea",
        enemyThreat: "中",
        levels: { easy: 4, normal: 7, hard: 10 },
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
        directCards: [
            { name: "チョウチンアンコウ", habitat: "deepSea", rarity: "C", effect: "レアパック確率 +2%" },
            { name: "メンダコ", habitat: "deepSea", rarity: "R", effect: "たまにミスが取り消される" },
            { name: "ダイオウイカ", habitat: "deepSea", rarity: "SR", effect: "飼育場防御力 +25%" },
            { name: "シーラカンス", habitat: "deepSea", rarity: "?R", effect: "反転進化でレア確定パック率UP!" },
        ],
    },
    {
        id: "coral-carnival",
        packId: "pack04",
        title: "Coral Carnival!",
        subtitle: "カラフルなサンゴ礁を駆けるハイテンポ祭典",
        bpm: 136,
        durationSec: 90,
        packName: "サンゴ礁パック",
        packHabitat: "sea",
        enemyThreat: "高",
        levels: { easy: 5, normal: 8, hard: 11 },
        theme: {
            skyTop: "#38bdf8",
            waterTop: "#0ea5e9",
            waterMid: "#0284c7",
            waterBottom: "#075985",
            accent: "#fb7185",
            noteGlow: "#fda4af",
            hasIsland: true,
        },
        music: {
            rootMidi: 65, // F4
            scale: [0, 2, 4, 7, 9, 12, 14, 16],
            chords: [
                [0, 4, 7],
                [7, 11, 14],
                [9, 12, 16],
                [5, 9, 12],
            ],
            melodyPattern: [0, 4, 5, 4, 7, 5, 4, 2, 3, 5, 6, 5, 4, 3, 2, 0],
            bassPattern: [0, 4, 7, 7, 9, 7, 5, 7],
            waveLead: "square",
            wavePad: "triangle",
            swing: 0,
        },
        directCards: [
            { name: "ナンヨウハギ", habitat: "sea", rarity: "C", effect: "コイン獲得確率 +4%" },
            { name: "チンアナゴ", habitat: "sea", rarity: "R", effect: "コイン獲得量 +10%" },
            { name: "ジンベエザメ", habitat: "sea", rarity: "SR", effect: "飼育場HP +30%" },
            { name: "オニヒトデ", habitat: "sea", rarity: "?R", effect: "反転進化でパック獲得率大UP!" },
        ],
    },
    {
        id: "plastic-storm",
        packId: "pack05",
        title: "Plastic Storm!!",
        subtitle: "サメ＆プラ怪人襲来！海と水槽を守り抜け！",
        bpm: 145,
        durationSec: 92,
        packName: "海洋防衛パック",
        packHabitat: "land",
        enemyThreat: "極高",
        levels: { easy: 6, normal: 9, hard: 12 },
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
        directCards: [
            { name: "アオウミガメ", habitat: "land", rarity: "C", effect: "飼育場防御力 +8%" },
            { name: "アシカ", habitat: "land", rarity: "R", effect: "飼育場HP自動回復" },
            { name: "ホッキョクグマ", habitat: "land", rarity: "SR", effect: "敵への攻撃力 +25%" },
            { name: "メガロドン", habitat: "land", rarity: "?R", effect: "反転進化でコイン爆発倍率UP!" },
        ],
    },
];

// Shared in-memory session state across the 3 rhythm scenes
interface RhythmSessionState {
    selectedSongId: string;
    selectedDifficulty: Difficulty;
    noteSpeed: number; // 1.0 to 2.5
    soundMuted: boolean;
    lastResult: RhythmPlayResult | null;
}

const sessionState: RhythmSessionState = {
    selectedSongId: SONGS[0].id,
    selectedDifficulty: "easy",
    noteSpeed: 1.5,
    soundMuted: false,
    lastResult: null,
};

const SCORE_STORAGE_KEY = "rhythmFishing_highScores_v1";
const INVENTORY_STORAGE_KEY = "rhythmFishing_rewards_v1";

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
    sessionState.noteSpeed = Math.max(1.0, Math.min(2.5, Math.round(speed * 10) / 10));
}

export function isSoundMuted(): boolean {
    return sessionState.soundMuted;
}

export function setSoundMuted(muted: boolean): void {
    sessionState.soundMuted = muted;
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

export interface StoredRewards {
    totalCoins: number;
    totalPacks: number;
    packsBySong: Record<string, Record<PackRarity, number>>;
    packsByPackId?: Record<PackId, Record<PackRarity, number>>;
    directCards: DirectCardDrop[];
}

export function loadStoredRewards(): StoredRewards {
    try {
        const raw = localStorage.getItem(INVENTORY_STORAGE_KEY);
        if (raw) {
            return JSON.parse(raw) as StoredRewards;
        }
    } catch {
        // fallback
    }
    return {
        totalCoins: 0,
        totalPacks: 0,
        packsBySong: {},
        packsByPackId: {
            pack01: { normal: 0, R: 0, SR: 0, "?R": 0 },
            pack02: { normal: 0, R: 0, SR: 0, "?R": 0 },
            pack03: { normal: 0, R: 0, SR: 0, "?R": 0 },
            pack04: { normal: 0, R: 0, SR: 0, "?R": 0 },
            pack05: { normal: 0, R: 0, SR: 0, "?R": 0 },
        },
        directCards: [],
    };
}

export function recordEarnedRewards(result: RhythmPlayResult): StoredRewards {
    const data = loadStoredRewards();
    data.totalCoins += result.coinsEarned;
    const packSum =
        result.packsEarned.normal +
        result.packsEarned.R +
        result.packsEarned.SR +
        result.packsEarned["?R"];
    data.totalPacks += packSum;
    if (!data.packsBySong[result.packName]) {
        data.packsBySong[result.packName] = { normal: 0, R: 0, SR: 0, "?R": 0 };
    }
    data.packsBySong[result.packName].normal += result.packsEarned.normal;
    data.packsBySong[result.packName].R += result.packsEarned.R;
    data.packsBySong[result.packName].SR += result.packsEarned.SR;
    data.packsBySong[result.packName]["?R"] += result.packsEarned["?R"];

    if (!data.packsByPackId) {
        data.packsByPackId = {
            pack01: { normal: 0, R: 0, SR: 0, "?R": 0 },
            pack02: { normal: 0, R: 0, SR: 0, "?R": 0 },
            pack03: { normal: 0, R: 0, SR: 0, "?R": 0 },
            pack04: { normal: 0, R: 0, SR: 0, "?R": 0 },
            pack05: { normal: 0, R: 0, SR: 0, "?R": 0 },
        };
    }
    data.packsByPackId[result.packId].normal += result.packsEarned.normal;
    data.packsByPackId[result.packId].R += result.packsEarned.R;
    data.packsByPackId[result.packId].SR += result.packsEarned.SR;
    data.packsByPackId[result.packId]["?R"] += result.packsEarned["?R"];

    if (result.directCards.length > 0) {
        data.directCards = [...data.directCards, ...result.directCards].slice(-120);
    }
    try {
        localStorage.setItem(INVENTORY_STORAGE_KEY, JSON.stringify(data));
    } catch {
        // Ignore storage errors
    }
    return data;
}
