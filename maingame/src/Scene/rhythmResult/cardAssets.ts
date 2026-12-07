import type { CardRarity, DirectCardDrop } from "../rhythmSelect/songs.ts";
import cardCUrl from "./cards/card_C.jpg";
import cardRUrl from "./cards/card_R.jpg";
import cardSRUrl from "./cards/card_SR.jpg";
import cardExRUrl from "./cards/card_exR.jpg";

export const CARD_FRAME_URLS: Record<CardRarity, string> = {
    C: cardCUrl,
    R: cardRUrl,
    SR: cardSRUrl,
    "?R": cardExRUrl,
};

export function getHabitatIcon(habitat: DirectCardDrop["habitat"]): string {
    switch (habitat) {
        case "川":
            return "川";
        case "通常海":
            return "海";
        case "深海":
            return "深";
        case "サンゴ礁":
            return "礁";
        case "陸上":
            return "陸";
    }
}

export function getFishSilhouetteColor(rarity: CardRarity): string {
    switch (rarity) {
        case "C":
            return "#38bdf8";
        case "R":
            return "#34d399";
        case "SR":
            return "#fbbf24";
        case "?R":
            return "#c084fc";
    }
}

export function renderFishCardHtml(card: DirectCardDrop, sizeClass = ""): string {
    const frameUrl = CARD_FRAME_URLS[card.rarity];
    const habIcon = getHabitatIcon(card.habitat);
    const fishColor = getFishSilhouetteColor(card.rarity);
    return `
        <div class="rf-card ${sizeClass} rf-card--${card.rarity === "?R" ? "exr" : card.rarity.toLowerCase()}">
            <img class="rf-card-frame" src="${frameUrl}" alt="${card.rarity} frame" />
            <div class="rf-card-hab-circle">${habIcon}</div>
            <div class="rf-card-top-label">${card.habitat}</div>
            <div class="rf-card-art">
                <svg viewBox="0 0 120 70" class="rf-card-fish-svg" aria-hidden="true">
                    <defs>
                        <linearGradient id="fg-${card.rarity}" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0%" stop-color="${fishColor}" />
                            <stop offset="100%" stop-color="#0ea5e9" />
                        </linearGradient>
                    </defs>
                    <path d="M22 35 C38 14, 78 14, 96 35 C78 56, 38 56, 22 35 Z" fill="url(#fg-${card.rarity})" stroke="#0f172a" stroke-width="2.5"/>
                    <path d="M24 35 L6 20 L11 35 L6 50 Z" fill="${fishColor}" stroke="#0f172a" stroke-width="2.2"/>
                    <path d="M52 17 C60 6, 70 8, 68 18 Z" fill="${fishColor}" opacity="0.9"/>
                    <circle cx="80" cy="30" r="4" fill="#ffffff"/>
                    <circle cx="81" cy="30" r="2" fill="#0f172a"/>
                </svg>
            </div>
            <div class="rf-card-name">${card.name}</div>
            <div class="rf-card-effect">${card.effect}</div>
            <div class="rf-card-bottom-hab">${card.habitat}</div>
        </div>
    `;
}
