import type { FishMovementType } from "../../fishData/class/fish.ts";

function drawJellyfish(context: CanvasRenderingContext2D, color: string): void {
    context.strokeStyle = color;
    context.lineWidth = 2.5;
    context.lineCap = "round";
    context.beginPath();
    for (const x of [-16, -8, 0, 8, 16]) {
        const length = 24 - Math.abs(x) / 2;
        context.moveTo(x, 0);
        context.bezierCurveTo(x - 8, 8, x + 9, length - 7, x + 2, length);
    }
    context.stroke();

    context.fillStyle = color;
    context.beginPath();
    context.moveTo(-25, 0);
    context.bezierCurveTo(-25, -29, 25, -29, 25, 0);
    context.quadraticCurveTo(0, 12, -25, 0);
    context.fill();

    context.fillStyle = "#ffffff70";
    context.beginPath();
    context.ellipse(-7, -12, 10, 3.5, -0.38, 0, 2 * Math.PI);
    context.fill();
}

function drawSquid(context: CanvasRenderingContext2D, color: string): void {
    context.strokeStyle = color;
    context.lineWidth = 3;
    context.lineCap = "round";
    context.beginPath();
    for (const y of [-8, -4, 0, 4, 8]) {
        context.moveTo(13, y * 0.55);
        context.quadraticCurveTo(24, y * 2.2, Math.abs(y) === 8 ? 35 : 28, y * 1.4);
    }
    context.stroke();

    context.fillStyle = color;
    context.beginPath();
    context.moveTo(-35, 0);
    context.quadraticCurveTo(-24, -8, -20, -15);
    context.quadraticCurveTo(4, -13, 6, -6);
    context.bezierCurveTo(22, -11, 22, 11, 6, 6);
    context.quadraticCurveTo(4, 13, -20, 15);
    context.quadraticCurveTo(-24, 8, -35, 0);
    context.fill();

    context.fillStyle = "#ffffff70";
    context.beginPath();
    context.ellipse(-12, -5, 12, 2.5, 0.14, 0, 2 * Math.PI);
    context.fill();
    context.fillStyle = "#123041";
    context.beginPath();
    context.arc(12, -2, 2.6, 0, 2 * Math.PI);
    context.fill();
}

function drawGiantIsopod(context: CanvasRenderingContext2D, color: string): void {
    context.lineCap = "round";
    context.lineWidth = 2.5;
    context.strokeStyle = color;
    context.beginPath();
    for (const x of [-23, -16, -9, -2, 5, 12, 19]) {
        context.moveTo(x, 5);
        context.lineTo(x - 3, 14);
        context.lineTo(x - 7, 17);
    }
    context.moveTo(25, 0);
    context.quadraticCurveTo(32, -11, 35, -8);
    context.moveTo(25, 2);
    context.quadraticCurveTo(31, -5, 35, -3);
    context.stroke();

    context.fillStyle = color;
    context.beginPath();
    context.ellipse(-2, -1, 30, 13, 0, 0, 2 * Math.PI);
    context.fill();

    context.strokeStyle = "#12304165";
    context.lineWidth = 1.5;
    context.beginPath();
    for (const x of [-24, -17, -10, -3, 4, 11, 18]) {
        const halfHeight = 13 * Math.sqrt(1 - ((x + 2) / 30) ** 2);
        context.moveTo(x, -1 - halfHeight);
        context.quadraticCurveTo(x - 6, -1, x, -1 + halfHeight);
    }
    context.stroke();

    context.fillStyle = "#123041";
    context.beginPath();
    context.arc(23, -2, 2.4, 0, 2 * Math.PI);
    context.fill();
}

export const fishSilhouettes = {
    Jellyfish: drawJellyfish,
    Squid: drawSquid,
    GiantIsopod: drawGiantIsopod,
} satisfies Record<Exclude<FishMovementType, "Fish" | "Stationary">, (context: CanvasRenderingContext2D, color: string) => void>;
