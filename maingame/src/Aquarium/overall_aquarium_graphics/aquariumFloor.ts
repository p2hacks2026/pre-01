import type { HabitatType } from "../../fishData/type/habitType.ts";

export const AQUARIUM_FLOOR_DEPTH = 0.95;

const sandPalettes = {
    sea: { surface: "#ddc69b", base: "#927756", grains: ["#f0dab0", "#b1966d", "#80664a"] },
    deepSea: { surface: "#545365", base: "#252633", grains: ["#77758a", "#41414f", "#191923"] },
};
const gravelColors = ["#a09e90", "#7e8277", "#b0a593", "#646e68", "#8c8174"];
const waveColors: Record<HabitatType, readonly string[]> = {
    sea: ["#e6bb7940", "#f1cd8f50", "#ffe5b16b"],
    river: ["#bec4ad40", "#b1c3b152", "#d5dfcc66"],
    deepSea: ["#66648045", "#8180a04d", "#9a9abd55"],
    extra: ["#676767", "#838383", "#a0a0a0"],
};

export function createFloorTexture(habitat: Exclude<HabitatType, "extra">, width: number, depth: number, dpr: number): HTMLCanvasElement {
    const texture = document.createElement("canvas");
    texture.width = Math.ceil(width * dpr);
    texture.height = Math.ceil(depth * dpr);
    const context = texture.getContext("2d");
    if (!context) return texture;
    context.setTransform(texture.width / width, 0, 0, texture.height / depth, 0, 0);

    const gravel = habitat === "river";
    const palette = gravel ? { surface: "#827d6c", base: "#484e47" } : sandPalettes[habitat];
    const gradient = context.createLinearGradient(0, 0, 0, depth);
    gradient.addColorStop(0, palette.surface);
    gradient.addColorStop(1, palette.base);
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, depth);

    // A fixed seed keeps the texture stable between frames and habitat switches.
    let seed = 1;
    const random = (): number => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 0x100000000;
    };
    if (habitat === "river") {
        const rows = Math.max(1, Math.round(depth / 4));
        for (let row = 0; row < rows; row++) {
            const size = 2 + 3 * (row + 1) / rows;
            for (let x = -size; x < width + size; x += size * (1.2 + random())) {
                const y = (row + random() * 0.7 + 0.2) * depth / rows;
                const radiusX = size * (0.7 + random() * 0.6);
                const radiusY = size * (0.35 + random() * 0.2);
                const tilt = (random() - 0.5) * 0.65;
                context.fillStyle = "#343831";
                context.beginPath();
                context.ellipse(x, y + 1, radiusX, radiusY, tilt, 0, 2 * Math.PI);
                context.fill();
                context.fillStyle = gravelColors[Math.floor(random() * gravelColors.length)];
                context.beginPath();
                context.ellipse(x, y, radiusX, radiusY, tilt, 0, 2 * Math.PI);
                context.fill();
            }
        }
    } else {
        const { grains } = sandPalettes[habitat];
        context.globalAlpha = 0.65;
        for (let i = 0; i < width * depth / 16; i++) {
            context.fillStyle = grains[i % grains.length];
            const size = 0.5 + random() * 1.2;
            context.fillRect(random() * width, random() * depth, size * 1.4, size);
        }
    }
    return texture;
}

export function drawWaveFloor(context: CanvasRenderingContext2D, habitat: HabitatType,
    width: number, top: number, height: number, time: number): void {
    const depth = height - top;
    if (habitat === "extra") {
        context.fillStyle = "#4d4d4d";
        context.fillRect(0, top, width, depth);
    }

    for (const [layer, color] of waveColors[habitat].entries()) {
        context.beginPath();
        context.moveTo(0, height);
        for (let x = 0; x < width + 8; x += 8) {
            const wave = Math.sin(x * 0.015 + time * (0.9 + layer * 0.25) + layer * 2) * 0.11
                + Math.cos(x * 0.028 - time * 0.7) * 0.05;
            context.lineTo(x, top + depth * (0.24 + layer * 0.23 + wave));
        }
        context.lineTo(width + 8, height);
        context.closePath();
        context.fillStyle = color;
        context.fill();
    }
}
