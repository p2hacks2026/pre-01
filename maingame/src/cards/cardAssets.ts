import "./cardAssets.css";
import { cards } from "./cards.ts";
import { PACK_DEFS } from "./packCatalog.ts";
import type { Fish } from "../fishData/class/fish.ts";
import { SuperFish } from "../fishData/class/superFish.ts";
import { BUFF_LABELS, HABITAT_LABELS } from "../fishData/fishLabels.ts";
import type { Rarity } from "../fishData/type/rarity.ts";
import type { HabitatType } from "../fishData/type/habitType.ts";
import cardCUrl from "../image/cards_frame/card_C.png";
import cardRUrl from "../image/cards_frame/card_R.png";
import cardSRUrl from "../image/cards_frame/card_SR.png";
import cardQuestionRUrl from "../image/cards_frame/card_questionR.png";
import cardExclamationRUrl from "../image/cards_frame/card_exclamationR.png";

export const CARD_FRAME_URLS: Record<Rarity, string> = {
    C: cardCUrl,
    R: cardRUrl,
    SR: cardSRUrl,
    "?R": cardQuestionRUrl,
    "!R": cardExclamationRUrl,
};

const cardImageUrls = import.meta.glob<string>([
    "../image/pack*/fish*/card_image.png",
    "../image/pack*/fish*/evolve/card_image.png",
], { eager: true, import: "default", query: "?url" });

const cardDisplay = new Map<Fish, { packName?: string; baseImage?: string; evolvedImage?: string }>();
for (const [packId, pack] of Object.entries(cards)) {
    const packName = PACK_DEFS.find((entry) => entry.packId === packId)?.packName;
    for (const [fishId, fish] of Object.entries(pack ?? {})) {
        if (!fish) continue;
        const folder = `../image/${packId}/${fishId}`;
        cardDisplay.set(fish, {
            packName,
            baseImage: cardImageUrls[`${folder}/card_image.png`],
            evolvedImage: cardImageUrls[`${folder}/evolve/card_image.png`],
        });
    }
}

export function getHabitatIcon(habitat: HabitatType): string {
    switch (habitat) {
        case "river":
            return "川";
        case "sea":
            return "海";
        case "deepSea":
            return "深";
        case "extra":
            return "？";
    }
}

export function getFishSilhouetteColor(rarity: Rarity): string {
    switch (rarity) {
        case "C":
            return "#38bdf8";
        case "R":
            return "#34d399";
        case "SR":
            return "#fbbf24";
        case "?R":
            return "#c084fc";
        case "!R":
            return "#f472b6";
    }
}

const fishBuffPercentFormat = new Intl.NumberFormat("ja-JP", {
    style: "percent",
    maximumFractionDigits: 4,
    signDisplay: "exceptZero",
});

export function formatFishBuffValue(value: number): string {
    return fishBuffPercentFormat.format(value);
}

export function formatFishEffects(card: Fish): string {
    return card.currentBuff
        .map(({ type, baseValue, levelBonus }) => {
            const levelEffect = levelBonus === 0 ? "" : `（Lv毎 ${formatFishBuffValue(levelBonus)}）`;
            return `${BUFF_LABELS[type]} ${formatFishBuffValue(baseValue)}${levelEffect}`;
        })
        .join("\n");
}

function renderFishSilhouette(rarity: Rarity, gradId: string): string {
    const fishColor = getFishSilhouetteColor(rarity);
    return `
        <svg viewBox="0 0 120 70" class="rf-card-fish-svg" aria-hidden="true">
            <defs>
                <linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="${fishColor}" />
                    <stop offset="100%" stop-color="#0ea5e9" />
                </linearGradient>
            </defs>
            <path d="M22 35 C38 14, 78 14, 96 35 C78 56, 38 56, 22 35 Z" fill="url(#${gradId})" stroke="#0f172a" stroke-width="2.5"/>
            <path d="M24 35 L6 20 L11 35 L6 50 Z" fill="${fishColor}" stroke="#0f172a" stroke-width="2.2"/>
            <path d="M52 17 C60 6, 70 8, 68 18 Z" fill="${fishColor}" opacity="0.9"/>
            <circle cx="80" cy="30" r="4" fill="#ffffff"/>
            <circle cx="81" cy="30" r="2" fill="#0f172a"/>
        </svg>
    `;
}

export function renderFishCardHtml(card: Fish, sizeClass = ""): string {
    const rarity = card.currentRarity;
    const frameUrl = CARD_FRAME_URLS[rarity];
    const habIcon = getHabitatIcon(card.habitat);
    const habLabel = HABITAT_LABELS[card.habitat];
    const nameLength = Math.max(1, Array.from(card.name).length);
    const raritySlug = rarity === "?R" ? "qr" : rarity === "!R" ? "exr" : rarity.toLowerCase();
    const effects = formatFishEffects(card);
    // Estimate the width in em, allowing more space for Japanese characters.
    const effectLineWidth = Math.max(1, ...effects.split("\n").map((line) =>
        line.length - (line.match(/[\x20-\x7e]/g)?.length ?? 0) / 3
    ));
    const display = cardDisplay.get(card);
    const evolvedImage = card instanceof SuperFish && card.isEvolved ? display?.evolvedImage : undefined;
    const imageUrl = evolvedImage ?? display?.baseImage;
    const artwork = imageUrl
        ? `<img class="rf-card-image" src="${imageUrl}" alt="" decoding="async" />`
        : renderFishSilhouette(rarity, `fg-${raritySlug}-${card.name.length}`);
    return `
        <div class="rf-card ${sizeClass} rf-card--${raritySlug}">
            <img class="rf-card-frame" src="${frameUrl}" alt="${rarity} frame" />
            <div class="rf-card-hab-circle">${habIcon}</div>
            <div class="rf-card-top-label" style="--rf-card-name-length: ${nameLength}">${card.name}</div>
            <div class="rf-card-art${imageUrl ? " rf-card-art--image" : ""}">
                ${artwork}
            </div>
            <div class="rf-card-pack-name">${display?.packName ?? ""}</div>
            <div class="rf-card-effect" style="--rf-card-effect-line-width: ${effectLineWidth}">${effects}</div>
            <div class="rf-card-bottom-hab">${habLabel}</div>
        </div>
    `;
}
