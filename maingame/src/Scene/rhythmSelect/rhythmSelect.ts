import type { Scene } from "../../SceneChanger/Scene.ts";
import { getCoins } from "../../coin/coin.ts";
import { getTotalUnopenedPacks } from "../../SaveDataManager/saveDataManager.ts";
import html from "./index.html?raw";
import "./style.css";
import {
    SONGS,
    getHighScore,
    getNoteSpeed,
    getSelectedDifficulty,
    getSelectedSong,
    isSoundMuted,
    setNoteSpeed,
    setSelectedDifficulty,
    setSelectedSongId,
    setSoundMuted,
} from "./songs.ts";
import type { Difficulty } from "./songs.ts";
import { RhythmAudioEngine } from "../rhythmGame/audioEngine.ts";

let previewAudio: RhythmAudioEngine | null = null;

export const rhythmSelectScene: Scene = {
    enter(container: HTMLElement, changeScene): void {
        container.innerHTML = html;
        previewAudio = new RhythmAudioEngine();

        const songListEl = container.querySelector<HTMLElement>("#rsSongList")!;
        const jacketEl = container.querySelector<HTMLElement>("#rsJacket")!;
        const packTagEl = container.querySelector<HTMLElement>("#rsPackTag")!;
        const songTitleEl = container.querySelector<HTMLElement>("#rsSongTitle")!;
        const songSubtitleEl = container.querySelector<HTMLElement>("#rsSongSubtitle")!;
        const bpmEl = container.querySelector<HTMLElement>("#rsBpm")!;
        const threatEl = container.querySelector<HTMLElement>("#rsThreat")!;
        const lvEasyEl = container.querySelector<HTMLElement>("#rsLvEasy")!;
        const lvNormalEl = container.querySelector<HTMLElement>("#rsLvNormal")!;
        const lvHardEl = container.querySelector<HTMLElement>("#rsLvHard")!;
        const bestScoreEl = container.querySelector<HTMLElement>("#rsBestScore")!;
        const speedValEl = container.querySelector<HTMLElement>("#rsSpeedVal")!;
        const totalCoinsEl = container.querySelector<HTMLElement>("#rsTotalCoins")!;
        const totalPacksEl = container.querySelector<HTMLElement>("#rsTotalPacks")!;
        const muteBtn = container.querySelector<HTMLButtonElement>("#rsMuteBtn")!;
        const previewBtn = container.querySelector<HTMLButtonElement>("#rsPreviewBtn")!;
        const diffButtons = Array.from(container.querySelectorAll<HTMLButtonElement>(".rs-diff-tab"));

        const updateWallet = (): void => {
            totalCoinsEl.textContent = getCoins().toLocaleString();
            totalPacksEl.textContent = `${getTotalUnopenedPacks()}`;
        };

        const updateMuteButton = (): void => {
            muteBtn.textContent = isSoundMuted() ? "🔇" : "🔊";
        };

        const renderDetail = (): void => {
            const song = getSelectedSong();
            const diff = getSelectedDifficulty();

            jacketEl.style.background = `linear-gradient(135deg, ${song.theme.waterTop} 0%, ${song.theme.waterMid} 55%, ${song.theme.waterBottom} 100%)`;
            jacketEl.style.borderColor = song.theme.noteGlow;
            packTagEl.textContent = song.packName;
            songTitleEl.textContent = song.title;
            songSubtitleEl.textContent = song.subtitle;
            bpmEl.textContent = "158";
            threatEl.textContent = song.enemyThreat;

            lvEasyEl.textContent = `Lv.${song.levels.easy}`;
            lvNormalEl.textContent = `Lv.${song.levels.normal}`;
            lvHardEl.textContent = `Lv.${song.levels.hard}`;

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
            setNoteSpeed(getNoteSpeed() - 0.1);
            renderDetail();
        });

        container.querySelector("#rsSpeedUp")?.addEventListener("click", () => {
            previewAudio?.playUiClick();
            setNoteSpeed(getNoteSpeed() + 0.1);
            renderDetail();
        });

        muteBtn.addEventListener("click", () => {
            const next = !isSoundMuted();
            setSoundMuted(next);
            previewAudio?.setMuted(next);
            updateMuteButton();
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
        renderSongList();
        renderDetail();
    },

    exit(): void {
        if (previewAudio) {
            previewAudio.dispose();
            previewAudio = null;
        }
    },
};
