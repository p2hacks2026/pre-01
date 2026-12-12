import type { Scene } from "../../SceneChanger/Scene.ts";
import { getCards } from "../../cards/getCard.ts";
import html from "./index.html?raw";
import "./style.css";
import {
    DIFFICULTY_LABELS,
    getLastResult,
    getSelectedDifficulty,
    getSelectedSong,
} from "../rhythmSelect/songs.ts";
import type { RhythmPlayResult } from "../rhythmSelect/songs.ts";
import { renderFishCardHtml } from "../../cards/cardAssets.ts";
import { attachCardTilt } from "../../cards/cardTilt.ts";

function buildFallbackResult(): RhythmPlayResult {
    const song = getSelectedSong();
    const diff = getSelectedDifficulty();
    return {
        songId: song.id,
        packId: song.packId,
        songTitle: song.title,
        packName: song.packName,
        difficulty: diff,
        score: 0,
        maxCombo: 0,
        accuracy: 0,
        rank: "C",
        isCleared: true,
        isFullCombo: false,
        isAllPerfect: false,
        isTankWiped: false,
        isNewRecord: false,
        judgments: { perfect: 0, great: 0, good: 0, bad: 0, miss: 0 },
        missCanceledCount: 0,
        newlyEvolvedFish: [],
        enemiesDefeated: 0,
        enemiesTotal: 0,
        remainingTankHp: 100,
        coinsEarned: 0,
        packsEarned: { normal: 0, R: 0, SR: 0, "?R": 0 },
        caughtFishIds: [],
    };
}

export const rhythmResultScene: Scene = {
    enter(container: HTMLElement, changeScene): void {
        container.innerHTML = html;

        const res = getLastResult() ?? buildFallbackResult();

        const statusBadgeEl = container.querySelector<HTMLElement>("#rrStatusBadge")!;
        const songTitleEl = container.querySelector<HTMLElement>("#rrSongTitle")!;
        const diffBadgeEl = container.querySelector<HTMLElement>("#rrDiffBadge")!;
        const extraBadgesEl = container.querySelector<HTMLElement>("#rrExtraBadges")!;
        const rankCircleEl = container.querySelector<HTMLElement>("#rrRankCircle")!;
        const rankTextEl = container.querySelector<HTMLElement>("#rrRankText")!;
        const scoreNumEl = container.querySelector<HTMLElement>("#rrScoreNum")!;
        const accuracyEl = container.querySelector<HTMLElement>("#rrAccuracy")!;
        const maxComboEl = container.querySelector<HTMLElement>("#rrMaxCombo")!;
        const perfectEl = container.querySelector<HTMLElement>("#rrPerfect")!;
        const greatEl = container.querySelector<HTMLElement>("#rrGreat")!;
        const goodEl = container.querySelector<HTMLElement>("#rrGood")!;
        const badEl = container.querySelector<HTMLElement>("#rrBad")!;
        const missEl = container.querySelector<HTMLElement>("#rrMiss")!;
        const enemiesEl = container.querySelector<HTMLElement>("#rrEnemies")!;
        const tankHpEl = container.querySelector<HTMLElement>("#rrTankHp")!;
        const coinsEarnedEl = container.querySelector<HTMLElement>("#rrCoinsEarned")!;
        const packNameEl = container.querySelector<HTMLElement>("#rrPackName")!;
        const packsTotalEl = container.querySelector<HTMLElement>("#rrPacksTotal")!;
        const packBreakdownEl = container.querySelector<HTMLElement>("#rrPackBreakdown")!;
        const directCountEl = container.querySelector<HTMLElement>("#rrDirectCount")!;
        const directCardsEl = container.querySelector<HTMLElement>("#rrDirectCards")!;

        if (res.isTankWiped) {
            statusBadgeEl.textContent = "飼育場 全滅...";
            statusBadgeEl.classList.add("is-wiped");
        } else if (!res.isCleared) {
            statusBadgeEl.textContent = "STAGE FAILED...";
            statusBadgeEl.classList.add("is-wiped");
        } else if (res.isAllPerfect) {
            statusBadgeEl.textContent = "ALL PERFECT!!";
        } else if (res.isFullCombo) {
            statusBadgeEl.textContent = "FULL COMBO!";
        } else {
            statusBadgeEl.textContent = "FISHING CLEAR!";
        }

        songTitleEl.textContent = res.songTitle;
        diffBadgeEl.textContent = DIFFICULTY_LABELS[res.difficulty];

        const extraBadges: string[] = [];
        if (res.isNewRecord) extraBadges.push("★ NEW RECORD!");
        if (res.isFullCombo) extraBadges.push("FULL COMBO");
        if (res.newlyEvolvedFish.length > 0) {
            extraBadges.push(`✨ 進化可能(水槽へ): ${res.newlyEvolvedFish.join(", ")}`);
        }
        if (res.isTankWiped) extraBadges.push("⚠ 魚が全滅しました");
        extraBadgesEl.innerHTML = extraBadges
            .map((b) => `<span class="rr-pill-badge">${b}</span>`)
            .join("");

        rankTextEl.textContent = res.rank;
        if (res.rank === "A") rankCircleEl.classList.add("rank-a");
        else if (res.rank === "B") rankCircleEl.classList.add("rank-b");
        else if (res.rank === "C" || res.rank === "D") rankCircleEl.classList.add("rank-cd");

        scoreNumEl.textContent = res.score.toLocaleString();
        accuracyEl.textContent = `${res.accuracy.toFixed(1)}%`;
        maxComboEl.textContent = `${res.maxCombo}`;
        perfectEl.textContent = `${res.judgments.perfect}`;
        greatEl.textContent = `${res.judgments.great}`;
        goodEl.textContent = `${res.judgments.good}`;
        badEl.textContent = `${res.judgments.bad}`;
        missEl.textContent = `${res.judgments.miss}`;
        enemiesEl.textContent = `${res.enemiesDefeated} / ${res.enemiesTotal}`;
        tankHpEl.textContent = `${res.remainingTankHp}%`;

        coinsEarnedEl.textContent = `+${res.coinsEarned.toLocaleString()}`;
        packNameEl.textContent = res.packName;
        const packSum =
            res.packsEarned.normal +
            res.packsEarned.R +
            res.packsEarned.SR +
            res.packsEarned["?R"];
        packsTotalEl.textContent = `× ${packSum}`;

        const breakdownChips: string[] = [];
        if (res.packsEarned.normal > 0) {
            breakdownChips.push(`<span class="rr-pack-chip">通常 ×${res.packsEarned.normal}</span>`);
        }
        if (res.packsEarned.R > 0) {
            breakdownChips.push(`<span class="rr-pack-chip is-rare">R確定 ×${res.packsEarned.R}</span>`);
        }
        if (res.packsEarned.SR > 0) {
            breakdownChips.push(`<span class="rr-pack-chip is-rare">SR確定 ×${res.packsEarned.SR}</span>`);
        }
        if (res.packsEarned["?R"] > 0) {
            breakdownChips.push(`<span class="rr-pack-chip is-rare">?R確定 ×${res.packsEarned["?R"]}</span>`);
        }
        if (breakdownChips.length === 0) {
            breakdownChips.push(`<span class="rr-pack-chip">今回ドロップなし</span>`);
        }
        packBreakdownEl.innerHTML = breakdownChips.join("");

        const caughtCards = res.caughtFishIds.flatMap(({ packId, fishId }) => {
            const fish = getCards(packId, fishId);
            return fish ? [renderFishCardHtml(fish)] : [];
        });
        directCountEl.textContent = `${caughtCards.length}枚`;
        if (caughtCards.length > 0) {
            directCardsEl.innerHTML = caughtCards.join("");
            directCardsEl.querySelectorAll<HTMLElement>(".rf-card").forEach((cardEl) => {
                cardEl.classList.add("card-tilt");
                const shine = document.createElement("div");
                shine.className = "card-tilt__shine";
                shine.setAttribute("aria-hidden", "true");
                cardEl.appendChild(shine);
                attachCardTilt(cardEl);
            });
        } else {
            directCardsEl.innerHTML = `<div class="rr-no-cards">今回は直接釣獲カードがありませんでした（高コンボでまた挑戦！）</div>`;
        }

        container.querySelector("#rrRetryBtn")?.addEventListener("click", () => {
            changeScene("rhythmGameScene");
        });
        container.querySelector("#GoRhythmSelect")?.addEventListener("click", () => {
            changeScene("rhythmSelectScene");
        });
        container.querySelector("#rrGoPackBtn")?.addEventListener("click", () => {
            changeScene("packScene");
        });
        container.querySelector("#rrGoMenuBtn")?.addEventListener("click", () => {
            changeScene("menuScene");
        });
    },

    exit(): void {
        // No persistent timers/listeners to clean up
    },
};
