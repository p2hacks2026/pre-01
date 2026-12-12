import { renderFishCardHtml } from "../../cards/cardAssets.ts";
import { HABITAT_LABELS } from "../../fishData/fishLabels.ts";
import { getPackCoverUrl } from "../../cards/packCatalog.ts";
import type { PackMeta } from "../../cards/packCatalog.ts";
import { CARDS_PER_PACK, PACK_EDGE_DEPTH_RATIO, PACK_EDGE_TEETH } from "./packOpening.ts";
import type { DrawnCard } from "./packOpening.ts";

let svgUid = 0;

const packEdgePoints = Array.from({ length: PACK_EDGE_TEETH * 2 + 1 }, (_, index) => ({
    x: index / (PACK_EDGE_TEETH * 2) * 100,
    inset: index % 2 === 0 ? PACK_EDGE_DEPTH_RATIO * 100 : 0,
}));
const packCoverClipPath = `polygon(${[
    ...packEdgePoints.map(({ x, inset }) => `${x}% ${inset}%`),
    ...packEdgePoints.slice().reverse().map(({ x, inset }) => `${x}% ${100 - inset}%`),
].join(", ")})`;

export function escapeHtml(text: string): string {
    return text.replace(/[&<>"']/g, (ch) => {
        switch (ch) {
            case "&": return "&amp;";
            case "<": return "&lt;";
            case ">": return "&gt;";
            case '"': return "&quot;";
            case "'": return "&#39;";
            default: return ch;
        }
    });
}

export function buildPackCoverSvg(pack: PackMeta): string {
    const uid = ++svgUid;
    if (pack.packId === "pack02") {
        return `<svg class="pk-foil-art-svg" viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
            <defs>
                <radialGradient id="pbg${uid}" cx="50%" cy="35%" r="70%"><stop offset="0%" stop-color="#a7f3d0"/><stop offset="48%" stop-color="#0d9488"/><stop offset="100%" stop-color="#042f2e"/></radialGradient>
                <linearGradient id="pfish${uid}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#ffffff"/><stop offset="45%" stop-color="#6ee7b7"/><stop offset="100%" stop-color="#047857"/></linearGradient>
            </defs>
            <rect width="200" height="280" fill="url(#pbg${uid})"/>
            <polygon points="30,0 75,0 130,280 70,280" fill="rgba(255,255,255,0.14)"/>
            <polygon points="110,0 150,0 190,280 155,280" fill="rgba(167,243,208,0.16)"/>
            <circle cx="100" cy="130" r="68" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>
            <path d="M12 182 Q65 152 105 178 T192 168" fill="none" stroke="#a7f3d0" stroke-width="5" opacity="0.7"/>
            <path d="M35 155 C62 96, 134 86, 168 124 C144 166, 78 178, 35 155 Z" fill="url(#pfish${uid})" stroke="#022c22" stroke-width="3"/>
            <path d="M40 152 L14 134 L25 156 L16 178 Z" fill="#6ee7b7" stroke="#022c22" stroke-width="2.5"/>
            <path d="M84 102 C102 74, 126 78, 124 104 Z" fill="#a7f3d0" stroke="#022c22" stroke-width="2"/>
            <circle cx="144" cy="122" r="6" fill="#fff"/><circle cx="146" cy="122" r="3" fill="#022c22"/>
            <circle cx="52" cy="76" r="5" fill="#fff" opacity="0.8"/><circle cx="152" cy="84" r="3.5" fill="#fef08a"/>
        </svg>`;
    }
    if (pack.packId === "pack03") {
        return `<svg class="pk-foil-art-svg" viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
            <defs>
                <radialGradient id="pbg${uid}" cx="50%" cy="38%" r="72%"><stop offset="0%" stop-color="#818cf8"/><stop offset="45%" stop-color="#1e1b4b"/><stop offset="100%" stop-color="#030712"/></radialGradient>
                <linearGradient id="pfish${uid}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#f0abfc"/><stop offset="50%" stop-color="#6366f1"/><stop offset="100%" stop-color="#38bdf8"/></linearGradient>
            </defs>
            <rect width="200" height="280" fill="url(#pbg${uid})"/>
            <circle cx="100" cy="126" r="74" fill="rgba(192,132,252,0.18)" stroke="rgba(196,181,253,0.42)" stroke-width="2"/>
            <path d="M100 54 C132 76, 136 128, 100 158 C64 128, 68 76, 100 54 Z" fill="url(#pfish${uid})" stroke="#090d26" stroke-width="3"/>
            <path d="M84 148 Q64 186 48 214 M94 154 Q84 196 76 226 M106 154 Q116 196 124 226 M116 148 Q136 186 152 214" fill="none" stroke="#c4b5fd" stroke-width="5" stroke-linecap="round"/>
            <circle cx="88" cy="118" r="7" fill="#fef08a"/><circle cx="112" cy="118" r="7" fill="#fef08a"/>
            <circle cx="88" cy="118" r="3" fill="#090d26"/><circle cx="112" cy="118" r="3" fill="#090d26"/>
            <circle cx="36" cy="82" r="5" fill="#fef08a"/><circle cx="164" cy="96" r="4" fill="#38bdf8"/><circle cx="152" cy="172" r="6" fill="#f0abfc" opacity="0.7"/>
        </svg>`;
    }
    if (pack.packId === "pack04") {
        return `<svg class="pk-foil-art-svg" viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
            <defs>
                <radialGradient id="pbg${uid}" cx="50%" cy="32%" r="72%"><stop offset="0%" stop-color="#fda4af"/><stop offset="48%" stop-color="#0ea5e9"/><stop offset="100%" stop-color="#075985"/></radialGradient>
                <linearGradient id="pfish${uid}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#e0f2fe"/><stop offset="50%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#0369a1"/></linearGradient>
            </defs>
            <rect width="200" height="280" fill="url(#pbg${uid})"/>
            <path d="M24 230 L24 166 M24 190 L8 172 M176 230 L176 158 M176 184 L192 164" stroke="#fb7185" stroke-width="10" stroke-linecap="round"/>
            <circle cx="100" cy="128" r="68" fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.45)" stroke-width="2"/>
            <path d="M28 144 C56 88, 138 86, 174 134 C146 174, 68 178, 28 144 Z" fill="url(#pfish${uid})" stroke="#082f49" stroke-width="3"/>
            <path d="M32 142 L8 118 L18 144 L10 168 Z" fill="#38bdf8" stroke="#082f49" stroke-width="2.5"/>
            <circle cx="90" cy="118" r="4" fill="#fff"/><circle cx="106" cy="114" r="3.5" fill="#fff"/><circle cx="118" cy="126" r="4" fill="#fff"/>
            <circle cx="152" cy="130" r="6" fill="#fff"/><circle cx="154" cy="130" r="3" fill="#082f49"/>
        </svg>`;
    }
    if (pack.packId === "pack05") {
        return `<svg class="pk-foil-art-svg" viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
            <defs>
                <radialGradient id="pbg${uid}" cx="50%" cy="35%" r="72%"><stop offset="0%" stop-color="#fef08a"/><stop offset="42%" stop-color="#dc2626"/><stop offset="100%" stop-color="#0f172a"/></radialGradient>
                <linearGradient id="pfish${uid}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#fef08a"/><stop offset="48%" stop-color="#f97316"/><stop offset="100%" stop-color="#7f1d1d"/></linearGradient>
            </defs>
            <rect width="200" height="280" fill="url(#pbg${uid})"/>
            <polygon points="100,48 164,84 152,174 100,208 48,174 36,84" fill="rgba(15,23,42,0.45)" stroke="#fde047" stroke-width="3"/>
            <path d="M30 144 C64 88, 144 92, 174 134 L148 144 L168 160 C138 178, 66 178, 30 144 Z" fill="url(#pfish${uid})" stroke="#1e293b" stroke-width="3"/>
            <path d="M84 102 L106 64 L118 102 Z" fill="#fef08a" stroke="#1e293b" stroke-width="2.5"/>
            <circle cx="144" cy="124" r="6" fill="#fef08a"/><circle cx="146" cy="124" r="3" fill="#0f172a"/>
        </svg>`;
    }
    return `<svg class="pk-foil-art-svg" viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">
        <defs>
            <radialGradient id="pbg${uid}" cx="50%" cy="30%" r="75%"><stop offset="0%" stop-color="#bae6fd"/><stop offset="44%" stop-color="#0284c7"/><stop offset="100%" stop-color="#0c1d4a"/></radialGradient>
            <linearGradient id="pfish${uid}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#ffffff"/><stop offset="42%" stop-color="#7cf3ff"/><stop offset="100%" stop-color="#1d4ed8"/></linearGradient>
        </defs>
        <rect width="200" height="280" fill="url(#pbg${uid})"/>
        <polygon points="20,0 74,0 132,280 62,280" fill="rgba(255,255,255,0.16)"/>
        <polygon points="108,0 154,0 198,280 156,280" fill="rgba(124,243,255,0.18)"/>
        <circle cx="100" cy="128" r="70" fill="rgba(255,255,255,0.12)" stroke="rgba(186,230,253,0.55)" stroke-width="2.5"/>
        <path d="M26 146 C58 92, 132 88, 168 122 L192 114 L166 134 C138 172, 66 178, 26 146 Z" fill="url(#pfish${uid})" stroke="#082f49" stroke-width="3"/>
        <path d="M30 144 L6 116 L18 144 L8 174 Z" fill="#7cf3ff" stroke="#082f49" stroke-width="2.5"/>
        <path d="M74 102 C92 64, 128 66, 134 104 Z" fill="#e0f2fe" stroke="#082f49" stroke-width="2.5"/>
        <circle cx="146" cy="122" r="6" fill="#ffffff"/><circle cx="148" cy="122" r="3" fill="#082f49"/>
        <path d="M44 74 L48 82 L56 83 L50 88 L51 96 L44 92 L37 96 L38 88 L32 83 L40 82 Z" fill="#fef08a"/>
        <circle cx="158" cy="78" r="4" fill="#ffffff" opacity="0.85"/>
    </svg>`;
}

export function renderFoilPackHtml(pack: PackMeta, subText = `${CARDS_PER_PACK} CARDS`): string {
    const coverUrl = getPackCoverUrl(pack.packId);
    return `
        <div class="pk-foil-pack" style="--pack-bg:${pack.bg}; --pack-glow:${pack.glow};">
            <div class="pk-foil-shell"${coverUrl ? ` style="clip-path: ${packCoverClipPath}"` : ""}>
                ${coverUrl ? `<div class="pk-foil-cover" aria-hidden="true" style="background-image:url(&quot;${escapeHtml(coverUrl)}&quot;)"></div>` : ""}
                ${coverUrl ? "" : '<div class="pk-crimp-bar is-top"></div>'}
                <div class="pk-foil-gloss"></div>
                <div class="pk-foil-art-layer">
                    ${buildPackCoverSvg(pack)}
                    <div class="pk-pack-header-strip">${escapeHtml(HABITAT_LABELS[pack.habitat])}</div>
                    <div class="pk-pack-title-plate">
                        <div class="pk-pack-title-main">${escapeHtml(pack.packName)}</div>
                        <div class="pk-pack-title-sub">${escapeHtml(subText)}</div>
                    </div>
                </div>
                ${coverUrl ? "" : '<div class="pk-crimp-bar is-bottom"></div>'}
            </div>
        </div>
    `;
}

export function renderDrawnCardHtml(card: DrawnCard, interactive = true): string {
    const rarity = card.fish.currentRarity;
    const rClass = rarity === "?R" || rarity === "!R"
        ? "rarity-exr"
        : `rarity-${rarity.toLowerCase()}`;
    return `
        <div class="pk-tcg-card ${rClass} ${interactive ? "card-tilt" : ""}">
            ${renderFishCardHtml(card.fish)}
            <div class="card-tilt__shine"></div>
            ${card.isNew ? `<div class="pk-new-badge">NEW</div>` : ""}
        </div>
    `;
}
