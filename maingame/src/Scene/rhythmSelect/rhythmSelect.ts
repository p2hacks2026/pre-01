import type { Scene } from "../../SceneChanger/Scene.ts";
import { computeActiveFishBuffs } from "../../Aquarium/fishEffects.ts";
import { getCoins } from "../../coin/coin.ts";
import { getTotalUnopenedPacks, tickAquariumVitals } from "../../SaveDataManager/saveDataManager.ts";
import html from "./index.html?raw";
import "./style.css";
import {
    SONGS,
    getCurrentTankHp,
    getHighScore,
    getNoteSpeed,
    getSelectedDifficulty,
    getSelectedSong,
    getTankRegenRatePerSec,
    isSoundMuted,
    setNoteSpeed,
    setSelectedDifficulty,
    setSelectedSongId,
    setSoundMuted,
} from "./songs.ts";
import type { Difficulty } from "./songs.ts";
import { RhythmAudioEngine } from "../rhythmGame/audioEngine.ts";

let previewAudio: RhythmAudioEngine | null = null;
let staminaTimer: number | null = null;

export const rhythmSelectScene: Scene = {
    enter(container: HTMLElement, changeScene): void {
        container.innerHTML = html;
        previewAudio = new RhythmAudioEngine();

        const rootEl = container.querySelector<HTMLElement>(".rs-root");
        const songListEl = container.querySelector<HTMLElement>("#rsSongList")!;
        const jacketEl = container.querySelector<HTMLElement>("#rsJacket")!;
        const packTagEl = container.querySelector<HTMLElement>("#rsPackTag")!;
        const songTitleEl = container.querySelector<HTMLElement>("#rsSongTitle")!;
        const songSubtitleEl = container.querySelector<HTMLElement>("#rsSongSubtitle")!;
        const bpmEl = container.querySelector<HTMLElement>("#rsBpm")!;
        const durationEl = container.querySelector<HTMLElement>("#rsDuration")!;
        const threatEl = container.querySelector<HTMLElement>("#rsThreat")!;
        const lvEasyEl = container.querySelector<HTMLElement>("#rsLvEasy")!;
        const lvNormalEl = container.querySelector<HTMLElement>("#rsLvNormal")!;
        const lvHardEl = container.querySelector<HTMLElement>("#rsLvHard")!;
        const lvExpertEl = container.querySelector<HTMLElement>("#rsLvExpert")!;
        const bestScoreEl = container.querySelector<HTMLElement>("#rsBestScore")!;
        const speedValEl = container.querySelector<HTMLElement>("#rsSpeedVal")!;
        const totalCoinsEl = container.querySelector<HTMLElement>("#rsTotalCoins")!;
        const totalPacksEl = container.querySelector<HTMLElement>("#rsTotalPacks")!;
        const settingsModalEl = container.querySelector<HTMLElement>("#rsSettingsModal")!;
        const muteBtn = container.querySelector<HTMLButtonElement>("#rsMuteBtn")!;
        const volRange = container.querySelector<HTMLInputElement>("#rsVolRange")!;
        const volText = container.querySelector<HTMLElement>("#rsVolText")!;
        const previewBtn = container.querySelector<HTMLButtonElement>("#rsPreviewBtn")!;
        const startBtn = container.querySelector<HTMLButtonElement>("#GoRhythmGame")!;
        const tankHpTextEl = container.querySelector<HTMLElement>("#rsTankHpText")!;
        const tankHpFillEl = container.querySelector<HTMLElement>("#rsTankHpFill")!;
        const tankRegenHintEl = container.querySelector<HTMLElement>("#rsTankRegenHint")!;
        const diffButtons = Array.from(container.querySelectorAll<HTMLButtonElement>(".rs-diff-tab"));

        tickAquariumVitals();
        const fishBuffs = computeActiveFishBuffs();
        const maxTankHp = Math.max(50, Math.round(100 * (1 + fishBuffs.habitatHp)));
        const regenRate = getTankRegenRatePerSec(fishBuffs.habitatRegeneration);

        const updateTankStaminaUi = (): void => {
            const hp = getCurrentTankHp(maxTankHp, fishBuffs.habitatRegeneration);
            const rounded = Math.floor(hp);
            const pct = maxTankHp > 0 ? Math.min(100, (hp / maxTankHp) * 100) : 0;

            tankHpTextEl.textContent = `${rounded} / ${maxTankHp}`;
            tankHpTextEl.classList.toggle("is-low", pct <= 25);
            tankHpFillEl.style.width = `${pct}%`;
            tankHpFillEl.classList.toggle("is-warn", pct > 25 && pct <= 50);
            tankHpFillEl.classList.toggle("is-low", pct <= 25);

            if (hp >= maxTankHp - 0.05) {
                tankRegenHintEl.textContent = "HP MAX（満タン）";
            } else {
                const buffLabel = fishBuffs.habitatRegeneration > 0 ? "（魚バフ適用中!）" : "";
                tankRegenHintEl.textContent = `回復中 +${regenRate.toFixed(1)} HP/秒 ${buffLabel}`;
            }

            // Require at least 1 HP to start playing (recovers within ~2s even from 0)
            startBtn.disabled = rounded <= 0;
            startBtn.style.opacity = rounded <= 0 ? "0.6" : "1";
        };

        const SETTINGS_STORAGE_KEY = "rhythmFishing_settings_v1";
        const loadVolumePct = (): number => {
            try {
                const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
                if (raw) {
                    const parsed = JSON.parse(raw) as { masterVolume?: number };
                    if (typeof parsed.masterVolume === "number") {
                        return Math.max(0, Math.min(100, Math.round(parsed.masterVolume)));
                    }
                }
            } catch {
                // ignore
            }
            return 80;
        };
        const saveVolumePct = (v: number): void => {
            try {
                localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ masterVolume: v }));
            } catch {
                // ignore
            }
        };

        const updateWallet = (): void => {
            totalCoinsEl.textContent = getCoins().toLocaleString();
            totalPacksEl.textContent = `${getTotalUnopenedPacks()}`;
        };

        const updateMuteButton = (): void => {
            muteBtn.textContent = isSoundMuted() ? "🔇 OFF" : "🔊 ON";
        };

        const initialVol = loadVolumePct();
        volRange.value = String(initialVol);
        volText.textContent = `${initialVol}%`;

        const renderDetail = (): void => {
            const song = getSelectedSong();
            const diff = getSelectedDifficulty();

            if (rootEl) {
                rootEl.dataset.track = song.audioTrack;
            }
            jacketEl.style.background = `linear-gradient(135deg, ${song.theme.waterTop} 0%, ${song.theme.waterMid} 55%, ${song.theme.waterBottom} 100%)`;
            jacketEl.style.borderColor = song.theme.noteGlow;
            packTagEl.textContent = song.packName;
            songTitleEl.textContent = song.title;
            songSubtitleEl.textContent = song.subtitle;
            bpmEl.textContent = String(song.bpm);
            const mins = Math.floor(song.durationSec / 60);
            const secs = Math.floor(song.durationSec % 60);
            durationEl.textContent = `約${mins}分${String(secs).padStart(2, "0")}秒`;
            threatEl.textContent = song.enemyThreat;

            lvEasyEl.textContent = `Lv.${song.levels.easy}`;
            lvNormalEl.textContent = `Lv.${song.levels.normal}`;
            lvHardEl.textContent = `Lv.${song.levels.hard}`;
            lvExpertEl.textContent = `Lv.${song.levels.expert}`;

            diffButtons.forEach((btn) => {
                btn.classList.toggle("is-active", btn.dataset.diff === diff);
            });

            const best = getHighScore(song.id, diff);
            bestScoreEl.textContent = best
                ? `${best.bestScore.toLocaleString()} (${best.bestRank}${best.fullCombo ? " / FC" : ""})`
                : "未プレイ";

            speedValEl.textContent = `${getNoteSpeed().toFixed(1)}x`;
        };

        const renderSongList = (): void => {
            const selected = getSelectedSong();
            const diff = getSelectedDifficulty();
            songListEl.innerHTML = "";

            SONGS.forEach((song) => {
                const best = getHighScore(song.id, diff);
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = `rs-song-item${song.id === selected.id ? " is-selected" : ""}`;
                btn.innerHTML = `
                    <div class="rs-song-item-left">
                        <div class="rs-song-item-title">${song.title}</div>
                        <div class="rs-song-item-sub">
                            <span class="rs-song-item-pack">${song.packName}</span>
                            <span>敵襲来: ${song.enemyThreat}</span>
                        </div>
                    </div>
                    <div class="rs-song-item-right">
                        ${best ? `<span class="rs-rank-chip">${best.bestRank}</span>` : ""}
                        <span class="rs-lv-pill">Lv.${song.levels[diff]}</span>
                    </div>
                `;
                btn.addEventListener("click", () => {
                    previewAudio?.playUiClick();
                    if (previewPlaying) {
                        previewAudio?.stop();
                        previewPlaying = false;
                        previewBtn.textContent = "♪ 試聴する";
                    }
                    setSelectedSongId(song.id);
                    renderSongList();
                    renderDetail();
                });
                songListEl.appendChild(btn);
            });
        };

        diffButtons.forEach((btn) => {
            btn.addEventListener("click", () => {
                const diff = btn.dataset.diff as Difficulty | undefined;
                if (!diff) return;
                previewAudio?.playUiClick();
                setSelectedDifficulty(diff);
                renderSongList();
                renderDetail();
            });
        });

        container.querySelector("#rsSpeedDown")?.addEventListener("click", () => {
            previewAudio?.playUiClick();
            setNoteSpeed(getNoteSpeed() - 0.2);
            renderDetail();
        });

        container.querySelector("#rsSpeedUp")?.addEventListener("click", () => {
            previewAudio?.playUiClick();
            setNoteSpeed(getNoteSpeed() + 0.2);
            renderDetail();
        });

        muteBtn.addEventListener("click", () => {
            const next = !isSoundMuted();
            setSoundMuted(next);
            previewAudio?.setMuted(next);
            updateMuteButton();
        });

        volRange.addEventListener("input", () => {
            const val = Number(volRange.value);
            volText.textContent = `${val}%`;
            saveVolumePct(val);
            if (isSoundMuted() && val > 0) {
                setSoundMuted(false);
                updateMuteButton();
            }
            previewAudio?.setMuted(isSoundMuted());
        });

        container.querySelector("#rsSettingsBtn")?.addEventListener("click", () => {
            previewAudio?.playUiClick();
            settingsModalEl.classList.remove("is-hidden");
        });
        container.querySelector("#rsSettingsClose")?.addEventListener("click", () => {
            previewAudio?.playUiClick();
            settingsModalEl.classList.add("is-hidden");
        });
        settingsModalEl.addEventListener("click", (e) => {
            if (e.target === settingsModalEl) {
                settingsModalEl.classList.add("is-hidden");
            }
        });
        container.querySelector("#rsGoPackTop")?.addEventListener("click", () => {
            previewAudio?.playUiClick();
            changeScene("packScene");
        });

        let previewPlaying = false;
        previewBtn.addEventListener("click", () => {
            if (!previewAudio) return;
            if (previewPlaying) {
                previewAudio.stop();
                previewPlaying = false;
                previewBtn.textContent = "♪ 試聴する";
            } else {
                previewPlaying = true;
                previewBtn.textContent = "■ 停止";
                void previewAudio.playPreview(getSelectedSong());
            }
        });

        container.querySelector("#GoRhythmGame")?.addEventListener("click", () => {
            previewAudio?.playUiClick();
            changeScene("rhythmGameScene");
        });

        container.querySelector("#GoMenu")?.addEventListener("click", () => {
            previewAudio?.playUiClick();
            changeScene("menuScene");
        });

        updateWallet();
        updateMuteButton();
        updateTankStaminaUi();
        if (staminaTimer !== null) window.clearInterval(staminaTimer);
        staminaTimer = window.setInterval(updateTankStaminaUi, 500);
        renderSongList();
        renderDetail();
    },

    exit(): void {
        if (staminaTimer !== null) {
            window.clearInterval(staminaTimer);
            staminaTimer = null;
        }
        if (previewAudio) {
            previewAudio.dispose();
            previewAudio = null;
        }
    },
};
