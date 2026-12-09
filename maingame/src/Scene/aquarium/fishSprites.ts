import type { FishAppearance } from "../../fishData/class/fish.ts";

const spriteRadius = 39;

export class FishSprites {
    private readonly images = new Map<string, HTMLImageElement>();

    draw(
        context: CanvasRenderingContext2D,
        { src, allowFlip = true, sheet }: NonNullable<FishAppearance["sprite"]>,
        x: number, y: number, scaleX: number, scaleY: number, heading: number, age: number, bellyUp: boolean,
    ): boolean {
        let image = this.images.get(src);
        if (!image) {
            image = new Image();
            image.src = src;
            this.images.set(src, image);
        }
        if (!image.complete || !image.naturalWidth || !image.naturalHeight) return false;

        const width = sheet?.frameWidth ?? image.naturalWidth;
        const height = sheet?.frameHeight ?? image.naturalHeight;
        const columns = Math.floor(image.naturalWidth / width);
        const rows = Math.floor(image.naturalHeight / height);
        let frame = 0;
        if (sheet) {
            const { frameCount, framesPerSecond } = sheet;
            if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0
                || !Number.isSafeInteger(frameCount) || frameCount < 1 || frameCount > columns * rows
                || !Number.isFinite(framesPerSecond) || framesPerSecond <= 0) return false;
            frame = Math.floor((age % (frameCount / framesPerSecond)) * framesPerSecond) % frameCount;
        }

        // Sprites face right at rest. Keep their dorsal side up when swimming left.
        const facingLeft = Math.cos(heading) < 0;
        const pitch = Math.atan2(Math.sin(heading), Math.abs(Math.cos(heading)));
        const resize = 2 * spriteRadius / Math.hypot(width, height);
        const drawWidth = width * resize;
        const drawHeight = height * resize;
        context.save();
        context.translate(x, y);
        context.rotate(allowFlip && facingLeft ? -pitch : pitch);
        context.scale(scaleX * (allowFlip && facingLeft ? -1 : 1), scaleY * (bellyUp ? -1 : 1));
        context.drawImage(image, (frame % columns) * width, Math.floor(frame / columns) * height, width, height,
            -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
        context.restore();
        return true;
    }
}
