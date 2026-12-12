import type { Scene } from "../../SceneChanger/Scene.ts";
import { aquariumView } from "../../SaveDataManager/saveDataManager.ts";
import { getCoins } from "../../coin/coin.ts";
import { getTotalUnopenedPacks, tickAquariumVitals } from "../../SaveDataManager/saveDataManager.ts";
import {
    getMasterVolumePercent,
    isSoundMuted,
    setMasterVolumePercent,
    setSoundMuted,
} from "../../settings/audioSettings.ts";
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
    setNoteSpeed,
    setSelectedDifficulty,
    setSelectedSongId,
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
        const speedValEl = container.querySelector<HTMLButtonElement>("#rsSpeedVal")!;
        const speedInputEl = container.querySelector<HTMLInputElement>("#rsSpeedInput");
        const speedPreviewEl = container.querySelector<HTMLElement>("#rsSpeedPreview");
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
        const updateTankStaminaUi = (): void => {
            const fishBuffs = aquariumView.computeActiveFishBuffs();
            const maxTankHp = Math.max(50, Math.round(100 * (1 + fishBuffs.habitatHp)));
            const regenRate = getTankRegenRatePerSec(fishBuffs.habitatRegeneration);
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

        const updateWallet = (): void => {
            totalCoinsEl.textContent = getCoins().toLocaleString();
            totalPacksEl.textContent = `${getTotalUnopenedPacks()}`;
        };

        const syncVolumeUi = (): void => {
            const muted = isSoundMuted();
            const volume = muted ? 0 : getMasterVolumePercent();
            muteBtn.textContent = muted ? "🔇 OFF" : "🔊 ON";
            volRange.value = String(volume);
            volText.textContent = `${volume}%`;
            previewAudio?.setMuted(muted);
        };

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

            const noteSpeed = getNoteSpeed();
            speedValEl.textContent = `${noteSpeed.toFixed(1)}x`;
            if (speedPreviewEl) {
                const approachSec = 2.0 / noteSpeed;
                speedPreviewEl.style.setProperty("--speed-dur", `${approachSec.toFixed(3)}s`);
            }
        };

        let previewPlaying = false;
        const resetPreviewButton = (): void => {
            previewPlaying = false;
            previewBtn.textContent = "♪ 試聴する";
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
                        resetPreviewButton();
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

        if (speedInputEl) {
            const openSpeedInput = (): void => {
                previewAudio?.playUiClick();
                speedInputEl.value = getNoteSpeed().toFixed(1);
                speedValEl.classList.add("is-hidden");
                speedInputEl.classList.remove("is-hidden");
                speedInputEl.focus();
                speedInputEl.select();
            };

            const commitSpeedInput = (apply: boolean): void => {
                if (speedInputEl.classList.contains("is-hidden")) return;
                if (apply) {
                    const normalized = speedInputEl.value
                        .trim()
                        .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
                        .replace(/[．。]/g, ".")
                        .replace(/x$/i, "");
                    const parsed = Number.parseFloat(normalized);
                    if (Number.isFinite(parsed)) {
                        setNoteSpeed(parsed);
                    }
                }
                speedInputEl.classList.add("is-hidden");
                speedValEl.classList.remove("is-hidden");
                renderDetail();
            };

            speedValEl.addEventListener("click", openSpeedInput);
            speedInputEl.addEventListener("blur", () => commitSpeedInput(true));
            speedInputEl.addEventListener("keydown", (e) => {
                if (e.key === "Enter") {
                    e.preventDefault();
                    commitSpeedInput(true);
                } else if (e.key === "Escape") {
                    e.preventDefault();
                    commitSpeedInput(false);
                }
            });
        }

        muteBtn.addEventListener("click", () => {
            setSoundMuted(!isSoundMuted());
            syncVolumeUi();
        });

        volRange.addEventListener("input", () => {
            setMasterVolumePercent(Number(volRange.value));
            syncVolumeUi();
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

        previewBtn.addEventListener("click", () => {
            if (!previewAudio) return;
            if (previewPlaying) {
                previewAudio.stop();
                resetPreviewButton();
            } else {
                previewPlaying = true;
                previewBtn.textContent = "■ 停止";
                void previewAudio.playPreview(getSelectedSong(), resetPreviewButton);
            }
        });

        container.querySelector("#GoRhythmGame")?.addEventListener("click", () => {
            previewAudio?.unlock();
            previewAudio?.playUiClick();
            changeScene("rhythmGameScene");
        });

        container.querySelector("#GoMenu")?.addEventListener("click", () => {
            previewAudio?.playUiClick();
            changeScene("menuScene");
        });

        updateWallet();
        syncVolumeUi();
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
