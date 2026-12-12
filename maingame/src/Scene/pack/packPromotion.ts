export type PromotionSymbol = "..." | "..!" | ".!!" | "!!!" | "?";
export type PromotionTier = 0 | 1 | 2 | 3 | 4;

export interface PromotionStep {
    symbol: PromotionSymbol;
    tier: PromotionTier;
    upgraded: boolean;
    /** 1-based chance index (0 for initial "...") */
    chanceIndex: number;
    /** True when "... -> ... -> ... -> ... -> ?" fake-out awaken fires on 4th chance */
    isFeintAwaken?: boolean;
    /** True when "... -> ..! -> .!! -> !!! -> ?" 4th-chance awaken fires */
    isFourthAwaken?: boolean;
    delayBeforeMs: number;
}

const BANG_SYMBOLS: readonly PromotionSymbol[] = ["...", "..!", ".!!", "!!!"];

function pickRandomChanceIndices(count: number, totalChances = 3): Set<number> {
    const indices = Array.from({ length: totalChances }, (_, i) => i + 1);
    for (let i = indices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = indices[i];
        indices[i] = indices[j];
        indices[j] = tmp;
    }
    return new Set(indices.slice(0, count));
}

/**
 * Builds the promotion step timeline for a pack opening:
 * - Normal rarities (C=1, R=2, SR=3): 3 promotion chances with random upgrade timing.
 * - ?R / !R (maxRank >= 4): randomly chooses either 4th-chance awaken type:
 *   1) Feint type (4 chances): ... -> ... -> ... -> ... -> ?
 *   2) Full-upgrade transcend type (4 chances): ... -> ..! -> .!! -> !!! -> ?
 */
export function buildPromotionSteps(maxRank: number): PromotionStep[] {
    const initial: PromotionStep = {
        symbol: "...",
        tier: 0,
        upgraded: false,
        chanceIndex: 0,
        delayBeforeMs: 0,
    };

    if (maxRank >= 4) {
        const useFourthChanceType = Math.random() < 0.5;
        if (useFourthChanceType) {
            return [
                initial,
                { symbol: "..!", tier: 1, upgraded: true, chanceIndex: 1, delayBeforeMs: 720 },
                { symbol: ".!!", tier: 2, upgraded: true, chanceIndex: 2, delayBeforeMs: 780 },
                { symbol: "!!!", tier: 3, upgraded: true, chanceIndex: 3, delayBeforeMs: 860 },
                {
                    symbol: "?",
                    tier: 4,
                    upgraded: true,
                    chanceIndex: 4,
                    isFourthAwaken: true,
                    delayBeforeMs: 1120,
                },
            ];
        }
        return [
            initial,
            { symbol: "...", tier: 0, upgraded: false, chanceIndex: 1, delayBeforeMs: 700 },
            { symbol: "...", tier: 0, upgraded: false, chanceIndex: 2, delayBeforeMs: 760 },
            { symbol: "...", tier: 0, upgraded: false, chanceIndex: 3, delayBeforeMs: 820 },
            {
                symbol: "?",
                tier: 4,
                upgraded: true,
                chanceIndex: 4,
                isFeintAwaken: true,
                delayBeforeMs: 1120,
            },
        ];
    }

    const targetBangs = Math.max(1, Math.min(3, maxRank));
    const upgradeSet = pickRandomChanceIndices(targetBangs, 3);
    const steps: PromotionStep[] = [initial];
    let currentBangs = 0;

    for (let chance = 1; chance <= 3; chance++) {
        const upgraded = upgradeSet.has(chance);
        if (upgraded) currentBangs++;
        steps.push({
            symbol: BANG_SYMBOLS[currentBangs],
            tier: currentBangs as PromotionTier,
            upgraded,
            chanceIndex: chance,
            delayBeforeMs: chance === 1 ? 720 : chance === 2 ? 780 : 860,
        });
    }

    return steps;
}

export function renderPromotionSymbolHtml(symbol: PromotionSymbol, tier: PromotionTier): string {
    if (symbol === "?") {
        return `<span class="pk-promo-char is-question">?</span>`;
    }
    const bangClass = tier >= 3 ? "is-bang-3" : tier === 2 ? "is-bang-2" : "is-bang-1";
    return Array.from(symbol)
        .map((ch) =>
            ch === "!"
                ? `<span class="pk-promo-char ${bangClass}">!</span>`
                : `<span class="pk-promo-char is-dot">.</span>`,
        )
        .join("");
}

export function renderPromotionPipsHtml(steps: readonly PromotionStep[], currentStepIdx: number): string {
    // Always show 3 normal chance orbs; reveal the 4th orb when the 4th-chance "?" step triggers
    const currentStep = steps[currentStepIdx];
    const showFourth = currentStep !== undefined && currentStep.chanceIndex >= 4;
    const totalOrbs = showFourth ? 4 : 3;

    const orbs: string[] = [];
    for (let chance = 1; chance <= totalOrbs; chance++) {
        const step = steps.find((s) => s.chanceIndex === chance);
        const reached = step !== undefined && steps.indexOf(step) <= currentStepIdx;
        let cls = "pk-promo-pip";
        if (reached && step) {
            if (step.upgraded) cls += ` is-up-${step.tier}`;
            else cls += " is-hold";
        }
        orbs.push(`<span class="${cls}"></span>`);
    }
    return orbs.join("");
}
