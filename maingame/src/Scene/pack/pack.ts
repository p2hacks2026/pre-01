import type { Scene } from "../../SceneChanger/Scene.ts";
import { getCoins } from "../../coin/coin.ts";
import { formatFishEffects } from "../../cards/cardAssets.ts";
import { attachCardTilt } from "../../cards/cardTilt.ts";
import { getCards, getFishIdsByPack } from "../../cards/getCard.ts";
import { PACK_DEFS } from "../../cards/packCatalog.ts";
import { HABITAT_LABELS } from "../../fishData/fishLabels.ts";
import type { FishId } from "../../fishData/interface/fishId.ts";
import { PACK_RARITIES } from "../../SaveData/rewards.ts";
import type { PackCounts, PackRarity } from "../../SaveData/rewards.ts";
import {
    getTotalUnopenedPacks,
    initSaveData,
    openPackRewards,
} from "../../SaveDataManager/saveDataManager.ts";
import { isSoundMuted, setSoundMuted } from "../../settings/audioSettings.ts";
import {
    buildPackCoverSvg,
    escapeHtml,
    renderDrawnCardHtml,
    renderFoilPackHtml,
} from "./packArtwork.ts";
import { createPackAudio } from "./packAudio.ts";
import {
    CARDS_PER_PACK,
    GRADE_META,
    RARITY_COLOR,
    RARITY_RANK,
    TEN_PULL_CARD_COUNT,
    TEN_PULL_PACK_COUNT,
    getPackCounts,
    getPackTotal,
    rollPackFishIds,
} from "./packOpening.ts";
import type { DrawnCard, OpenMode, OpeningSession, ResultFilter } from "./packOpening.ts";
import { createPack3dRenderer } from "./pack3d.ts";
import type { Pack3dCameraState, Pack3dController } from "./pack3d.ts";
import {
    buildPromotionSteps,
    renderPromotionPipsHtml,
    renderPromotionSymbolHtml,
} from "./packPromotion.ts";
import { createPackVfx, startMenuBackdropLoop } from "./packVfx.ts";
import html from "./index.html?raw";
import "./style.css";

let cleanupActiveScene: (() => void) | undefined;

export const packScene: Scene = {
    enter(container: HTMLElement, changeScene): void {
        cleanupActiveScene?.();
        initSaveData();
        container.innerHTML = html;

        const root = container.querySelector<HTMLElement>("#pkRoot");
        if (!root) return;

        const q = <T extends HTMLElement>(sel: string): T => {
            const el = root.querySelector<T>(sel);
            if (!el) throw new Error(`PackScene missing element: ${sel}`);
            return el;
        };

        root.querySelector("#GoMenu")?.addEventListener("click", () => {
            changeScene("menuScene");
        });

        const audio = createPackAudio();
        const stopBackdrop = startMenuBackdropLoop(root, q<HTMLCanvasElement>("#pkMenuBgCanvas"));
        const vfx = createPackVfx(root, q<HTMLCanvasElement>("#pkVfxCanvas"));

        let selectedIdx = 0;
        let selectedGrade: PackRarity = "normal";
        let pendingConfirm: { mode: OpenMode } | null = null;
        let openingSession: OpeningSession | null = null;
        let resultFilter: ResultFilter = "all";
        let isConsuming = false;
        let ringRafId = 0;
        let tearRafId = 0;
        const activeTimers: number[] = [];

        function scheduleTimer(fn: () => void, ms: number): number {
            const id = window.setTimeout(() => {
                const idx = activeTimers.indexOf(id);
                if (idx >= 0) activeTimers.splice(idx, 1);
                fn();
            }, ms);
            activeTimers.push(id);
            return id;
        }

        function clearAllTimers(): void {
            while (activeTimers.length > 0) {
                const id = activeTimers.pop();
                if (id !== undefined) window.clearTimeout(id);
            }
        }

        // ================= VIEW HELPERS =================
        const coinsEl = q<HTMLElement>("#pkCoinsVal");
        const totalPacksEl = q<HTMLElement>("#pkTotalPacksVal");
        const spotlightEl = q<HTMLElement>("#pkSpotlight");
        const gachaBgEl = q<HTMLElement>("#pkGachaBg");
        const carouselTrackEl = q<HTMLElement>("#pkCarouselTrack");
        const carouselDotsEl = q<HTMLElement>("#pkCarouselDots");
        const gradePillsEl = q<HTMLElement>("#pkGradePills");
        const packDescEl = q<HTMLElement>("#pkPackDescLine");
        const openOneBtn = q<HTMLButtonElement>("#pkOpenOneBtn");
        const openOneSub = q<HTMLElement>("#pkOpenOneSub");
        const openTenBtn = q<HTMLButtonElement>("#pkOpenTenBtn");
        const openTenSub = q<HTMLElement>("#pkOpenTenSub");
        const flashOverlayEl = q<HTMLElement>("#pkFlashOverlay");

        function triggerWhiteFlash(): void {
            flashOverlayEl.classList.remove("is-flashing");
            void flashOverlayEl.offsetWidth;
            flashOverlayEl.classList.add("is-flashing");
        }

        function setGachaMode(active: boolean, maxRank = 1): void {
            root!.classList.toggle("is-gacha-mode", active);
            gachaBgEl.className = "pk-bg-gacha";
            if (active) {
                if (maxRank >= 4) gachaBgEl.classList.add("tier-exr");
                else if (maxRank >= 3) gachaBgEl.classList.add("tier-sr");
            }
        }

        function switchView(viewId: string): void {
            root!.querySelectorAll<HTMLElement>(".pk-view").forEach((el) => {
                el.classList.toggle("is-active", el.id === viewId);
            });
        }

        // ================= VIEW 1: PACK SERIES SELECT =================
        function selectPackSeries(nextIdx: number, playSfx = false): void {
            const normalized = ((nextIdx % PACK_DEFS.length) + PACK_DEFS.length) % PACK_DEFS.length;
            if (normalized === selectedIdx) return;
            if (playSfx) audio.playClick();
            selectedIdx = normalized;
            selectedGrade = "normal";
            renderAllSelect();
        }

        function buildOpenPlan(counts: PackCounts, mode: OpenMode): { grade: PackRarity; take: number }[] | null {
            if (mode === "single") {
                return counts[selectedGrade] >= 1 ? [{ grade: selectedGrade, take: 1 }] : null;
            }
            const order: PackRarity[] = [selectedGrade, ...PACK_RARITIES.filter((g) => g !== selectedGrade)];
            const plan: { grade: PackRarity; take: number }[] = [];
            let needed = TEN_PULL_PACK_COUNT;
            for (const grade of order) {
                const take = Math.min(needed, counts[grade]);
                if (take > 0) {
                    plan.push({ grade, take });
                    needed -= take;
                }
                if (needed <= 0) break;
            }
            return needed <= 0 ? plan : null;
        }

        function renderAllSelect(): void {
            coinsEl.textContent = getCoins().toLocaleString();
            totalPacksEl.textContent = getTotalUnopenedPacks().toLocaleString();

            const currentPack = PACK_DEFS[selectedIdx];
            spotlightEl.style.setProperty("--pk-theme-glow", currentPack.glow);

            const counts = getPackCounts(currentPack.packId);
            if (counts[selectedGrade] === 0) {
                const avail = PACK_RARITIES.find((g) => counts[g] > 0);
                if (avail) selectedGrade = avail;
            }

            const n = PACK_DEFS.length;
            carouselTrackEl.innerHTML = PACK_DEFS.map((p, idx) => {
                let offset = idx - selectedIdx;
                if (offset > n / 2) offset -= n;
                if (offset < -n / 2) offset += n;
                let posClass = "is-far-right";
                if (offset === 0) posClass = "is-center";
                else if (offset === -1) posClass = "is-left";
                else if (offset === 1) posClass = "is-right";
                else if (offset < -1) posClass = "is-far-left";

                const total = getPackTotal(p.packId);
                return `
                    <div class="pk-pack-slot ${posClass} ${total === 0 ? "is-empty" : ""}" data-idx="${idx}">
                        <div class="pk-pack-slot-pack">${renderFoilPackHtml(p)}</div>
                        <div class="pk-slot-count-pill ${total > 0 ? "has-packs" : ""}">所持 ×${total}</div>
                    </div>
                `;
            }).join("");

            carouselTrackEl.querySelectorAll<HTMLElement>(".pk-pack-slot").forEach((slot) => {
                slot.addEventListener("click", () => {
                    selectPackSeries(Number(slot.dataset.idx), true);
                });
            });

            carouselDotsEl.innerHTML = PACK_DEFS.map((_, idx) =>
                `<button type="button" class="pk-cdot ${idx === selectedIdx ? "is-active" : ""}" data-idx="${idx}" aria-label="パック ${idx + 1}"></button>`,
            ).join("");
            carouselDotsEl.querySelectorAll<HTMLButtonElement>(".pk-cdot").forEach((dot) => {
                dot.addEventListener("click", () => {
                    selectPackSeries(Number(dot.dataset.idx), true);
                });
            });

            gradePillsEl.innerHTML = PACK_RARITIES.map((g) => {
                const qty = counts[g];
                const gCls = g === "?R" ? "grade-exr" : `grade-${g.toLowerCase()}`;
                return `
                    <button type="button" class="pk-grade-pill ${gCls} ${selectedGrade === g ? "is-selected" : ""} ${qty > 0 ? "has-qty" : ""}" data-grade="${g}">
                        <span>${GRADE_META[g].label}</span>
                        <span class="pk-grade-num">×${qty}</span>
                    </button>
                `;
            }).join("");

            gradePillsEl.querySelectorAll<HTMLButtonElement>(".pk-grade-pill").forEach((btn) => {
                btn.addEventListener("click", () => {
                    audio.playClick();
                    selectedGrade = btn.dataset.grade as PackRarity;
                    renderAllSelect();
                });
            });

            const registeredIds = getFishIdsByPack(currentPack.packId);
            const selectedQty = counts[selectedGrade];
            const seriesTotal = getPackTotal(currentPack.packId);
            const hasCards = registeredIds.length > 0;

            packDescEl.textContent = hasCards
                ? `${currentPack.packName}（${GRADE_META[selectedGrade].full}）｜ ${GRADE_META[selectedGrade].desc}（収録 ${registeredIds.length} 種）`
                : `${currentPack.packName} ｜ 収録カード準備中（cards.ts に未登録）`;

            openOneBtn.disabled = !hasCards || selectedQty < 1;
            openOneSub.textContent = !hasCards
                ? "収録カード準備中"
                : selectedQty >= 1
                ? `${GRADE_META[selectedGrade].label} ×1 消費 / ${CARDS_PER_PACK}枚`
                : "パック不足（音ゲーで獲得）";

            openTenBtn.disabled = !hasCards || seriesTotal < TEN_PULL_PACK_COUNT;
            openTenSub.textContent = !hasCards
                ? "収録カード準備中"
                : seriesTotal >= TEN_PULL_PACK_COUNT
                ? `${TEN_PULL_PACK_COUNT}パック消費 / ${TEN_PULL_CARD_COUNT}枚`
                : `あと ${TEN_PULL_PACK_COUNT - seriesTotal} パック必要`;
        }

        // ================= FINAL CONFIRMATION MODAL =================
        const confirmModal = q<HTMLElement>("#pkConfirmModal");
        const confirmOkBtn = q<HTMLButtonElement>("#pkConfirmOkBtn");

        function openConfirmModal(mode: OpenMode): void {
            const pack = PACK_DEFS[selectedIdx];
            if (getFishIdsByPack(pack.packId).length === 0) return;
            const counts = getPackCounts(pack.packId);
            const totalSeriesQty = getPackTotal(pack.packId);
            const plan = buildOpenPlan(counts, mode);
            if (!plan) return;

            pendingConfirm = { mode };
            q("#pkConfirmPackName").textContent = pack.packName;
            if (mode === "single") {
                q("#pkConfirmCost").textContent = `${GRADE_META[selectedGrade].full} ×1`;
                q("#pkConfirmRemain").textContent = `${counts[selectedGrade]} → ${counts[selectedGrade] - 1} パック`;
                q("#pkConfirmCards").textContent = `${CARDS_PER_PACK}枚`;
                confirmOkBtn.classList.remove("is-ten");
            } else {
                if (plan.length === 1) {
                    const only = plan[0];
                    q("#pkConfirmCost").textContent = `${GRADE_META[only.grade].full} ×${only.take}`;
                    q("#pkConfirmRemain").textContent = `${counts[only.grade]} → ${counts[only.grade] - only.take} パック`;
                } else {
                    q("#pkConfirmCost").textContent = plan
                        .map((step) => `${GRADE_META[step.grade].label} ×${step.take}`)
                        .join(" ＋ ");
                    q("#pkConfirmRemain").textContent = `シリーズ計 ${totalSeriesQty} → ${totalSeriesQty - TEN_PULL_PACK_COUNT} パック`;
                }
                q("#pkConfirmCards").textContent = `${TEN_PULL_CARD_COUNT}枚（10連）`;
                confirmOkBtn.classList.add("is-ten");
            }
            confirmModal.classList.add("is-open");
        }

        q("#pkConfirmCancelBtn").addEventListener("click", () => {
            audio.playClick();
            pendingConfirm = null;
            confirmModal.classList.remove("is-open");
        });
        confirmModal.addEventListener("click", (e) => {
            if (e.target === confirmModal) {
                pendingConfirm = null;
                confirmModal.classList.remove("is-open");
            }
        });
        confirmOkBtn.addEventListener("click", () => {
            if (!pendingConfirm || isConsuming) return;
            audio.ensure();
            audio.playClick();
            const { mode } = pendingConfirm;
            pendingConfirm = null;
            confirmModal.classList.remove("is-open");
            consumeAndOpen(mode);
        });

        // ================= CONSUME & DRAW VIA SHARED SAVE API =================
        function consumeAndOpen(mode: OpenMode): void {
            if (isConsuming) return;
            const pack = PACK_DEFS[selectedIdx];
            if (getFishIdsByPack(pack.packId).length === 0) return;

            const counts = getPackCounts(pack.packId);
            const plan = buildOpenPlan(counts, mode);
            if (!plan) return;

            isConsuming = true;
            try {
                const usedGrades: PackRarity[] = [];
                const consumption: Partial<PackCounts> = {};
                for (const step of plan) {
                    consumption[step.grade] = step.take;
                    for (let i = 0; i < step.take; i++) usedGrades.push(step.grade);
                }

                const rolledIds: FishId[] = [];
                for (const grade of usedGrades) {
                    rolledIds.push(...rollPackFishIds(pack.packId, grade));
                }

                if (rolledIds.length !== usedGrades.length * CARDS_PER_PACK) return;
                const drawn = openPackRewards(pack.packId, consumption, rolledIds);
                if (!drawn) return;

                let maxRank = 1;
                for (const card of drawn) {
                    const rank = RARITY_RANK[card.rarity] ?? 1;
                    if (rank > maxRank) maxRank = rank;
                }

                let revealCards = drawn;
                if (mode === "ten") {
                    const sorted = [...drawn].sort((a, b) => {
                        const rDiff = (RARITY_RANK[b.rarity] ?? 1) - (RARITY_RANK[a.rarity] ?? 1);
                        if (rDiff !== 0) return rDiff;
                        return (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0);
                    });
                    revealCards = sorted.slice(0, 5).reverse();
                }

                openingSession = {
                    pack,
                    mode,
                    gradeLabel: mode === "single" ? GRADE_META[usedGrades[0]].full : "10連プレミアム開封",
                    hasRainbowCutBubbles: maxRank >= 4 && Math.random() < 0.2,
                    cards: drawn,
                    revealCards,
                    revealIdx: 0,
                    maxRank,
                };

                triggerWhiteFlash();
                setGachaMode(true, 1);
                startRingStage();
            } finally {
                isConsuming = false;
            }
        }

        // ================= STAGE 2: 3D SPINNING PACK RING =================
        const ringViewEl = q<HTMLElement>("#pkRingView");
        const ringStageEl = q<HTMLElement>("#pkRingStage");
        const RING_COUNT = 10;
        let ringAngle = 0;
        let ringVel = 0;
        let ringDragging = false;
        let ringPointerId: number | null = null;
        let ringCaptured = false;
        let ringLastX = 0;
        let ringDragMoved = 0;
        let ringLastFrontIdx = 0;
        let ringItems: HTMLElement[] = [];

        function getFrontRingIndex(): number {
            const step = (Math.PI * 2) / RING_COUNT;
            const norm = ((-ringAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
            return Math.round(norm / step) % RING_COUNT;
        }

        function ringLoop(): void {
            if (!root!.isConnected || !ringViewEl.classList.contains("is-active")) return;
            if (!ringDragging) {
                ringAngle += ringVel;
                ringVel *= 0.93;
                if (Math.abs(ringVel) < 0.0008) {
                    const step = (Math.PI * 2) / RING_COUNT;
                    const snapped = Math.round(ringAngle / step) * step;
                    ringAngle += (snapped - ringAngle) * 0.14;
                }
            }

            const frontIdx = getFrontRingIndex();
            if (frontIdx !== ringLastFrontIdx) {
                ringLastFrontIdx = frontIdx;
                audio.playTick();
            }

            const stageW = ringStageEl.clientWidth || 960;
            const radiusX = Math.min(stageW * 0.36, 390);
            const radiusZ = 240;

            for (let i = 0; i < RING_COUNT; i++) {
                const theta = ringAngle + (i / RING_COUNT) * Math.PI * 2;
                const sinT = Math.sin(theta);
                const cosT = Math.cos(theta);
                const x = sinT * radiusX;
                const z = (cosT - 1) * radiusZ;
                const scale = 0.62 + (cosT + 1) * 0.24;
                const y = (1 - cosT) * 18 - (i === frontIdx ? 10 : 0);
                const rotY = -sinT * 28;
                const opacity = 0.35 + (cosT + 1) * 0.325;

                const el = ringItems[i];
                el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) scale(${scale.toFixed(3)}) rotateY(${rotY.toFixed(1)}deg)`;
                el.style.zIndex = String(Math.round((cosT + 1) * 50));
                el.style.opacity = opacity.toFixed(2);
                el.classList.toggle("is-front-highlight", i === frontIdx);
            }

            ringRafId = requestAnimationFrame(ringLoop);
        }

        function startRingStage(): void {
            const s = openingSession;
            if (!s) return;
            ringAngle = 0;
            ringVel = 0.045;
            ringDragging = false;
            ringPointerId = null;
            ringCaptured = false;
            const ringBentIdx = Math.floor(Math.random() * RING_COUNT);

            q("#pkRingHintPill").textContent = s.mode === "ten"
                ? `${s.pack.packName}（10連）｜ 左右に回してパックを選ぼう`
                : `${s.pack.packName} ｜ 左右にスワイプして好きなパックをタップ！`;

            ringStageEl.innerHTML = "";
            ringItems = [];
            for (let i = 0; i < RING_COUNT; i++) {
                const el = document.createElement("div");
                el.className = `pk-ring-item ${i === ringBentIdx ? "is-bent" : ""}`;
                el.dataset.ridx = String(i);
                el.innerHTML = renderFoilPackHtml(
                    s.pack,
                    s.mode === "ten" ? `${TEN_PULL_PACK_COUNT} PACKS` : `${CARDS_PER_PACK} CARDS`,
                );
                el.addEventListener("click", () => {
                    if (ringDragMoved > 10) return;
                    const frontIdx = getFrontRingIndex();
                    if (i === frontIdx) {
                        selectPackFromRing();
                    } else {
                        const targetAngle = -(i / RING_COUNT) * Math.PI * 2;
                        let diff = targetAngle - ringAngle;
                        while (diff > Math.PI) diff -= Math.PI * 2;
                        while (diff < -Math.PI) diff += Math.PI * 2;
                        ringVel = diff * 0.18;
                    }
                });
                ringStageEl.appendChild(el);
                ringItems.push(el);
            }

            switchView("pkRingView");
            cancelAnimationFrame(ringRafId);
            ringLoop();
        }

        function selectPackFromRing(): void {
            cancelAnimationFrame(ringRafId);
            audio.playClick();
            vfx.emitBurstExplosion("C");
            startTearStage();
        }

        ringViewEl.addEventListener("pointerdown", (e) => {
            if ((e.target as HTMLElement | null)?.closest("button")) return;
            ringDragging = true;
            ringPointerId = e.pointerId;
            ringCaptured = false;
            ringLastX = e.clientX;
            ringDragMoved = 0;
            ringVel = 0;
        });

        ringViewEl.addEventListener("pointermove", (e) => {
            if (!ringDragging || (ringPointerId !== null && e.pointerId !== ringPointerId)) return;
            const dx = e.clientX - ringLastX;
            ringLastX = e.clientX;
            ringDragMoved += Math.abs(dx);
            if (ringDragMoved > 6 && !ringCaptured) {
                try {
                    ringViewEl.setPointerCapture(e.pointerId);
                    ringCaptured = true;
                } catch {
                    // Ignore if pointer capture is unavailable
                }
            }
            ringAngle += dx * 0.0052;
            ringVel = dx * 0.0042;
        });

        const endRingDrag = (e: PointerEvent): void => {
            if (ringPointerId !== null && e.pointerId !== ringPointerId) return;
            ringDragging = false;
            ringPointerId = null;
            ringCaptured = false;
        };
        ringViewEl.addEventListener("pointerup", endRingDrag);
        ringViewEl.addEventListener("pointercancel", endRingDrag);
        ringViewEl.addEventListener("lostpointercapture", endRingDrag);
        ringViewEl.addEventListener("pointerleave", (e) => {
            if (!ringCaptured) endRingDrag(e);
        });
        q("#pkRingChooseBtn").addEventListener("click", selectPackFromRing);
        q("#pkRingSkipBtn").addEventListener("click", () => {
            cancelAnimationFrame(ringRafId);
            audio.playClick();
            showResultSummary();
        });

        // ================= STAGE 3: FOIL PACK TEAR (WEBGL 3D + CSS FALLBACK) =================
        const tearViewEl = q<HTMLElement>("#pkTearView");
        const tearStageEl = q<HTMLElement>("#pkTearStage");
        const tear3dCanvasEl = q<HTMLCanvasElement>("#pkTear3dCanvas");
        const tearCameraEl = q<HTMLElement>("#pkTearCamera");
        const tearPackWrapEl = q<HTMLElement>("#pkTearPackWrap");
        const tearLightCurtainEl = q<HTMLElement>("#pkTearLightCurtain");
        const tearInnerStackEl = q<HTMLElement>("#pkTearInnerStack");
        const tearTopCapEl = q<HTMLElement>("#pkTearTopCap");
        const tearBottomBodyEl = q<HTMLElement>("#pkTearBottomBody");
        const tearPackContentEl = q<HTMLElement>("#pkTearPackContent");
        const tearSlitLayerEl = q<HTMLElement>("#pkTearSlitLayer");
        const tearSlitCutEl = q<HTMLElement>("#pkTearSlitCut");
        const tearBladeTipEl = q<HTMLElement>("#pkTearBladeTip");
        const tearSnapSlashEl = q<HTMLElement>("#pkTearSnapSlash");
        const tearSeamEl = q<HTMLElement>("#pkTearSeam");
        const tearGuideProgressEl = q<HTMLElement>("#pkTearGuideProgress");
        const tearFingerDotEl = q<HTMLElement>("#pkTearFingerDot");
        const tearHintPillEl = q<HTMLElement>("#pkTearHintPill");
        const promoOverlayEl = q<HTMLElement>("#pkPromoOverlay");
        const promoSymbolEl = q<HTMLElement>("#pkPromoSymbol");
        const promoChancesEl = q<HTMLElement>("#pkPromoChances");

        let pack3d: Pack3dController | null = null;
        try {
            pack3d = createPack3dRenderer(tear3dCanvasEl);
        } catch {
            pack3d = null;
        }
        if (pack3d) {
            tearViewEl.classList.add("is-webgl-active");
        }

        const CAM_FRONT_ZOOM: Pack3dCameraState = { zoom: 1.34, panY: -0.24, yaw: 0, pitch: 0 };
        const CAM_FULL_OVERVIEW: Pack3dCameraState = { zoom: 0.96, panY: 0, yaw: 0, pitch: 0 };
        const CAM_TEN_CASCADE: Pack3dCameraState = { zoom: 0.80, panY: -0.02, yaw: -0.62, pitch: 0.14 };

        let tearProgress = 0;
        let tearLastAudioProgress = 0;
        let tearDir: "ltr" | "rtl" = "ltr";
        let isDraggingTear = false;
        let tearCompleted = false;
        let tearLastFrameTime = 0;
        let tearElapsed = 0;
        let flipAngle = 0;
        let flipTarget = 0;
        let flipVel = 0;
        let flipTiltX = 0;
        let tearTiltZ = 0;
        let isFlipDragging = false;
        let flipPointerId: number | null = null;
        let flipLastX = 0;
        let flipLastY = 0;
        let flipLastTime = 0;
        let flipStartTarget = 0;
        let lastHintSide: "front" | "back" | "custom" = "front";
        let camCurrent: Pack3dCameraState = { ...CAM_FRONT_ZOOM };
        let camTarget: Pack3dCameraState = { ...CAM_FRONT_ZOOM };

        function stopTearLoop(): void {
            if (tearRafId) {
                cancelAnimationFrame(tearRafId);
                tearRafId = 0;
            }
        }

        function getTearPackClientRect(packIndex = 0): DOMRect {
            if (pack3d) {
                const r = pack3d.getPackScreenRect(packIndex);
                if (r) return new DOMRect(r.left, r.top, r.width, r.height);
            }
            const base = tearPackWrapEl.getBoundingClientRect();
            if (packIndex > 0) {
                return new DOMRect(
                    base.left + packIndex * 10,
                    base.top - packIndex * 4,
                    base.width,
                    base.height,
                );
            }
            return base;
        }

        function syncWebglOverlayRect(): void {
            if (!pack3d) return;
            const stageRect = tearStageEl.getBoundingClientRect();
            const r = pack3d.getPackScreenRect(0);
            if (!r || stageRect.width <= 0 || stageRect.height <= 0) return;
            tearPackWrapEl.style.left = `${(r.left - stageRect.left).toFixed(1)}px`;
            tearPackWrapEl.style.top = `${(r.top - stageRect.top).toFixed(1)}px`;
            tearPackWrapEl.style.width = `${r.width.toFixed(1)}px`;
            tearPackWrapEl.style.height = `${r.height.toFixed(1)}px`;
        }

        function updateFrontHintText(): void {
            const s = openingSession;
            if (!s) return;
            tearHintPillEl.textContent = s.mode === "ten"
                ? `${s.pack.packName}（10連）｜ 上部をなぞって開封 ｜ 下部スワイプで裏返し`
                : `${s.pack.packName} ｜ 上部をなぞって開封 ｜ 下部スワイプで裏返し`;
            lastHintSide = "front";
        }

        function tearLoop(now: number): void {
            if (!root!.isConnected || !tearViewEl.classList.contains("is-active")) {
                tearRafId = 0;
                return;
            }
            const dt = Math.min(Math.max((now - tearLastFrameTime) / 1000, 0.001), 0.05);
            tearLastFrameTime = now;
            tearElapsed += dt;

            // Spring-physics rotation & inertial snap
            if (!isFlipDragging) {
                const accel = (flipTarget - flipAngle) * 145 - flipVel * 19;
                flipVel += accel * dt;
                flipAngle += flipVel * dt;
                if (Math.abs(flipTarget - flipAngle) < 0.0006 && Math.abs(flipVel) < 0.0012) {
                    flipAngle = flipTarget;
                    flipVel = 0;
                }
                flipTiltX *= Math.exp(-dt * 11);
            }
            if (!isDraggingTear) {
                tearTiltZ *= Math.exp(-dt * 12);
            }

            const frontness = Math.cos(flipAngle);
            if (!tearCompleted) {
                const wantsFullView = isFlipDragging || frontness < 0.92 || Math.abs(flipVel) > 0.35;
                camTarget = wantsFullView ? CAM_FULL_OVERVIEW : CAM_FRONT_ZOOM;

                const seamReady = frontness > 0.84 && !isFlipDragging;
                tearSeamEl.classList.toggle("is-seam-disabled", !seamReady);

                if (!isDraggingTear) {
                    if (frontness < -0.45 && lastHintSide !== "back") {
                        tearHintPillEl.textContent = "裏面表示中 ｜ 左右スワイプで表面に戻そう";
                        lastHintSide = "back";
                    } else if (frontness > 0.75 && lastHintSide === "back") {
                        updateFrontHintText();
                    }
                }
            }

            // Smooth camera interpolation
            const camAlpha = 1 - Math.exp(-dt * 9.5);
            camCurrent.zoom += (camTarget.zoom - camCurrent.zoom) * camAlpha;
            camCurrent.panY += (camTarget.panY - camCurrent.panY) * camAlpha;
            camCurrent.yaw += (camTarget.yaw - camCurrent.yaw) * camAlpha;
            camCurrent.pitch += (camTarget.pitch - camCurrent.pitch) * camAlpha;

            const idleAllowed = !isFlipDragging && !isDraggingTear && !tearCompleted && Math.abs(flipVel) < 0.08;
            const idleRotY = idleAllowed ? Math.sin(tearElapsed * 2.05) * 0.045 : 0;
            const idleRotX = idleAllowed ? Math.cos(tearElapsed * 1.65) * 0.022 : 0;
            const renderRotY = flipAngle + idleRotY;
            const renderRotX = flipTiltX + idleRotX;

            if (pack3d) {
                pack3d.setCamera(camCurrent);
                pack3d.setRotation(renderRotY, renderRotX, tearTiltZ);
                pack3d.render(dt);
                syncWebglOverlayRect();
            } else {
                const panPct = (-camCurrent.panY * 75).toFixed(2);
                tearCameraEl.style.transform = `translateY(${panPct}%) scale(${camCurrent.zoom.toFixed(3)})`;
                const degY = ((renderRotY * 180) / Math.PI).toFixed(2);
                const degX = ((renderRotX * 180) / Math.PI).toFixed(2);
                const degZ = ((tearTiltZ * 180) / Math.PI).toFixed(2);
                tearPackWrapEl.style.transform = `rotateY(${degY}deg) rotateX(${degX}deg) rotateZ(${degZ}deg)`;
            }

            tearRafId = requestAnimationFrame(tearLoop);
        }

        function resetSlitVisual(smooth = false): void {
            tearProgress = 0;
            tearLastAudioProgress = 0;
            tearTiltZ = 0;
            pack3d?.setSlitProgress(0, tearDir);
            tearSlitCutEl.classList.toggle("is-resetting", smooth);
            tearSlitCutEl.style.width = "0%";
            tearSlitCutEl.style.opacity = "0";
            tearSlitCutEl.style.setProperty("--slit-open", "3px");
            tearSlitCutEl.style.setProperty("--slit-leak", "0");
            tearBladeTipEl.classList.remove("is-active");
            tearGuideProgressEl.style.width = "0%";
            tearSeamEl.classList.remove("is-slicing");
            tearFingerDotEl.classList.remove("is-hidden");
            tearFingerDotEl.classList.add("is-idle");
            tearFingerDotEl.style.left = "4%";
            tearPackWrapEl.classList.remove("is-tearing");
        }

        function hidePromotionOverlay(): void {
            promoOverlayEl.className = "pk-promo-overlay";
            promoSymbolEl.className = "pk-promo-symbol";
        }

        function applyTearRarityVisual(tier: number): void {
            setGachaMode(true, tier);
            tearInnerStackEl.className = "pk-tear-inner-stack";
            tearLightCurtainEl.className = "pk-tear-light-curtain";
            tearSlitLayerEl.className = "pk-tear-slit-layer";
            if (tier >= 4) {
                tearInnerStackEl.classList.add("tier-exr");
                tearLightCurtainEl.classList.add("tier-exr");
                tearSlitLayerEl.classList.add("tier-exr");
            } else if (tier >= 3) {
                tearInnerStackEl.classList.add("tier-sr");
                tearLightCurtainEl.classList.add("tier-sr");
                tearSlitLayerEl.classList.add("tier-sr");
            }
        }

        function startTearStage(): void {
            clearAllTimers();
            stopTearLoop();
            const s = openingSession;
            if (!s) return;
            tearProgress = 0;
            tearLastAudioProgress = 0;
            tearDir = "ltr";
            isDraggingTear = false;
            tearCompleted = false;
            isFlipDragging = false;
            flipPointerId = null;
            flipAngle = 0;
            flipTarget = 0;
            flipVel = 0;
            flipTiltX = 0;
            tearTiltZ = 0;
            tearElapsed = 0;
            camCurrent = { ...CAM_FRONT_ZOOM };
            camTarget = { ...CAM_FRONT_ZOOM };

            // Keep neutral water tone until promotion steps reveal the rarity
            hidePromotionOverlay();
            applyTearRarityVisual(1);

            tearStageEl.classList.remove("is-flip-dragging");
            tearCameraEl.classList.remove("is-zoom-out", "is-pullback");
            tearPackWrapEl.classList.remove("is-tearing", "is-cap-off", "is-opened", "is-ten-mode", "is-flipped-back");
            if (!pack3d) {
                tearPackWrapEl.style.transform = "";
                tearCameraEl.style.transform = "";
            }
            if (s.mode === "ten") tearPackWrapEl.classList.add("is-ten-mode");

            tearTopCapEl.classList.remove("is-detaching-ltr", "is-detaching-rtl");
            tearTopCapEl.style.transform = "";
            tearTopCapEl.style.background = s.pack.bg;
            tearBottomBodyEl.style.background = s.pack.bg;
            tearSnapSlashEl.classList.remove("is-firing");
            tearSeamEl.style.display = "flex";
            tearSeamEl.classList.remove("is-seam-disabled");
            resetSlitVisual(false);

            pack3d?.setPack(s.pack, s.mode);
            pack3d?.setCamera(camCurrent);
            pack3d?.setRotation(0, 0, 0);

            updateFrontHintText();

            tearPackContentEl.innerHTML = `
                ${buildPackCoverSvg(s.pack)}
                <div class="pk-pack-header-strip">${escapeHtml(HABITAT_LABELS[s.pack.habitat])}</div>
                <div class="pk-pack-title-plate">
                    <div class="pk-pack-title-main">${escapeHtml(s.pack.packName)}</div>
                    <div class="pk-pack-title-sub">${s.mode === "ten" ? `${TEN_PULL_PACK_COUNT} PACKS / ${TEN_PULL_CARD_COUNT} CARDS` : `${CARDS_PER_PACK} CARDS`}</div>
                </div>
            `;

            switchView("pkTearView");
            tearLastFrameTime = performance.now();
            if (pack3d) {
                pack3d.render(0);
                syncWebglOverlayRect();
            }
            tearRafId = requestAnimationFrame(tearLoop);
        }

        function runPromotionSequence(maxRank: number, onFinish: () => void): void {
            const steps = buildPromotionSteps(maxRank);

            const renderStep = (idx: number): void => {
                if (!root!.isConnected || !openingSession) return;
                const step = steps[idx];
                promoOverlayEl.className = `pk-promo-overlay is-visible tier-${step.tier}`;
                promoSymbolEl.innerHTML = renderPromotionSymbolHtml(step.symbol, step.tier);
                promoChancesEl.innerHTML = renderPromotionPipsHtml(steps, idx);

                promoSymbolEl.className = "pk-promo-symbol";
                void promoSymbolEl.offsetWidth;

                if (idx === 0) {
                    promoSymbolEl.classList.add("is-pulse-hold");
                } else if (step.tier === 4) {
                    promoSymbolEl.classList.add("is-pulse-question");
                    applyTearRarityVisual(4);
                    audio.playPromoQuestion(Boolean(step.isFourthAwaken));
                    vfx.emitBurstExplosion("?R");
                    vfx.emitBubbleBurst(getTearPackClientRect(0), 4, 48, true);
                    triggerWhiteFlash();
                } else if (step.upgraded) {
                    promoSymbolEl.classList.add("is-pulse-up");
                    applyTearRarityVisual(step.tier);
                    audio.playPromoUpgrade(step.tier as 1 | 2 | 3);
                    if (step.tier >= 3) {
                        vfx.emitBurstExplosion("SR");
                    } else if (step.tier === 2) {
                        vfx.emitBurstExplosion("R");
                    }
                } else {
                    promoSymbolEl.classList.add("is-pulse-hold");
                    audio.playPromoHold(step.chanceIndex);
                }

                const nextIdx = idx + 1;
                if (nextIdx < steps.length) {
                    const nextStep = steps[nextIdx];
                    if (nextStep.isFeintAwaken || nextStep.isFourthAwaken) {
                        const darkDelay = Math.max(220, nextStep.delayBeforeMs - 340);
                        scheduleTimer(() => {
                            if (!root!.isConnected || !openingSession) return;
                            promoOverlayEl.classList.add("is-feint-dark");
                        }, darkDelay);
                    }
                    scheduleTimer(() => renderStep(nextIdx), nextStep.delayBeforeMs);
                } else {
                    scheduleTimer(() => {
                        if (!root!.isConnected || !openingSession) return;
                        hidePromotionOverlay();
                        onFinish();
                    }, step.tier === 4 ? 1250 : 960);
                }
            };

            renderStep(0);
        }

        function completeTear(): void {
            if (tearCompleted) return;
            tearCompleted = true;
            isDraggingTear = false;
            isFlipDragging = false;
            flipPointerId = null;
            tearStageEl.classList.remove("is-flip-dragging");
            clearAllTimers();

            // Snap rotation cleanly to nearest front face
            flipTarget = Math.round(flipAngle / (Math.PI * 2)) * (Math.PI * 2);

            const s = openingSession;
            const maxRank = s ? s.maxRank : 1;
            const postCutBubbleTier = s?.hasRainbowCutBubbles ? 4 : 1;
            const packRect = getTearPackClientRect(0);

            // Phase 1 (0ms): Slit completes 100% end-to-end + horizontal light slash + bubble burst
            tearSlitCutEl.classList.remove("is-resetting");
            tearSlitCutEl.style.width = "100%";
            tearSlitCutEl.style.opacity = "1";
            tearSlitCutEl.style.setProperty("--slit-open", "7px");
            tearSlitCutEl.style.setProperty("--slit-leak", "1");
            tearBladeTipEl.classList.remove("is-active");
            tearSeamEl.style.display = "none";
            tearPackWrapEl.classList.remove("is-flipped-back");

            tearSnapSlashEl.classList.remove("is-firing");
            void tearSnapSlashEl.offsetWidth;
            tearSnapSlashEl.classList.add("is-firing");

            const finishWithPromotion = (): void => {
                if (!root!.isConnected || !openingSession) return;
                camTarget = { ...CAM_FULL_OVERVIEW };
                runPromotionSequence(maxRank, () => {
                    // Drop pack body & elevate emerging card stack
                    applyTearRarityVisual(maxRank);
                    pack3d?.dropPackBody();
                    tearPackWrapEl.classList.add("is-opened");
                    audio.playTearChime(maxRank);
                    if (maxRank >= 4) {
                        vfx.emitBubbleBurst(getTearPackClientRect(0), 4, 42, true);
                    }
                    vfx.emitBurstExplosion(maxRank >= 4 ? "?R" : maxRank >= 3 ? "SR" : maxRank === 2 ? "R" : "C");
                    triggerWhiteFlash();

                    // Transition to edge-peek card stack reveal
                    scheduleTimer(() => {
                        if (!root!.isConnected || !openingSession) return;
                        stopTearLoop();
                        startRevealStage();
                    }, 860);
                });
            };

            if (s?.mode === "ten") {
                // 10-Pack Cascade Cut: Pack #0 cuts now, camera swings to oblique angle, then #1..#9 cut in rapid succession
                pack3d?.setSlitProgress(0, tearDir);
                pack3d?.detachPackCap(0, tearDir, postCutBubbleTier);
                if (!pack3d) {
                    tearPackWrapEl.classList.add("is-cap-off");
                    tearTopCapEl.classList.add(tearDir === "rtl" ? "is-detaching-rtl" : "is-detaching-ltr");
                }
                camTarget = { ...CAM_TEN_CASCADE };
                tearHintPillEl.textContent = `${s.pack.packName}（10連）｜ 連続カット中！`;

                audio.playCascadeSnap(0, TEN_PULL_PACK_COUNT);
                audio.playBubbleBurst();
                vfx.emitSlitLineBurst(packRect, postCutBubbleTier);
                vfx.emitBubbleBurst(packRect, postCutBubbleTier, 34, false);

                scheduleTimer(() => {
                    tearSlitCutEl.style.opacity = "0";
                }, 160);

                const cascadeStartMs = 240;
                const cascadeStepMs = 95;
                for (let idx = 1; idx < TEN_PULL_PACK_COUNT; idx++) {
                    scheduleTimer(() => {
                        if (!root!.isConnected || !openingSession) return;
                        const isLast = idx === TEN_PULL_PACK_COUNT - 1;
                        const slotRect = getTearPackClientRect(idx);
                        pack3d?.detachPackCap(idx, tearDir, postCutBubbleTier);
                        audio.playCascadeSnap(idx, TEN_PULL_PACK_COUNT);
                        vfx.emitSlitLineBurst(slotRect, postCutBubbleTier);
                        vfx.emitCutSparks(
                            slotRect.left + slotRect.width * 0.5,
                            slotRect.top + slotRect.height * 0.18,
                            isLast ? 14 : 7,
                            postCutBubbleTier,
                            tearDir,
                        );
                        vfx.emitBubbleBurst(
                            slotRect,
                            postCutBubbleTier,
                            isLast ? 48 : 14,
                            isLast,
                        );
                        if (isLast) {
                            audio.playBubbleBurst();
                        }
                    }, cascadeStartMs + (idx - 1) * cascadeStepMs);
                }

                const promoStartMs = cascadeStartMs + (TEN_PULL_PACK_COUNT - 1) * cascadeStepMs + 420;
                scheduleTimer(() => {
                    tearPackWrapEl.classList.add("is-cap-off");
                    finishWithPromotion();
                }, promoStartMs);
                return;
            }

            // Single Pack Cut Flow
            audio.playTearSnap();
            audio.playBubbleBurst();
            vfx.emitSlitLineBurst(packRect, 1);
            vfx.emitBubbleBurst(packRect, postCutBubbleTier, 46, false);

            // Phase 2 (200ms): Pull camera back & detach top cap + bubble torrent
            scheduleTimer(() => {
                if (!root!.isConnected || !openingSession) return;
                tearSlitCutEl.style.opacity = "0";
                camTarget = { ...CAM_FULL_OVERVIEW };
                tearCameraEl.classList.add("is-pullback");
                tearPackWrapEl.classList.add("is-cap-off");
                tearTopCapEl.classList.add(tearDir === "rtl" ? "is-detaching-rtl" : "is-detaching-ltr");
                pack3d?.setSlitProgress(0, tearDir);
                pack3d?.detachPackCap(0, tearDir, postCutBubbleTier);
                vfx.emitBubbleBurst(getTearPackClientRect(0), postCutBubbleTier, 58, true);
            }, 200);

            // Phase 3 (680ms): Rarity promotion sequence (... -> ..! -> .!! -> !!! / ?)
            scheduleTimer(finishWithPromotion, 680);
        }

        function updateTearPointer(clientX: number): void {
            const packRect = getTearPackClientRect(0);
            if (packRect.width <= 0) return;
            const rawX = (clientX - packRect.left) / packRect.width;
            const norm = tearDir === "rtl" ? 1 - rawX : rawX;
            const p = Math.max(0, Math.min(1, norm));
            const prev = tearProgress;
            tearProgress = Math.max(tearProgress, p);

            const pct = `${(tearProgress * 100).toFixed(1)}%`;
            const tipPct = `${((tearDir === "rtl" ? 1 - tearProgress : tearProgress) * 100).toFixed(1)}%`;

            tearSlitCutEl.style.width = pct;
            tearSlitCutEl.style.opacity = tearProgress > 0.01 ? "1" : "0";
            tearSlitCutEl.style.setProperty("--slit-open", `${(2.5 + tearProgress * 3.8).toFixed(1)}px`);
            tearSlitCutEl.style.setProperty("--slit-leak", (0.28 + tearProgress * 0.72).toFixed(2));
            tearGuideProgressEl.style.width = pct;

            tearBladeTipEl.style.left = tipPct;
            tearBladeTipEl.classList.toggle("is-active", tearProgress > 0.01);

            tearTiltZ = (tearDir === "rtl" ? -1 : 1) * (tearProgress * 0.025);
            pack3d?.setSlitProgress(tearProgress, tearDir);

            const delta = tearProgress - prev;
            if (delta > 0.004) {
                const cutClientX = packRect.left + packRect.width * (tearDir === "rtl" ? 1 - tearProgress : tearProgress);
                const cutClientY = packRect.top + packRect.height * 0.18;
                vfx.emitCutSparks(cutClientX, cutClientY, Math.min(8, Math.max(2, Math.round(delta * 85))), 1, tearDir);
                if (tearProgress - tearLastAudioProgress >= 0.045) {
                    tearLastAudioProgress = tearProgress;
                    audio.playRipStep(tearProgress);
                }
            }

            if (tearProgress >= 0.94) completeTear();
        }

        tearSeamEl.addEventListener("pointerdown", (e) => {
            if (tearCompleted || Math.cos(flipAngle) <= 0.84) return;
            e.stopPropagation();
            audio.ensure();
            const packRect = getTearPackClientRect(0);
            const rawX = (e.clientX - packRect.left) / packRect.width;
            tearDir = rawX > 0.62 ? "rtl" : "ltr";
            tearSlitLayerEl.classList.toggle("is-rtl", tearDir === "rtl");
            tearGuideProgressEl.style.left = tearDir === "rtl" ? "auto" : "0";
            tearGuideProgressEl.style.right = tearDir === "rtl" ? "0" : "auto";

            isDraggingTear = true;
            tearProgress = 0;
            tearLastAudioProgress = 0;
            tearSlitCutEl.classList.remove("is-resetting");
            tearPackWrapEl.classList.add("is-tearing");
            tearSeamEl.classList.add("is-slicing");
            tearFingerDotEl.classList.remove("is-idle");
            tearFingerDotEl.classList.add("is-hidden");
            tearSeamEl.setPointerCapture(e.pointerId);
            updateTearPointer(e.clientX);
        });

        tearSeamEl.addEventListener("pointermove", (e) => {
            if (!isDraggingTear || tearCompleted) return;
            updateTearPointer(e.clientX);
        });

        tearSeamEl.addEventListener("pointerup", () => {
            if (!isDraggingTear || tearCompleted) return;
            isDraggingTear = false;
            if (tearProgress >= 0.88) {
                completeTear();
            } else {
                resetSlitVisual(true);
                tearHintPillEl.textContent = "端まで一気にスライドして切りきろう！";
                lastHintSide = "custom";
            }
        });

        tearSeamEl.addEventListener("pointercancel", () => {
            if (!isDraggingTear || tearCompleted) return;
            isDraggingTear = false;
            resetSlitVisual(true);
        });

        // Swipe on lower pack area or surrounding stage to 3D-rotate / flip the pack
        tearStageEl.addEventListener("pointerdown", (e) => {
            if (tearCompleted || isDraggingTear) return;
            const targetEl = e.target as HTMLElement | null;
            if (targetEl?.closest("button")) return;
            if (targetEl?.closest("#pkTearSeam") && Math.cos(flipAngle) > 0.84) return;
            audio.ensure();
            isFlipDragging = true;
            flipPointerId = e.pointerId;
            flipLastX = e.clientX;
            flipLastY = e.clientY;
            flipLastTime = performance.now();
            flipStartTarget = flipTarget;
            flipVel = 0;
            tearStageEl.classList.add("is-flip-dragging");
            tearStageEl.setPointerCapture(e.pointerId);
        });

        tearStageEl.addEventListener("pointermove", (e) => {
            if (!isFlipDragging || e.pointerId !== flipPointerId || tearCompleted) return;
            const now = performance.now();
            const dt = Math.max(0.004, (now - flipLastTime) / 1000);
            const dx = e.clientX - flipLastX;
            const dy = e.clientY - flipLastY;
            flipLastX = e.clientX;
            flipLastY = e.clientY;
            flipLastTime = now;

            const dAngle = dx * 0.0105;
            flipAngle += dAngle;
            const instVel = Math.max(-18, Math.min(18, dAngle / dt));
            flipVel = flipVel * 0.55 + instVel * 0.45;
            flipTiltX = Math.max(-0.26, Math.min(0.26, flipTiltX - dy * 0.0028));
        });

        const finishFlipDrag = (e: PointerEvent): void => {
            if (!isFlipDragging || (flipPointerId !== null && e.pointerId !== flipPointerId)) return;
            isFlipDragging = false;
            flipPointerId = null;
            tearStageEl.classList.remove("is-flip-dragging");
            const projected = flipAngle + flipVel * 0.16;
            flipTarget = Math.round(projected / Math.PI) * Math.PI;
            if (flipTarget !== flipStartTarget) {
                audio.playWhoosh();
            }
        };
        tearStageEl.addEventListener("pointerup", finishFlipDrag);
        tearStageEl.addEventListener("pointercancel", finishFlipDrag);

        q("#pkTearSkipResultBtn").addEventListener("click", () => {
            clearAllTimers();
            stopTearLoop();
            hidePromotionOverlay();
            audio.playClick();
            showResultSummary();
        });

        // ================= STAGE 4: EDGE-PEEK + CARD STACK SWIPE =================
        const stackDeckEl = q<HTMLElement>("#pkStackDeck");
        const underEls = [
            q<HTMLElement>("#pkUnderU1"),
            q<HTMLElement>("#pkUnderU2"),
            q<HTMLElement>("#pkUnderU3"),
            q<HTMLElement>("#pkUnderU4"),
        ];
        const activeCardHolderEl = q<HTMLElement>("#pkActiveCardHolder");
        const revealCounterPillEl = q<HTMLElement>("#pkRevealCounterPill");

        let dragStart: { x: number; y: number } | null = null;
        let dragDx = 0;
        let dragDy = 0;
        let isAnimatingNext = false;

        function startRevealStage(): void {
            const s = openingSession;
            if (!s) return;
            s.revealIdx = 0;
            isAnimatingNext = false;
            renderCurrentStackCard();
            stackDeckEl.classList.add("is-edge-peek");
            switchView("pkRevealView");
            scheduleTimer(() => {
                if (root!.isConnected) stackDeckEl.classList.remove("is-edge-peek");
            }, 820);
        }

        function renderCurrentStackCard(): void {
            const s = openingSession;
            if (!s) return;
            const total = s.revealCards.length;
            const card = s.revealCards[s.revealIdx];
            const rem = total - 1 - s.revealIdx;

            for (let k = 0; k < underEls.length; k++) {
                const uEl = underEls[k];
                const futureCard = s.revealCards[s.revealIdx + 1 + k];
                uEl.className = `pk-under-card u${k + 1}`;
                if (futureCard) {
                    uEl.style.opacity = String(Math.max(0.55, 1 - k * 0.14));
                    if (futureCard.rarity === "?R" || futureCard.rarity === "!R") uEl.classList.add("edge-exr");
                    else if (futureCard.rarity === "SR") uEl.classList.add("edge-sr");
                    else if (futureCard.rarity === "R") uEl.classList.add("edge-r");
                } else {
                    uEl.style.opacity = "0";
                }
            }

            audio.playReveal(card.rarity);
            if (card.rarity === "?R" || card.rarity === "!R" || card.rarity === "SR" || card.rarity === "R") {
                vfx.emitBurstExplosion(card.rarity);
            }

            activeCardHolderEl.className = "pk-active-card-holder is-entering";
            activeCardHolderEl.style.transform = "";
            activeCardHolderEl.innerHTML = renderDrawnCardHtml(card, true);
            const cardEl = activeCardHolderEl.querySelector<HTMLElement>(".pk-tcg-card");
            if (cardEl) attachCardTilt(cardEl);

            const prefix = s.mode === "ten"
                ? `注目 ${s.revealIdx + 1} / ${total}（全${s.cards.length}枚）`
                : `${s.revealIdx + 1} / ${total}`;
            const actionText = rem > 0 ? "スワイプ・タップで次へ" : "スワイプ・タップで結果一覧へ";
            revealCounterPillEl.textContent = `${prefix} ｜ [${card.rarity}] ${card.fish.name} ｜ ${actionText}`;
        }

        function flickToNextCard(dir: "left" | "right" | "up"): void {
            if (isAnimatingNext || !openingSession) return;
            const s = openingSession;
            isAnimatingNext = true;
            audio.playWhoosh();

            activeCardHolderEl.classList.remove("is-dragging", "is-entering");
            activeCardHolderEl.classList.add(
                dir === "right" ? "is-flicked-right" : dir === "up" ? "is-flicked-up" : "is-flicked-left",
            );

            scheduleTimer(() => {
                if (!root!.isConnected || !openingSession) return;
                isAnimatingNext = false;
                if (s.revealIdx + 1 < s.revealCards.length) {
                    s.revealIdx++;
                    renderCurrentStackCard();
                } else {
                    showResultSummary();
                }
            }, 240);
        }

        stackDeckEl.addEventListener("pointerdown", (e) => {
            if (isAnimatingNext) return;
            dragStart = { x: e.clientX, y: e.clientY };
            dragDx = 0;
            dragDy = 0;
            activeCardHolderEl.classList.add("is-dragging");
            stackDeckEl.setPointerCapture(e.pointerId);
        });

        stackDeckEl.addEventListener("pointermove", (e) => {
            if (!dragStart || isAnimatingNext) return;
            dragDx = e.clientX - dragStart.x;
            dragDy = e.clientY - dragStart.y;
            activeCardHolderEl.style.transform = `translate(${dragDx}px, ${dragDy * 0.65}px) rotate(${(dragDx * 0.08).toFixed(1)}deg)`;
        });

        stackDeckEl.addEventListener("pointerup", () => {
            if (!dragStart || isAnimatingNext) return;
            const dx = dragDx;
            const dy = dragDy;
            dragStart = null;
            activeCardHolderEl.classList.remove("is-dragging");
            if (Math.hypot(dx, dy) < 14) flickToNextCard("left");
            else if (dx > 55) flickToNextCard("right");
            else if (dx < -55) flickToNextCard("left");
            else if (dy < -55) flickToNextCard("up");
            else activeCardHolderEl.style.transform = "";
        });

        const cancelStackDrag = (): void => {
            if (!dragStart) return;
            dragStart = null;
            dragDx = 0;
            dragDy = 0;
            activeCardHolderEl.classList.remove("is-dragging");
            if (!isAnimatingNext) {
                activeCardHolderEl.style.transform = "";
            }
        };
        stackDeckEl.addEventListener("pointercancel", cancelStackDrag);
        stackDeckEl.addEventListener("lostpointercapture", cancelStackDrag);

        q("#pkRevealSkipBtn").addEventListener("click", () => {
            audio.playClick();
            showResultSummary();
        });

        // ================= STAGE 5: RESULT SHOWCASE =================
        const resultTitleEl = q<HTMLElement>("#pkResultTitle");
        const resultSubBadgeEl = q<HTMLElement>("#pkResultSubBadge");
        const resultGridWrapEl = q<HTMLElement>("#pkResultGridWrap");
        const resultGridEl = q<HTMLElement>("#pkResultGrid");
        const resultAgainBtn = q<HTMLButtonElement>("#pkResultAgainBtn");

        function showResultSummary(): void {
            stopTearLoop();
            const s = openingSession;
            if (!s) return;
            setGachaMode(true, s.maxRank);
            resultFilter = "all";
            root!.querySelectorAll<HTMLButtonElement>(".pk-filter-btn").forEach((b) => {
                b.classList.toggle("is-active", b.dataset.filter === "all");
            });

            resultTitleEl.textContent = `ゲットしたカード（${s.cards.length}枚）`;
            resultSubBadgeEl.textContent = `${s.pack.packName} / ${s.gradeLabel}`;
            renderResultGrid();

            const counts = getPackCounts(s.pack.packId);
            const total = getPackTotal(s.pack.packId);
            if (s.mode === "single") {
                resultAgainBtn.disabled = counts[selectedGrade] < 1;
                resultAgainBtn.textContent = `もう1パック開封 (残${counts[selectedGrade]})`;
            } else {
                resultAgainBtn.disabled = total < 10;
                resultAgainBtn.textContent = `もう10連開封 (残${total})`;
            }
            switchView("pkResultView");
        }

        function renderResultGrid(): void {
            const s = openingSession;
            if (!s) return;
            const filtered = s.cards.filter((c) => {
                if (resultFilter === "rare") return (RARITY_RANK[c.rarity] ?? 1) >= 2;
                if (resultFilter === "high") return (RARITY_RANK[c.rarity] ?? 1) >= 3;
                if (resultFilter === "new") return c.isNew;
                return true;
            });

            const isTenAll = s.mode === "ten" && resultFilter === "all";
            resultGridEl.className = `pk-result-grid ${isTenAll ? "is-ten" : ""}`;
            resultGridWrapEl.classList.toggle("is-scroll-top", filtered.length > 5);

            if (filtered.length === 0) {
                resultGridEl.innerHTML = `<div class="pk-result-empty">該当するカードがありません</div>`;
                return;
            }

            resultGridEl.innerHTML = filtered.map((card, i) => `
                <div class="pk-result-card-slot" style="animation-delay:${Math.min(i * 40, 420)}ms">
                    ${renderDrawnCardHtml(card, true)}
                </div>
            `).join("");

            resultGridEl.querySelectorAll<HTMLElement>(".pk-result-card-slot").forEach((slot, i) => {
                const cardEl = slot.querySelector<HTMLElement>(".pk-tcg-card");
                if (cardEl) attachCardTilt(cardEl);
                slot.addEventListener("click", () => {
                    audio.playClick();
                    openInspector(filtered[i]);
                });
            });
        }

        root.querySelectorAll<HTMLButtonElement>(".pk-filter-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                audio.playClick();
                const filter = btn.dataset.filter;
                if (filter === "all" || filter === "rare" || filter === "high" || filter === "new") {
                    resultFilter = filter;
                }
                root.querySelectorAll<HTMLButtonElement>(".pk-filter-btn").forEach((b) => {
                    b.classList.toggle("is-active", b === btn);
                });
                renderResultGrid();
            });
        });

        q("#pkResultBackSelectBtn").addEventListener("click", () => {
            audio.playClick();
            setGachaMode(false);
            renderAllSelect();
            switchView("pkSelectView");
        });

        resultAgainBtn.addEventListener("click", () => {
            if (!openingSession) return;
            audio.playClick();
            openConfirmModal(openingSession.mode);
        });

        // ================= MODALS =================
        const inspectorModal = q<HTMLElement>("#pkInspectorModal");
        const inspectorCardWrap = q<HTMLElement>("#pkInspectorCardWrap");

        function openInspector(card: DrawnCard): void {
            inspectorCardWrap.innerHTML = renderDrawnCardHtml(card, true);
            const cardEl = inspectorCardWrap.querySelector<HTMLElement>(".pk-tcg-card");
            if (cardEl) attachCardTilt(cardEl);

            const rarityEl = q<HTMLElement>("#pkInspRarity");
            rarityEl.textContent = `RARITY: ${card.rarity}${card.isNew ? " ★ NEW!" : ""}`;
            rarityEl.style.color = RARITY_COLOR[card.rarity] ?? "#fde047";
            q("#pkInspName").textContent = card.fish.name;
            q("#pkInspHabitat").textContent = `生息域：${HABITAT_LABELS[card.fish.habitat]}`;
            q("#pkInspEffect").textContent = `効果\n${formatFishEffects(card.fish) || "なし"}`;
            q("#pkInspOwned").textContent = `現在の所持レベル：Lv.${card.fish.level || card.newLevel}`;
            inspectorModal.classList.add("is-open");
        }

        q("#pkInspectorCloseBtn").addEventListener("click", () => {
            audio.playClick();
            inspectorModal.classList.remove("is-open");
        });
        inspectorModal.addEventListener("click", (e) => {
            if (e.target === inspectorModal) inspectorModal.classList.remove("is-open");
        });

        const ratesModal = q<HTMLElement>("#pkRatesModal");
        q("#pkRatesBtn").addEventListener("click", () => {
            audio.playClick();
            const pack = PACK_DEFS[selectedIdx];
            q("#pkRatesTitle").textContent = `${pack.packName} — 提供割合・収録カード`;

            const fishIds = getFishIdsByPack(pack.packId);
            const cardRows = fishIds.length > 0
                ? fishIds.map((id) => {
                    const fish = getCards(id.packId, id.fishId);
                    if (!fish) return "";
                    const rarity = fish.currentRarity;
                    return `<tr>
                        <td style="color:${RARITY_COLOR[rarity]}; font-weight:900;">${escapeHtml(rarity)}</td>
                        <td style="font-weight:800;">${escapeHtml(fish.name)} (${escapeHtml(id.fishId)})</td>
                        <td>${escapeHtml(HABITAT_LABELS[fish.habitat])}</td>
                        <td class="fish-effect-lines">${escapeHtml(formatFishEffects(fish) || "なし")}</td>
                        <td>${fish.isOwned ? `Lv.${fish.level}` : "未所持"}</td>
                    </tr>`;
                }).join("")
                : `<tr><td colspan="5" class="pk-rates-empty">このパックにはまだカードが登録されていません</td></tr>`;

            q("#pkRatesBody").innerHTML = `
                <table class="pk-rates-table">
                    <thead><tr><th>パック種別</th><th>1〜${CARDS_PER_PACK - 1}枚目</th><th>${CARDS_PER_PACK}枚目（確定枠）</th></tr></thead>
                    <tbody>
                        <tr><td>通常パック</td><td>C: 48〜80% / R: 16〜40% / SR: 3.2〜10% / ?R: 0.8〜2%</td><td>R: 72% / SR: 22% / ?R: 6%</td></tr>
                        <tr><td>R確定パック</td><td>C: 45% / R: 42% / SR: 10% / ?R: 3%</td><td>R: 65% / SR: 27% / ?R: 8%</td></tr>
                        <tr><td>SR確定パック</td><td>C: 30% / R: 45% / SR: 20% / ?R: 5%</td><td>SR: 82% / ?R: 18%</td></tr>
                        <tr><td>?R確定パック</td><td>R: 55% / SR: 35% / ?R: 10%</td><td>?R: 100%</td></tr>
                    </tbody>
                </table>
                <table class="pk-rates-table">
                    <thead><tr><th>レア</th><th>魚名</th><th>生息域</th><th>効果</th><th>所持状態</th></tr></thead>
                    <tbody>${cardRows}</tbody>
                </table>
            `;
            ratesModal.classList.add("is-open");
        });
        q("#pkRatesCloseBtn").addEventListener("click", () => {
            audio.playClick();
            ratesModal.classList.remove("is-open");
        });
        ratesModal.addEventListener("click", (e) => {
            if (e.target === ratesModal) ratesModal.classList.remove("is-open");
        });

        // ================= NAVIGATION & CONTROLS =================
        q("#pkPrevPackBtn").addEventListener("click", () => {
            selectPackSeries(selectedIdx - 1, true);
        });
        q("#pkNextPackBtn").addEventListener("click", () => {
            selectPackSeries(selectedIdx + 1, true);
        });
        openOneBtn.addEventListener("click", () => { audio.ensure(); audio.playClick(); openConfirmModal("single"); });
        openTenBtn.addEventListener("click", () => { audio.ensure(); audio.playClick(); openConfirmModal("ten"); });
        const muteBtn = q("#pkMuteBtn");
        const syncMuteButton = (): void => {
            muteBtn.textContent = isSoundMuted() ? "🔇" : "🔊";
        };
        syncMuteButton();
        muteBtn.addEventListener("click", () => {
            setSoundMuted(!isSoundMuted());
            syncMuteButton();
            audio.ensure();
            if (!isSoundMuted()) audio.playClick();
        });

        const onKeyDown = (e: KeyboardEvent): void => {
            if (!q("#pkSelectView").classList.contains("is-active") || confirmModal.classList.contains("is-open")) return;
            if (e.key === "ArrowLeft") {
                selectPackSeries(selectedIdx - 1);
            } else if (e.key === "ArrowRight") {
                selectPackSeries(selectedIdx + 1);
            }
        };
        window.addEventListener("keydown", onKeyDown);

        cleanupActiveScene = () => {
            clearAllTimers();
            window.removeEventListener("keydown", onKeyDown);
            cancelAnimationFrame(ringRafId);
            stopTearLoop();
            pack3d?.dispose();
            stopBackdrop();
            vfx.dispose();
            audio.dispose();
            cleanupActiveScene = undefined;
        };

        renderAllSelect();
    },

    exit(): void {
        cleanupActiveScene?.();
    },
};
