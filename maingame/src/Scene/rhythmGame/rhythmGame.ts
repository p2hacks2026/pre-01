import type { Scene } from "../../SceneChanger/Scene.ts";
import { isRotationPromptVisible, onRotationPromptShown } from "../../ui/gameDisplay.ts";
import {
    aquariumView,
    grantRewards,
    tickAquariumVitals,
    wipeAllAquariums,
} from "../../SaveDataManager/saveDataManager.ts";
import type { PackRarity } from "../../SaveData/rewards.ts";
import html from "./index.html?raw";
import "./style.css";
import {
    DIFFICULTY_LABELS,
    getCurrentTankHp,
    getNoteSpeed,
    getSelectedDifficulty,
    getSelectedSong,
    saveHighScore,
    saveTankHp,
    setLastResult,
} from "../rhythmSelect/songs.ts";
import type { RhythmPlayResult } from "../rhythmSelect/songs.ts";
import { getCards, getFishIdsByPack, getFishIdsByRarity } from "../../cards/getCard.ts";
import type { FishId } from "../../fishData/interface/fishId.ts";
import type { Rarity } from "../../fishData/type/rarity.ts";
import { RhythmAudioEngine } from "./audioEngine.ts";
import { analyzeSongAudioBuffer } from "./audioAnalyzer.ts";
import { generateChart, getHoldNoteLaneAt } from "./chartGenerator.ts";
import type { ChartNote, EnemyRaidSpec, TrackSide } from "./chartGenerator.ts";
import {
    computeTrackGeometry,
    getLaneCenterAtJudge,
    projectDepth,
    renderRhythmFrame,
} from "./renderer.ts";
import type {
    ActiveEnemyState,
    CaughtFishAnim,
    RodVisualState,
    ShotBeam,
    SplashEffect,
    TankSplashAnim,
} from "./renderer.ts";
import { formatFishEffects } from "../../cards/cardAssets.ts";

// Judgment tightness preset (change 1 line to revert to previous relaxed windows if needed)
const JUDGMENT_PRESET: "arcade" | "relaxed" = "arcade";

const PERFECT_WIN = JUDGMENT_PRESET === "arcade" ? 0.042 : 0.048;
const GREAT_WIN = JUDGMENT_PRESET === "arcade" ? 0.082 : 0.095;
const GOOD_WIN = JUDGMENT_PRESET === "arcade" ? 0.115 : 0.14;
const BAD_WIN = JUDGMENT_PRESET === "arcade" ? 0.175 : 0.225;
const MISS_CUTOFF = JUDGMENT_PRESET === "arcade" ? 0.135 : 0.155;
const GOOD_BREAKS_COMBO = JUDGMENT_PRESET === "arcade";
const ROD_MAX_HP = 10;
const ROD_MISS_DAMAGE = 2;
const ROD_BAD_DAMAGE = 1;
const ROD_REVIVE_SEC = 40; // seconds until a broken rod automatically revives

const KEY_TO_LANE: Record<string, 0 | 1 | 2 | 3> = {
    KeyD: 0,
    KeyF: 1,
    KeyJ: 2,
    KeyK: 3,
    ArrowLeft: 0,
    ArrowDown: 1,
    ArrowUp: 2,
    ArrowRight: 3,
};

let cleanupFn: (() => void) | null = null;

function computeComboMultiplier(combo: number): number {
    // Explosive / factorial-inspired coin & score multiplier curve
    return Math.round((1 + Math.pow(combo, 1.25) * 0.035) * 10) / 10;
}

function computeRank(accuracy: number, isCleared: boolean): "S!" | "A" | "B" | "C" | "D" {
    if (!isCleared) return "D";
    if (accuracy >= 95) return "S!";
    if (accuracy >= 86) return "A";
    if (accuracy >= 72) return "B";
    if (accuracy >= 55) return "C";
    return "D";
}

export const rhythmGameScene: Scene = {
    enter(container: HTMLElement, changeScene): void {
        if (cleanupFn) {
            cleanupFn();
            cleanupFn = null;
        }

        container.innerHTML = html;

        const song = getSelectedSong();
        const difficulty = getSelectedDifficulty();
        const noteSpeed = getNoteSpeed();
        // Unified note speed across all difficulties (Easy / Normal / Hard / Expert)
        const approachTime = 2.0 / noteSpeed; // Higher speed = shorter approach time

        const rootEl = container.querySelector<HTMLElement>(".rg-root")!;
        const canvas = container.querySelector<HTMLCanvasElement>("#rgCanvas")!;
        const ctx = canvas.getContext("2d")!;

        const songLabelEl = container.querySelector<HTMLElement>("#rgSongLabel")!;
        const scoreEl = container.querySelector<HTMLElement>("#rgScoreValue")!;
        const progressFillEl = container.querySelector<HTMLElement>("#rgProgressFill")!;
        const comboBoxEl = container.querySelector<HTMLElement>("#rgComboBox")!;
        const comboNumEl = container.querySelector<HTMLElement>("#rgComboNum")!;
        const comboMultEl = container.querySelector<HTMLElement>("#rgComboMult")!;
        const coinsEl = container.querySelector<HTMLElement>("#rgCoinsValue")!;
        const packsEl = container.querySelector<HTMLElement>("#rgPacksValue")!;
        const alertPillEl = container.querySelector<HTMLElement>("#rgAlertPill")!;
        const alertTextEl = container.querySelector<HTMLElement>("#rgAlertText")!;
        const dropToastEl = container.querySelector<HTMLElement>("#rgDropToast")!;
        const readyOverlayEl = container.querySelector<HTMLElement>("#rgReadyOverlay")!;
        const readyTextEl = container.querySelector<HTMLElement>("#rgReadyText")!;
        const finishOverlayEl = container.querySelector<HTMLElement>("#rgFinishOverlay")!;
        const finishTitleEl = container.querySelector<HTMLElement>("#rgFinishTitle")!;
        const finishSubEl = container.querySelector<HTMLElement>("#rgFinishSub")!;
        const pauseOverlayEl = container.querySelector<HTMLElement>("#rgPauseOverlay")!;
        const touchLanesEl = container.querySelector<HTMLElement>("#rgTouchLanes")!;

        songLabelEl.textContent = `${song.title} - ${DIFFICULTY_LABELS[difficulty]}`;

        const audio = new RhythmAudioEngine();

        let notes: ChartNote[] = [];
        let raids: EnemyRaidSpec[] = [];
        let spawnedRaidIds = new Set<number>();
        let activeEnemies: ActiveEnemyState[] = [];
        let totalDuration = song.durationSec;
        let beatOffsetSec = 0;

        let isStarted = false;
        let isPaused = false;
        let isFinished = false;
        let rafId: number | null = null;
        let lastFrameTs = performance.now();
        let visualTime = 0;

        // Refresh aquarium vitals (hunger/hp) before snapshotting stocked fish buffs for this play.
        tickAquariumVitals();
        const fishBuffs = aquariumView.computeActiveFishBuffs();
        const maxTankHp = Math.max(50, Math.round(100 * (1 + fishBuffs.habitatHp)));
        // Cap the damage multiplier when HP and sickness penalties make defense negative.
        const defenseMult = Math.max(0.2, Math.min(1.5, 1 - fishBuffs.habitatDefense));
        const missCancelChance = Math.max(0, Math.min(0.6, fishBuffs.missCancel));

        // Carry over aquarium HP (stamina) from previous play + off-play recovery
        let tankHp = Math.max(1, getCurrentTankHp(maxTankHp, fishBuffs.habitatRegeneration));
        let tankDamageFlash = 0;

        // Score, combo & rewards
        let score = 0;
        let combo = 0;
        let maxCombo = 0;
        let perfectCount = 0;
        let greatCount = 0;
        let goodCount = 0;
        let badCount = 0;
        let missCount = 0;
        let missCanceledCount = 0;
        let coinsEarned = 0;
        const packsEarned: Record<PackRarity, number> = { normal: 0, R: 0, SR: 0, "?R": 0 };
        const caughtFishIds: FishId[] = [];
        let enemiesDefeated = 0;

        // Visual FX state (each rod has independent HP)
        const lanePressed: [boolean, boolean, boolean, boolean] = [false, false, false, false];
        const lanePressFlash: [number, number, number, number] = [0, 0, 0, 0];
        const leftRod: RodVisualState = {
            targetLane: 0,
            currentLanePos: 0.4,
            whipAge: 0,
            pullStrength: 0.5,
            hp: ROD_MAX_HP,
            maxHp: ROD_MAX_HP,
            reviveTimer: 0,
            reviveDuration: ROD_REVIVE_SEC,
            brokenFlash: 0,
            reviveFlash: 0,
        };
        const rightRod: RodVisualState = {
            targetLane: 3,
            currentLanePos: 2.6,
            whipAge: 0,
            pullStrength: 0.5,
            hp: ROD_MAX_HP,
            maxHp: ROD_MAX_HP,
            reviveTimer: 0,
            reviveDuration: ROD_REVIVE_SEC,
            brokenFlash: 0,
            reviveFlash: 0,
        };
        const splashes: SplashEffect[] = [];
        const caughtFishes: CaughtFishAnim[] = [];
        const tankSplashes: TankSplashAnim[] = [];
        const shotBeams: ShotBeam[] = [];
        let toastTimer: number | null = null;
        let finishDelayTimer: number | null = null;
        let finishTransitionTimer: number | null = null;

        const FISH_PALETTES = [
            { body: "#2563eb", belly: "#dbeafe", fin: "#1e3a8a" },
            { body: "#ea580c", belly: "#ffedd5", fin: "#9a3412" },
            { body: "#0d9488", belly: "#ccfbf1", fin: "#115e59" },
            { body: "#eab308", belly: "#fef9c3", fin: "#a16207" },
            { body: "#0284c7", belly: "#e0f2fe", fin: "#075985" },
        ];

        const resizeCanvas = (): void => {
            const rect = container.getBoundingClientRect();
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            canvas.width = Math.max(1, Math.round(rect.width * dpr));
            canvas.height = Math.max(1, Math.round(rect.height * dpr));
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };

        resizeCanvas();

        const showDropToast = (kicker: string, name: string, sub: string, showMysteryCard = false): void => {
            if (toastTimer !== null) {
                window.clearTimeout(toastTimer);
            }
            dropToastEl.innerHTML = `
                ${showMysteryCard ? '<div class="rg-mystery-card" aria-hidden="true"><span>?</span></div>' : ""}
                <div class="rg-drop-toast-text">
                    <div class="rg-drop-toast-kicker">${kicker}</div>
                    <div class="rg-drop-toast-name">${name}</div>
                    <div class="rg-drop-toast-sub fish-effect-lines">${sub}</div>
                </div>
            `;
            dropToastEl.classList.remove("is-hidden");
            toastTimer = window.setTimeout(() => {
                dropToastEl.classList.add("is-hidden");
            }, 2600);
        };

        const updateHud = (songTime: number): void => {
            scoreEl.textContent = String(Math.round(score)).padStart(7, "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
            const pct = Math.max(0, Math.min(100, (songTime / Math.max(1, totalDuration)) * 100));
            progressFillEl.style.width = `${pct}%`;

            if (combo >= 2) {
                comboBoxEl.classList.remove("is-hidden");
                comboNumEl.textContent = `${combo}`;
                const mult = computeComboMultiplier(combo);
                comboMultEl.textContent = `COMBO × ${mult.toFixed(1)}!`;
            } else {
                comboBoxEl.classList.add("is-hidden");
            }

            coinsEl.textContent = coinsEarned.toLocaleString();
            const packTotal =
                packsEarned.normal + packsEarned.R + packsEarned.SR + packsEarned["?R"];
            packsEl.textContent = `${packTotal}`;
        };

        const triggerComboPop = (): void => {
            comboNumEl.classList.remove("is-pop");
            void comboNumEl.offsetWidth;
            comboNumEl.classList.add("is-pop");
            window.setTimeout(() => comboNumEl.classList.remove("is-pop"), 90);
        };

        type CatchOutcome =
            | { kind: "fish" }
            | { kind: "pack"; packRarity: PackRarity }
            | { kind: "card"; cardRarity: Rarity };

        // Reward lottery on successful catch (Pack & Direct Card rates scaled to 1/16 of original!)
        const rollCatchReward = (quality: "perfect" | "great" | "good"): CatchOutcome => {
            const mult = computeComboMultiplier(combo);
            const coinAmountMult = Math.max(0.25, 1 + fishBuffs.coinAmount);
            const coinWeight = Math.max(0.05, 0.20 + fishBuffs.coinChance * 0.25);
            const packWeight = Math.max(0.05 / 16, (0.15 + fishBuffs.packChance) / 16);
            const directWeight = 0.05 / 16;
            const directStart = coinWeight + packWeight;
            const totalWeight = Math.max(1.0, directStart + directWeight);
            const r = Math.random() * totalWeight;

            const addCoinReward = (): void => {
                const base = quality === "perfect" ? 5.4 : quality === "great" ? 3.6 : 2.1;
                coinsEarned += Math.max(1, Math.round(base * mult * coinAmountMult));
            };
            if (r < coinWeight) {
                addCoinReward();
                return { kind: "fish" };
            } else if (r < directStart) {
                // Card pack drop; combo, difficulty & rarePackChance buff boost guaranteed-rarity packs
                const rareBoost =
                    Math.min(0.18, combo * 0.002) +
                    (difficulty === "expert" ? 0.12 : difficulty === "hard" ? 0.08 : difficulty === "normal" ? 0.04 : 0) +
                    Math.max(0, fishBuffs.rarePackChance);
                const pr = Math.random();
                let rarity: PackRarity = "normal";
                if (pr < Math.min(1, 0.01 + rareBoost * 0.15)) rarity = "?R";
                else if (pr < Math.min(1, 0.04 + rareBoost * 0.35)) rarity = "SR";
                else if (pr < Math.min(1, 0.09 + rareBoost * 0.65)) rarity = "R";

                packsEarned[rarity]++;
                if (rarity !== "normal") {
                    audio.playPackDropSfx(true);
                    showDropToast("★ レアパック獲得!", `${rarity}確定パック`, `${song.packName} (${rarity}以上確定)`);
                } else {
                    audio.playPackDropSfx(false);
                }
                return { kind: "pack", packRarity: rarity };
            } else if (r < directStart + directWeight) {
                // 5% Direct Card Catch!
                const cr = Math.random();
                const diffBonus = difficulty === "expert" ? 0.09 : difficulty === "hard" ? 0.06 : difficulty === "normal" ? 0.03 : 0;
                const rarity = cr < 0.04 + diffBonus * 0.4 ? "?R"
                    : cr < 0.16 + diffBonus ? "SR"
                    : cr < 0.48 ? "R" : "C";
                const matching = getFishIdsByRarity(song.packId, rarity);
                const candidates = matching.length > 0 ? matching : getFishIdsByPack(song.packId);
                if (candidates.length === 0) {
                    addCoinReward();
                    return { kind: "fish" };
                }
                const id = candidates[Math.floor(Math.random() * candidates.length)];
                const picked = getCards(id.packId, id.fishId);
                if (!picked) {
                    addCoinReward();
                    return { kind: "fish" };
                }

                caughtFishIds.push(id);
                audio.playPackDropSfx(true);
                showDropToast(
                    `🎣 激レア直接釣獲! [${picked.currentRarity}]`,
                    picked.name,
                    formatFishEffects(picked),
                    true
                );
                return { kind: "card", cardRarity: picked.currentRarity };
            }
            return { kind: "fish" };
        };

        const applyRodDamage = (side: TrackSide, amount: number): void => {
            const targetRod = side === "left" ? leftRod : rightRod;
            if (targetRod.hp <= 0) return;
            targetRod.hp = Math.max(0, Math.round((targetRod.hp - amount) * 10) / 10);
            if (targetRod.hp === 0) {
                targetRod.reviveTimer = ROD_REVIVE_SEC;
                targetRod.brokenFlash = 1.0;
                audio.playTankDamageSfx();
                showDropToast(
                    "⚠ 釣り竿破損!",
                    `${side === "left" ? "左" : "右"}の釣り竿が壊れた！`,
                    `40秒経過か被弾で復活（報酬・攻撃不可）`
                );
            }
        };

        const finishGame = (isTankWiped: boolean): void => {
            if (isFinished) return;
            isFinished = true;
            audio.stop();
            pauseOverlayEl.classList.add("is-hidden");
            alertPillEl.classList.add("is-hidden");

            const judgedTotal = perfectCount + greatCount + goodCount + badCount + missCount;
            const accuracy =
                judgedTotal > 0
                    ? Math.round(
                          ((perfectCount * 1.0 + greatCount * 0.75 + goodCount * 0.4 + badCount * 0.1) /
                              judgedTotal) *
                              1000
                      ) / 10
                    : 0;

            const isCleared = !isTankWiped && accuracy >= 50 && judgedTotal > 0;
            const isAllGreat =
                isCleared &&
                goodCount === 0 &&
                badCount === 0 &&
                missCount === 0 &&
                judgedTotal > 0;
            const isFullCombo =
                isCleared &&
                missCount === 0 &&
                badCount === 0 &&
                (!GOOD_BREAKS_COMBO || goodCount === 0) &&
                judgedTotal > 0;
            const isAllPerfect = isAllGreat && greatCount === 0;
            const rank = computeRank(accuracy, isCleared);

            const isNewRecord = isCleared
                ? saveHighScore(song.id, difficulty, Math.round(score), rank, isFullCombo)
                : false;

            // If aquarium HP reached 0 (wiped), forfeit all coins, packs, and directly caught fish cards!
            const finalCoinsEarned = isTankWiped ? 0 : coinsEarned;
            const finalPacksEarned: Record<PackRarity, number> = isTankWiped
                ? { normal: 0, R: 0, SR: 0, "?R": 0 }
                : { ...packsEarned };
            const finalCaughtFishIds: FishId[] = isTankWiped ? [] : [...caughtFishIds];

            const result: RhythmPlayResult = {
                songId: song.id,
                packId: song.packId,
                songTitle: song.title,
                packName: song.packName,
                difficulty,
                score: Math.round(score),
                maxCombo,
                accuracy,
                rank,
                isCleared,
                isFullCombo,
                isAllPerfect,
                isTankWiped,
                isNewRecord,
                judgments: {
                    perfect: perfectCount,
                    great: greatCount,
                    good: goodCount,
                    bad: badCount,
                    miss: missCount,
                },
                missCanceledCount,
                newlyEvolvedFish: [],
                enemiesDefeated,
                enemiesTotal: raids.length,
                remainingTankHp: Math.max(0, Math.round((tankHp / maxTankHp) * 100)),
                coinsEarned: finalCoinsEarned,
                packsEarned: finalPacksEarned,
                caughtFishIds: finalCaughtFishIds,
            };

            // Persist remaining tank HP for the next play; if the aquarium was wiped & reset, restore HP to 100!
            saveTankHp(isTankWiped ? 100 : tankHp, isTankWiped ? 100 : maxTankHp);
            if (!isTankWiped) {
                result.newlyEvolvedFish = grantRewards(
                    result.coinsEarned, result.packId, result.packsEarned, result.caughtFishIds, { cleared: isCleared },
                );
            } else {
                wipeAllAquariums();
            }
            setLastResult(result);

            // Show GAME CLEAR / ALL GREAT / ALL PERFECT or FAILED banner after a short beat, then move to Result
            finishDelayTimer = window.setTimeout(() => {
                finishDelayTimer = null;
                const isFailed = isTankWiped || !isCleared;
                finishOverlayEl.classList.toggle("is-failed", isFailed);
                finishTitleEl.textContent = isFailed ? "FAILED" : "GAME CLEAR";

                finishSubEl.classList.remove("is-ap", "is-ag");
                if (isFailed) {
                    finishSubEl.classList.add("is-hidden");
                    audio.playGameFailedSfx();
                } else if (isAllPerfect) {
                    finishSubEl.textContent = "ALL PERFECT";
                    finishSubEl.classList.add("is-ap");
                    finishSubEl.classList.remove("is-hidden");
                    audio.playGameClearSfx("allPerfect");
                } else if (isAllGreat) {
                    finishSubEl.textContent = "ALL GREAT";
                    finishSubEl.classList.add("is-ag");
                    finishSubEl.classList.remove("is-hidden");
                    audio.playGameClearSfx("allGreat");
                } else {
                    finishSubEl.classList.add("is-hidden");
                    audio.playGameClearSfx("clear");
                }

                finishOverlayEl.classList.remove("is-hidden");

                finishTransitionTimer = window.setTimeout(() => {
                    finishTransitionTimer = null;
                    changeScene("rhythmResultScene");
                }, 2100);
            }, 450);
        };

        const handleLanePress = (lane: 0 | 1 | 2 | 3): void => {
            if (!isStarted || isPaused || isFinished) return;

            lanePressed[lane] = true;
            lanePressFlash[lane] = 1.0;

            const side: TrackSide = lane < 2 ? "left" : "right";
            if (side === "left") {
                leftRod.targetLane = lane;
                leftRod.whipAge = 1.0;
                leftRod.pullStrength = 0.38;
            } else {
                rightRod.targetLane = lane;
                rightRod.whipAge = 1.0;
                rightRod.pullStrength = 0.38;
            }

            // 1. Check if a revealed active enemy on this side can be shot!
            //    Cannot attack enemies while this side's fishing rod is broken (HP <= 0).
            const enemy = activeEnemies.find(
                (e) => !e.defeated && e.phase === "revealed" && e.side === side
            );
            if (enemy) {
                const sideRod = side === "left" ? leftRod : rightRod;
                if (sideRod.hp <= 0) {
                    audio.playMissSfx();
                    splashes.push({
                        lane,
                        age: 0,
                        duration: 0.38,
                        color: "#fda4af",
                        label: "竿なし!",
                    });
                    return;
                }
                const raidSpec = raids.find((r) => r.id === enemy.id);
                const knockback = raidSpec ? raidSpec.knockback : 0.036;
                enemy.hp -= 1;
                enemy.hitFlash = 1.0;
                // Small knockback so the enemy stays dangerously close!
                enemy.progress = Math.max(0.32, enemy.progress - knockback);
                audio.playShotSfx();

                const rect = container.getBoundingClientRect();
                const g = computeTrackGeometry(rect.width, rect.height);
                const fromPos = getLaneCenterAtJudge(g, lane);
                const enemyDepth = projectDepth(g, enemy.progress);
                const enemyY = enemyDepth.y;
                const trackWAtEnemy = enemyDepth.rightX - enemyDepth.leftX;
                const enemyX = enemyDepth.leftX + trackWAtEnemy * (side === "left" ? 0.25 : 0.75);

                shotBeams.push({
                    fromX: fromPos.x,
                    fromY: fromPos.y,
                    toX: enemyX,
                    toY: enemyY,
                    age: 0,
                    duration: 0.16,
                });

                if (enemy.hp <= 0) {
                    enemy.defeated = true;
                    enemiesDefeated++;
                    const raidSpec = raids.find((r) => r.id === enemy.id);
                    const rawBonus = raidSpec ? raidSpec.bonusCoins : 300;
                    const bonus = Math.max(15, Math.round((rawBonus * 1.5) / 20));
                    coinsEarned += bonus;
                    packsEarned.normal += 1;
                    score += 1500;
                    audio.playEnemyDefeatSfx();
                    splashes.push({
                        lane,
                        age: 0,
                        duration: 0.65,
                        color: "#fde047",
                        label: "撃退!!",
                    });
                    showDropToast(
                        "💥 撃退ボーナス!",
                        `+${bonus} コイン & パック+1`,
                        enemy.kind === "shark" ? "サメを追い払った！" : "マイクロプラスチック怪人を浄化！"
                    );
                }
                return;
            }

            // 2. Normal & Hold rhythm note judgment
            const songTime = audio.getSongTime();
            const HOLD_HEAD_WIN = JUDGMENT_PRESET === "arcade" ? 0.14 : 0.2;
            let bestNote: ChartNote | null = null;
            let bestDiff = Infinity;

            for (const note of notes) {
                if (note.hit || note.missed || note.suppressed || note.holding) continue;
                if (note.lane !== lane) continue;
                const diff = Math.abs(note.time - songTime);
                if (diff < bestDiff) {
                    bestDiff = diff;
                    bestNote = note;
                }
            }

            const isBestHold = Boolean(bestNote && bestNote.duration && bestNote.duration > 0);
            const catchLimit = isBestHold ? HOLD_HEAD_WIN : GOOD_WIN;

            if (bestNote && bestDiff <= catchLimit) {
                if (isBestHold) {
                    bestNote.holding = true;
                    bestNote.holdLostSince = undefined;
                } else {
                    bestNote.hit = true;
                }

                const isPerfectOrGreat = bestDiff <= GREAT_WIN;
                if (isPerfectOrGreat || !GOOD_BREAKS_COMBO) {
                    combo++;
                    if (combo > maxCombo) maxCombo = combo;
                    triggerComboPop();
                } else {
                    // GOOD breaks combo in arcade judgment mode (like Project SEKAI / Bandori)
                    combo = 0;
                }

                const sideRod = side === "left" ? leftRod : rightRod;
                const rodAlive = sideRod.hp > 0;

                // Full fishing rod yank-up (only when the side's rod is intact)
                if (rodAlive) {
                    sideRod.whipAge = 1.0;
                    sideRod.pullStrength = 1.0;
                }

                const mult = computeComboMultiplier(combo);
                let outcome: CatchOutcome | null = null;
                if (bestDiff <= PERFECT_WIN) {
                    perfectCount++;
                    if (isBestHold) bestNote.headJudgment = "perfect";
                    score += Math.round(300 * mult);
                    audio.playHitSfx("perfect");
                    if (rodAlive) outcome = rollCatchReward("perfect");
                    splashes.push({ lane, age: 0, duration: 0.48, color: "#fde047", label: "PERFECT!" });
                } else if (bestDiff <= GREAT_WIN) {
                    greatCount++;
                    if (isBestHold) bestNote.headJudgment = "great";
                    score += Math.round(200 * mult);
                    audio.playHitSfx("great");
                    if (rodAlive) outcome = rollCatchReward("great");
                    splashes.push({ lane, age: 0, duration: 0.45, color: "#7cf3ff", label: "GREAT!" });
                } else {
                    goodCount++;
                    if (isBestHold) bestNote.headJudgment = "good";
                    score += Math.round(100 * mult);
                    audio.playHitSfx("good");
                    if (rodAlive) outcome = rollCatchReward("good");
                    splashes.push({ lane, age: 0, duration: 0.42, color: "#86efac", label: "GOOD" });
                }

                // Reel up the actual caught item only when the fishing rod is intact!
                if (rodAlive && outcome) {
                    const palette = FISH_PALETTES[Math.floor(Math.random() * FISH_PALETTES.length)];
                    caughtFishes.push({
                        lane,
                        side,
                        age: 0,
                        duration: outcome.kind === "fish" ? 0.56 : 0.72,
                        itemKind: outcome.kind,
                        packRarity: outcome.kind === "pack" ? outcome.packRarity : undefined,
                        cardRarity: outcome.kind === "card" ? outcome.cardRarity : undefined,
                        bodyColor: palette.body,
                        bellyColor: palette.belly,
                        finColor: palette.fin,
                        targetTankRatioX: 0.18 + Math.random() * 0.64,
                    });
                }
            } else if (bestNote && bestDiff <= BAD_WIN) {
                // Timing was way off (early/late BAD window): consume note, break combo, deal smaller rod HP damage!
                bestNote.missed = true;
                badCount++;
                combo = 0;
                audio.playMissSfx();
                applyRodDamage(side, ROD_BAD_DAMAGE);
                splashes.push({ lane, age: 0, duration: 0.46, color: "#c084fc", label: "BAD" });
            }
        };

        const completeHoldNote = (note: ChartNote): void => {
            note.holding = false;
            note.hit = true;
            note.holdCompleted = true;
            combo++;
            if (combo > maxCombo) maxCombo = combo;
            triggerComboPop();

            const side: TrackSide = note.lane < 2 ? "left" : "right";
            const sideRod = side === "left" ? leftRod : rightRod;
            const rodAlive = sideRod.hp > 0;
            if (rodAlive) {
                sideRod.whipAge = 1.0;
                sideRod.pullStrength = 1.0;
            }

            const mult = computeComboMultiplier(combo);
            score += Math.round(250 * mult);
            audio.playHitSfx("perfect");
            if (rodAlive) {
                rollCatchReward("perfect");
            }
            splashes.push({
                lane: note.lane,
                age: 0,
                duration: 0.48,
                color: "#f4d37e",
                label: "HOLD OK!",
            });
        };

        const breakHoldNote = (note: ChartNote): void => {
            note.holding = false;
            note.holdBroken = true;
            note.missed = true;
            if (note.headJudgment === "perfect") {
                perfectCount = Math.max(0, perfectCount - 1);
            } else if (note.headJudgment === "great") {
                greatCount = Math.max(0, greatCount - 1);
            } else if (note.headJudgment === "good") {
                goodCount = Math.max(0, goodCount - 1);
            }
            note.headJudgment = undefined;

            const breakLane = Math.max(0, Math.min(3, Math.round(getHoldNoteLaneAt(note, audio.getSongTime())))) as 0 | 1 | 2 | 3;
            if (missCancelChance > 0 && Math.random() < missCancelChance) {
                missCanceledCount++;
                goodCount++;
                audio.playHitSfx("good");
                splashes.push({
                    lane: breakLane,
                    age: 0,
                    duration: 0.5,
                    color: "#38bdf8",
                    label: "SAFE!",
                });
                return;
            }

            missCount++;
            combo = 0;
            audio.playMissSfx();

            const missSide: TrackSide = breakLane < 2 ? "left" : "right";
            applyRodDamage(missSide, ROD_MISS_DAMAGE);
            splashes.push({
                lane: breakLane,
                age: 0,
                duration: 0.42,
                color: "#f87171",
                label: "MISS",
            });
        };

        const HOLD_TAIL_FORGIVE = JUDGMENT_PRESET === "arcade" ? 0.18 : 0.3;
        const HOLD_RELEASE_GRACE = JUDGMENT_PRESET === "arcade" ? 0.18 : 0.35;

        const isHoldNoteSatisfied = (note: ChartNote, songTime: number): boolean => {
            const expectedLane = getHoldNoteLaneAt(note, songTime);
            // In arcade mode, require tracking within ±0.72 of the curve so diagonal/S-curve slides genuinely matter!
            const tol = JUDGMENT_PRESET === "arcade" ? 0.72 : 1.1;
            for (let l = 0; l < 4; l++) {
                if (lanePressed[l] && Math.abs(l - expectedLane) <= tol) {
                    return true;
                }
            }
            for (const pLane of activePointers.values()) {
                if (Math.abs(pLane - expectedLane) <= tol) {
                    return true;
                }
            }
            return false;
        };

        const handleLaneRelease = (lane: 0 | 1 | 2 | 3): void => {
            lanePressed[lane] = false;
            if (!isStarted || isPaused || isFinished) return;
            const songTime = audio.getSongTime();
            const releasedSide: TrackSide = lane < 2 ? "left" : "right";
            for (const note of notes) {
                if (!note.holding) continue;
                const noteSide: TrackSide = note.lane < 2 ? "left" : "right";
                const curHoldSide: TrackSide = getHoldNoteLaneAt(note, songTime) < 2 ? "left" : "right";
                if (noteSide !== releasedSide && curHoldSide !== releasedSide) continue;
                if (isHoldNoteSatisfied(note, songTime)) continue;
                const endTime = note.time + (note.duration ?? 0);
                // If released near the tail, immediately reward completion; otherwise let tick()'s grace timer decide
                if (songTime >= endTime - HOLD_TAIL_FORGIVE) {
                    completeHoldNote(note);
                } else if (note.holdLostSince === undefined) {
                    note.holdLostSince = songTime;
                }
            }
        };

        const onKeyDown = (e: KeyboardEvent): void => {
            if (e.repeat) return;
            if (e.code === "Escape") {
                togglePause();
                return;
            }
            const lane = KEY_TO_LANE[e.code];
            if (lane !== undefined) {
                e.preventDefault();
                handleLanePress(lane);
            }
        };

        const onKeyUp = (e: KeyboardEvent): void => {
            const lane = KEY_TO_LANE[e.code];
            if (lane !== undefined) {
                handleLaneRelease(lane);
            }
        };

        const activePointers = new Map<number, 0 | 1 | 2 | 3>();
        const syncPointerLaneStates = (): void => {
            // Recompute touch-driven lanePressed flags cleanly when sliding across lanes
            for (let l = 0; l < 4; l++) {
                let held = false;
                for (const pLane of activePointers.values()) {
                    if (pLane === l) {
                        held = true;
                        break;
                    }
                }
                if (held) {
                    lanePressed[l] = true;
                }
            }
        };
        const hasImminentNoteOnLane = (lane: 0 | 1 | 2 | 3, songTime: number): boolean => {
            for (const note of notes) {
                if (note.hit || note.missed || note.suppressed || note.holding) continue;
                if (note.lane !== lane) continue;
                if (Math.abs(note.time - songTime) <= GOOD_WIN + 0.04) return true;
            }
            return false;
        };

        const getLaneFromPoint = (
            clientX: number,
            clientY: number,
            allowBorderAssist = false
        ): 0 | 1 | 2 | 3 | null => {
            const rect = rootEl.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return null;
            // Match exact 3D perspective lane dividers up to judgeY; below judgeY, keep straight columns aligned with judgeY
            const g = computeTrackGeometry(rect.width, rect.height);
            const localX = clientX - rect.left;
            const localY = clientY - rect.top;
            const clampedY = Math.max(g.topY + 1, Math.min(g.judgeY, localY));
            const factor = (clampedY - g.topY) / (g.judgeY - g.topY);
            const rowLeftX = g.topLeftX + (g.judgeLeftX - g.topLeftX) * factor;
            const rowRightX = g.topRightX + (g.judgeRightX - g.topRightX) * factor;
            const rowW = Math.max(1, rowRightX - rowLeftX);
            const laneFloat = ((localX - rowLeftX) / rowW) * 4;
            let idx = Math.max(0, Math.min(3, Math.floor(laneFloat))) as 0 | 1 | 2 | 3;

            // Smart Border-Line Assist: if finger lands within ±14% of a lane divider and the adjacent lane has an imminent note, snap cleanly!
            if (allowBorderAssist && isStarted && !isPaused && !isFinished) {
                const frac = laneFloat - Math.floor(laneFloat);
                const songTime = audio.getSongTime();
                if (!hasImminentNoteOnLane(idx, songTime)) {
                    if (frac < 0.14 && idx > 0) {
                        const leftNeighbor = (idx - 1) as 0 | 1 | 2 | 3;
                        if (hasImminentNoteOnLane(leftNeighbor, songTime)) idx = leftNeighbor;
                    } else if (frac > 0.86 && idx < 3) {
                        const rightNeighbor = (idx + 1) as 0 | 1 | 2 | 3;
                        if (hasImminentNoteOnLane(rightNeighbor, songTime)) idx = rightNeighbor;
                    }
                }
            }
            return idx;
        };
        const onPointerDown = (e: PointerEvent): void => {
            audio.unlock();
            const lane = getLaneFromPoint(e.clientX, e.clientY, true);
            if (lane === null) return;
            e.preventDefault();
            activePointers.set(e.pointerId, lane);
            handleLanePress(lane);
        };
        const onPointerMove = (e: PointerEvent): void => {
            const prevLane = activePointers.get(e.pointerId);
            if (prevLane === undefined) return;
            const nextLane = getLaneFromPoint(e.clientX, e.clientY, false);
            if (nextLane === null || nextLane === prevLane) return;
            e.preventDefault();
            activePointers.set(e.pointerId, nextLane);
            // Turn on the new lane first so sliding holds never drop during transition!
            lanePressed[nextLane] = true;
            lanePressFlash[nextLane] = Math.max(lanePressFlash[nextLane], 0.55);
            // Release old lane only if no other active pointer is holding it
            let stillHeld = false;
            for (const pLane of activePointers.values()) {
                if (pLane === prevLane) {
                    stillHeld = true;
                    break;
                }
            }
            if (!stillHeld) {
                handleLaneRelease(prevLane);
            }
            syncPointerLaneStates();
        };
        const onPointerUp = (e: PointerEvent): void => {
            const lane = activePointers.get(e.pointerId);
            if (lane !== undefined) {
                activePointers.delete(e.pointerId);
                let stillHeld = false;
                for (const pLane of activePointers.values()) {
                    if (pLane === lane) {
                        stillHeld = true;
                        break;
                    }
                }
                if (!stillHeld) {
                    handleLaneRelease(lane);
                }
            }
        };

        // Prevent iOS/iPadOS Safari double-tap zoom & pinch zoom during rapid lane tapping
        const preventZoom = (e: Event): void => {
            e.preventDefault();
        };
        const prevHtmlTouchAction = document.documentElement.style.touchAction;
        const prevBodyTouchAction = document.body.style.touchAction;
        document.documentElement.style.touchAction = "manipulation";
        document.body.style.touchAction = "manipulation";

        const togglePause = (): void => {
            if (!isStarted || isFinished) return;
            isPaused = !isPaused;
            if (isPaused) {
                audio.pause();
                pauseOverlayEl.classList.remove("is-hidden");
            } else {
                pauseOverlayEl.classList.add("is-hidden");
                lastFrameTs = performance.now();
                audio.resume();
            }
        };

        const pauseForInterruption = (): void => {
            if (!isStarted || isFinished) return;
            activePointers.clear();
            lanePressed.fill(false);
            if (!isPaused) togglePause();
        };
        const onVisibilityChange = (): void => {
            if (document.hidden) pauseForInterruption();
        };
        const stopWatchingRotation = onRotationPromptShown(pauseForInterruption);
        document.addEventListener("visibilitychange", onVisibilityChange);

        container.querySelector("#rgPauseBtn")?.addEventListener("click", () => togglePause());
        container.querySelector("#rgResumeBtn")?.addEventListener("click", () => togglePause());
        container.querySelector("#rgRestartBtn")?.addEventListener("click", () => {
            changeScene("rhythmGameScene");
        });
        container.querySelector("#rgBackSelectBtn")?.addEventListener("click", () => {
            changeScene("rhythmSelectScene");
        });

        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("keyup", onKeyUp);
        window.addEventListener("resize", resizeCanvas);
        document.addEventListener("fullscreenchange", resizeCanvas);
        touchLanesEl.addEventListener("pointerdown", onPointerDown);
        window.addEventListener("pointermove", onPointerMove);
        touchLanesEl.addEventListener("touchend", preventZoom, { passive: false });
        canvas.addEventListener("touchend", preventZoom, { passive: false });
        rootEl.addEventListener("dblclick", preventZoom, { passive: false });
        rootEl.addEventListener("gesturestart", preventZoom, { passive: false });
        rootEl.addEventListener("gesturechange", preventZoom, { passive: false });
        rootEl.addEventListener("gestureend", preventZoom, { passive: false });
        window.addEventListener("pointerup", onPointerUp);
        window.addEventListener("pointercancel", onPointerUp);

        const tick = (nowTs: number): void => {
            const dt = Math.min(0.05, (nowTs - lastFrameTs) / 1000);
            lastFrameTs = nowTs;

            if (!isPaused && !isFinished) {
                visualTime += dt;
                const songTime = isStarted ? audio.getSongTime() : -2.0;

                // Update countdown overlay during lead-in
                if (isStarted) {
                    if (songTime < 0) {
                        const secLeft = Math.ceil(Math.abs(songTime));
                        readyTextEl.textContent = secLeft > 0 ? `${secLeft}` : "GO!";
                        readyOverlayEl.classList.remove("is-hidden");
                    } else if (songTime < 0.45) {
                        readyTextEl.textContent = "FISHING START!";
                        readyOverlayEl.classList.remove("is-hidden");
                    } else {
                        readyOverlayEl.classList.add("is-hidden");
                    }
                }

                // Spawn enemy raids disguised as normal notes at the top of the track!
                let warningText: string | null = null;
                let suppressedSide: TrackSide | null = null;

                for (const raid of raids) {
                    if (songTime >= raid.spawnTime && !spawnedRaidIds.has(raid.id)) {
                        spawnedRaidIds.add(raid.id);
                        // Suppress any overlapping regular note on the exact same lane at spawn
                        for (const note of notes) {
                            if (
                                !note.hit &&
                                !note.missed &&
                                note.lane === raid.disguiseLane &&
                                Math.abs(note.time - (songTime + approachTime)) < 0.35
                            ) {
                                note.suppressed = true;
                            }
                        }
                        activeEnemies.push({
                            id: raid.id,
                            kind: raid.kind,
                            side: raid.side,
                            disguiseLane: raid.disguiseLane,
                            phase: "disguised",
                            hp: raid.maxHp,
                            maxHp: raid.maxHp,
                            progress: 0.02,
                            hitFlash: 0,
                            transformFlash: 0,
                            defeated: false,
                        });
                    }
                }

                // Update active enemies:
                // - Disguised: descends just like a normal note until midpoint (0.47)
                // - Midpoint: suddenly transforms with alarm & shockwave, clearing that side's notes!
                // - Revealed: charges fast toward the aquarium!
                for (const enemy of activeEnemies) {
                    if (enemy.defeated) continue;
                    const spec = raids.find((r) => r.id === enemy.id);

                    if (enemy.phase === "disguised") {
                        enemy.progress += (1 / approachTime) * dt;
                        if (enemy.progress >= 0.47) {
                            enemy.phase = "revealed";
                            enemy.transformFlash = 1.0;
                            audio.playEnemyAmbushSfx();
                        }
                        continue;
                    }

                    const spd = spec ? spec.advanceSpeed : 0.4;
                    enemy.progress += spd * dt;
                    enemy.hitFlash = Math.max(0, enemy.hitFlash - dt * 5);
                    enemy.transformFlash = Math.max(0, enemy.transformFlash - dt * 2.2);
                    suppressedSide = enemy.side;
                    warningText = enemy.kind === "shark" ? "サメ急襲!! 連打で撃退!" : "プラ怪人急襲!! 連打で撃退!";

                    // Suppress incoming notes on this side while enemy is revealed
                    for (const note of notes) {
                        if (note.hit || note.missed || note.suppressed) continue;
                        const noteSide: TrackSide = note.lane < 2 ? "left" : "right";
                        const curHoldSide: TrackSide = getHoldNoteLaneAt(note, songTime) < 2 ? "left" : "right";
                        const endSide: TrackSide = (note.endLane ?? note.lane) < 2 ? "left" : "right";
                        if (note.holding) {
                            if (noteSide === enemy.side || curHoldSide === enemy.side || endSide === enemy.side) {
                                // Auto-complete active hold on this side so player can immediately fight the enemy
                                completeHoldNote(note);
                            }
                            continue;
                        }
                        if (
                            (noteSide === enemy.side || endSide === enemy.side) &&
                            note.time >= songTime - 0.2 &&
                            note.time <= songTime + approachTime + 0.5
                        ) {
                            note.suppressed = true;
                        }
                    }

                    // Enemy slams into the aquarium! (reduced by habitatDefense buff)
                    if (enemy.progress >= 1.0) {
                        const rawDmg = spec ? spec.tankDamage : 28;
                        const dmg = Math.max(4, Math.round(rawDmg * defenseMult));
                        tankHp = Math.max(0, tankHp - dmg);
                        tankDamageFlash = 1.0;
                        audio.playTankDamageSfx();
                        // Retreats only slightly so the threat stays urgent
                        enemy.progress = 0.58;

                        if (tankHp <= 0) {
                            finishGame(true);
                            return;
                        }

                        // Spec: taking a Shark/Plastic Monster attack revives any broken rod (HP === 0) to full HP!
                        const revivedSides: string[] = [];
                        if (leftRod.hp <= 0) {
                            leftRod.hp = leftRod.maxHp;
                            leftRod.reviveTimer = 0;
                            leftRod.reviveFlash = 1.0;
                            revivedSides.push("左");
                        }
                        if (rightRod.hp <= 0) {
                            rightRod.hp = rightRod.maxHp;
                            rightRod.reviveTimer = 0;
                            rightRod.reviveFlash = 1.0;
                            revivedSides.push("右");
                        }
                        if (revivedSides.length > 0) {
                            audio.playPackDropSfx(true);
                            showDropToast(
                                "✨ 釣り竿復活!!",
                                `${revivedSides.join("・")}の釣り竿が全回復！`,
                                "敵の攻撃を受けて釣り竿が復活した！"
                            );
                        }
                    }
                }

                if (warningText) {
                    alertTextEl.textContent = warningText;
                    alertPillEl.classList.remove("is-hidden");
                } else {
                    alertPillEl.classList.add("is-hidden");
                }

                // Update active Hold Notes (smooth sliding tracking, Rhythm Hive-style combo ticks, auto-complete at tail)
                for (const note of notes) {
                    if (!note.holding) continue;
                    const endTime = note.time + (note.duration ?? 0);
                    const holdSide: TrackSide = note.lane < 2 ? "left" : "right";
                    const sideRod = holdSide === "left" ? leftRod : rightRod;
                    const curLanePos = getHoldNoteLaneAt(note, songTime);
                    sideRod.targetLane = Math.max(0, Math.min(3, Math.round(curLanePos))) as 0 | 1 | 2 | 3;

                    // Award continuous combo & score ticks every 0.18s while holding (just like Rhythm Hive!)
                    const expectedTicks = Math.floor(Math.max(0, songTime - note.time) / 0.18);
                    const awarded = note.holdTicksAwarded ?? 0;
                    if (expectedTicks > awarded) {
                        const deltaTicks = expectedTicks - awarded;
                        note.holdTicksAwarded = expectedTicks;
                        combo += deltaTicks;
                        if (combo > maxCombo) maxCombo = combo;
                        score += Math.round(80 * deltaTicks * computeComboMultiplier(combo));
                        triggerComboPop();
                    }

                    if (songTime >= endTime - 0.08) {
                        completeHoldNote(note);
                    } else if (isHoldNoteSatisfied(note, songTime)) {
                        // Finger/key is actively holding — clear any release grace timer
                        note.holdLostSince = undefined;
                    } else if (songTime >= endTime - HOLD_TAIL_FORGIVE) {
                        completeHoldNote(note);
                    } else {
                        // Start or advance the 220ms grace window before breaking the hold
                        if (note.holdLostSince === undefined) {
                            note.holdLostSince = songTime;
                        } else if (songTime - note.holdLostSince >= HOLD_RELEASE_GRACE) {
                            breakHoldNote(note);
                        }
                    }
                }

                // Check missed notes (with `missCancel` buff support & fishing rod HP damage on MISS!)
                for (const note of notes) {
                    if (note.hit || note.missed || note.suppressed || note.holding) continue;
                    const cutoff = note.duration && note.duration > 0 ? Math.max(MISS_CUTOFF, 0.15) : MISS_CUTOFF;
                    if (songTime - note.time > cutoff) {
                        note.missed = true;
                        if (missCancelChance > 0 && Math.random() < missCancelChance) {
                            missCanceledCount++;
                            goodCount++;
                            audio.playHitSfx("good");
                            splashes.push({
                                lane: note.lane,
                                age: 0,
                                duration: 0.5,
                                color: "#38bdf8",
                                label: "SAFE!",
                            });
                        } else {
                            missCount++;
                            combo = 0;
                            audio.playMissSfx();

                            // MISS reduces the corresponding side's fishing rod HP (more than BAD)
                            const missSide: TrackSide = note.lane < 2 ? "left" : "right";
                            applyRodDamage(missSide, ROD_MISS_DAMAGE);

                            splashes.push({
                                lane: note.lane,
                                age: 0,
                                duration: 0.4,
                                color: "#f87171",
                                label: "MISS",
                            });
                        }
                    }
                }

                // Automatic time-based revival for broken fishing rods (40 seconds)
                if (isStarted) {
                    const timedRevives: string[] = [];
                    if (leftRod.hp <= 0 && leftRod.reviveTimer > 0) {
                        leftRod.reviveTimer = Math.max(0, leftRod.reviveTimer - dt);
                        if (leftRod.reviveTimer <= 0) {
                            leftRod.hp = leftRod.maxHp;
                            leftRod.reviveFlash = 1.0;
                            timedRevives.push("左");
                        }
                    }
                    if (rightRod.hp <= 0 && rightRod.reviveTimer > 0) {
                        rightRod.reviveTimer = Math.max(0, rightRod.reviveTimer - dt);
                        if (rightRod.reviveTimer <= 0) {
                            rightRod.hp = rightRod.maxHp;
                            rightRod.reviveFlash = 1.0;
                            timedRevives.push("右");
                        }
                    }
                    if (timedRevives.length > 0) {
                        audio.playPackDropSfx(true);
                        showDropToast(
                            "✨ 釣り竿修理完了!!",
                            `${timedRevives.join("・")}の釣り竿が復活！`,
                            "時間経過で釣り竿のHPが全回復した！"
                        );
                    }
                }

                // Decay flashes & animate rods / particles
                for (let i = 0; i < 4; i++) {
                    lanePressFlash[i] = Math.max(0, lanePressFlash[i] - dt * 5.2);
                }
                tankDamageFlash = Math.max(0, tankDamageFlash - dt * 2.5);

                leftRod.currentLanePos += (leftRod.targetLane - leftRod.currentLanePos) * Math.min(1, dt * 16);
                rightRod.currentLanePos += (rightRod.targetLane - rightRod.currentLanePos) * Math.min(1, dt * 16);
                leftRod.whipAge = Math.max(0, leftRod.whipAge - dt * 2.15);
                rightRod.whipAge = Math.max(0, rightRod.whipAge - dt * 2.15);
                leftRod.brokenFlash = Math.max(0, leftRod.brokenFlash - dt * 2.4);
                rightRod.brokenFlash = Math.max(0, rightRod.brokenFlash - dt * 2.4);
                leftRod.reviveFlash = Math.max(0, leftRod.reviveFlash - dt * 2.0);
                rightRod.reviveFlash = Math.max(0, rightRod.reviveFlash - dt * 2.0);

                for (let i = splashes.length - 1; i >= 0; i--) {
                    splashes[i].age += dt;
                    if (splashes[i].age >= splashes[i].duration) {
                        splashes.splice(i, 1);
                    }
                }

                for (let i = caughtFishes.length - 1; i >= 0; i--) {
                    const cf = caughtFishes[i];
                    cf.age += dt;
                    if (!cf.landedSplashTriggered && cf.age / cf.duration >= 0.84) {
                        cf.landedSplashTriggered = true;
                        tankSplashes.push({
                            ratioX: cf.targetTankRatioX,
                            age: 0,
                            duration: 0.55,
                        });
                    }
                    if (cf.age >= cf.duration) {
                        caughtFishes.splice(i, 1);
                    }
                }

                for (let i = tankSplashes.length - 1; i >= 0; i--) {
                    tankSplashes[i].age += dt;
                    if (tankSplashes[i].age >= tankSplashes[i].duration) {
                        tankSplashes.splice(i, 1);
                    }
                }

                for (let i = shotBeams.length - 1; i >= 0; i--) {
                    shotBeams[i].age += dt;
                    if (shotBeams[i].age >= shotBeams[i].duration) {
                        shotBeams.splice(i, 1);
                    }
                }

                // Render frame
                const rect = container.getBoundingClientRect();
                renderRhythmFrame(ctx, rect.width, rect.height, {
                    song,
                    songTime,
                    visualTime,
                    approachTime,
                    beatOffsetSec,
                    notes,
                    lanePressed,
                    lanePressFlash,
                    leftRod,
                    rightRod,
                    activeEnemies,
                    splashes,
                    caughtFishes,
                    tankSplashes,
                    shotBeams,
                    tankHp,
                    maxTankHp,
                    tankDamageFlash,
                    combo,
                    suppressedSide,
                });

                updateHud(songTime);

                // Check song end
                if (isStarted && songTime >= totalDuration) {
                    finishGame(false);
                    return;
                }
            }

            rafId = window.requestAnimationFrame(tick);
        };

        // Load MP3, analyze real decoded PCM for exact beat offset & onsets, generate chart, and start!
        const startWithDuration = (actualDuration: number, useAudioAnalysis: boolean): void => {
            if (isFinished) return;
            const activeBuf = useAudioAnalysis ? audio.getActiveSongBuffer() : null;
            const analysis = activeBuf
                ? analyzeSongAudioBuffer(song.audioTrack, activeBuf, song.bpm)
                : null;
            const chart = generateChart(song, difficulty, actualDuration, analysis);
            notes = chart.notes;
            raids = chart.raids;
            totalDuration = chart.totalDuration;
            beatOffsetSec = chart.beatOffsetSec ?? 0;
            isStarted = true;
            lastFrameTs = performance.now();
            if (document.hidden || isRotationPromptVisible()) pauseForInterruption();
        };

        void audio
            .startSong(song, 2.2)
            .then((actualDuration) => {
                startWithDuration(actualDuration, true);
            })
            .catch((err) => {
                console.warn("Failed to start rhythm audio, falling back to silent chart:", err);
                startWithDuration(song.durationSec, false);
            });

        rafId = window.requestAnimationFrame(tick);

        cleanupFn = () => {
            stopWatchingRotation();
            document.removeEventListener("visibilitychange", onVisibilityChange);
            if (!isFinished) {
                // Exiting mid-song also persists current tank HP & starts off-play recovery
                saveTankHp(tankHp, maxTankHp);
            }
            isFinished = true;
            if (rafId !== null) {
                window.cancelAnimationFrame(rafId);
                rafId = null;
            }
            if (toastTimer !== null) {
                window.clearTimeout(toastTimer);
                toastTimer = null;
            }
            if (finishDelayTimer !== null) {
                window.clearTimeout(finishDelayTimer);
                finishDelayTimer = null;
            }
            if (finishTransitionTimer !== null) {
                window.clearTimeout(finishTransitionTimer);
                finishTransitionTimer = null;
            }
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("keyup", onKeyUp);
            window.removeEventListener("resize", resizeCanvas);
            document.removeEventListener("fullscreenchange", resizeCanvas);
            touchLanesEl.removeEventListener("pointerdown", onPointerDown);
            window.removeEventListener("pointermove", onPointerMove);
            touchLanesEl.removeEventListener("touchend", preventZoom);
            canvas.removeEventListener("touchend", preventZoom);
            rootEl.removeEventListener("dblclick", preventZoom);
            rootEl.removeEventListener("gesturestart", preventZoom);
            rootEl.removeEventListener("gesturechange", preventZoom);
            rootEl.removeEventListener("gestureend", preventZoom);
            window.removeEventListener("pointerup", onPointerUp);
            window.removeEventListener("pointercancel", onPointerUp);
            document.documentElement.style.touchAction = prevHtmlTouchAction;
            document.body.style.touchAction = prevBodyTouchAction;
            audio.dispose();
        };
    },

    exit(): void {
        if (cleanupFn) {
            cleanupFn();
            cleanupFn = null;
        }
    },
};
