import { cards } from "../../cards/cards.ts";
import type { Fish, FishAppearance } from "../../fishData/class/fish.ts";
import { SuperFish } from "../../fishData/class/superFish.ts";

const spriteRadius = 47;
const swimSheet = { frameCount: 32, framesPerSecond: 12 };
type FishSprite = NonNullable<FishAppearance["sprite"]>;
type DrawableSprite = Omit<FishSprite, "sheet"> & {
    sheet?: FishSprite["sheet"] | typeof swimSheet;
    sourceFacesLeft?: boolean;
};

const swimImageUrls = import.meta.glob<string>([
    "../../image/pack*/fish*/fish_animation_swim.png",
    "../../image/pack*/fish*/evolve/fish_animation_swim.png",
], {
    eager: true,
    import: "default",
    query: "?url",
});
const swimSprites = new Map<Fish, { base?: DrawableSprite; evolved?: DrawableSprite }>();
for (const [packId, pack] of Object.entries(cards)) {
    for (const [fishId, fish] of Object.entries(pack ?? {})) {
        if (!fish) continue;
        const folder = `../../image/${packId}/${fishId}`;
        const baseSrc = swimImageUrls[`${folder}/fish_animation_swim.png`];
        const evolvedSrc = swimImageUrls[`${folder}/evolve/fish_animation_swim.png`];
        if (baseSrc || evolvedSrc) {
            const sourceFacesLeft = fish.movementType !== "Squid" && fish.movementType !== "Jellyfish";
            swimSprites.set(fish, {
                base: baseSrc ? { src: baseSrc, sheet: swimSheet, sourceFacesLeft } : undefined,
                evolved: evolvedSrc ? { src: evolvedSrc, sheet: swimSheet, sourceFacesLeft } : undefined,
            });
        }
    }
}

function inferSwimColumns(width: number, height: number): number {
    let bestColumns = 0;
    let bestAspectRatio = Infinity;
    // Choose the grid whose equal-sized frames are closest to square.
    for (let columns = 1; columns <= swimSheet.frameCount; columns *= 2) {
        const rows = swimSheet.frameCount / columns;
        if (width % columns !== 0 || height % rows !== 0) continue;
        const frameWidth = width / columns;
        const frameHeight = height / rows;
        const aspectRatio = Math.max(frameWidth, frameHeight) / Math.min(frameWidth, frameHeight);
        if (aspectRatio < bestAspectRatio) {
            bestColumns = columns;
            bestAspectRatio = aspectRatio;
        }
    }
    return bestColumns;
}

export class FishSprites {
    private readonly images = new Map<string, HTMLImageElement>();

    getSprite(fish: Fish): DrawableSprite | undefined {
        const sprites = swimSprites.get(fish);
        if (fish instanceof SuperFish && fish.isEvolved && sprites?.evolved) return sprites.evolved;
        return sprites?.base ?? fish.sprite;
    }

    draw(
        context: CanvasRenderingContext2D,
        { src, allowFlip = true, sheet, sourceFacesLeft = false }: DrawableSprite,
        x: number, y: number, scaleX: number, scaleY: number, heading: number, age: number, bellyUp: boolean,
    ): boolean {
        let image = this.images.get(src);
        if (!image) {
            image = new Image();
            image.src = src;
            this.images.set(src, image);
        }
        if (!image.complete || !image.naturalWidth || !image.naturalHeight) return false;

        let width = image.naturalWidth;
        let height = image.naturalHeight;
        if (sheet && "frameWidth" in sheet) {
            width = sheet.frameWidth;
            height = sheet.frameHeight;
        } else if (sheet) {
            const columns = inferSwimColumns(width, height);
            if (!columns) return false;
            width /= columns;
            height /= sheet.frameCount / columns;
        }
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

        // Mirror only when the swimming direction differs from the source image.
        const facingLeft = Math.cos(heading) < 0;
        const flipX = allowFlip && facingLeft !== sourceFacesLeft;
        const pitch = Math.atan2(Math.sin(heading), Math.abs(Math.cos(heading)));
        const resize = 2 * spriteRadius / Math.hypot(width, height);
        const drawWidth = width * resize;
        const drawHeight = height * resize;
        context.save();
        context.translate(x, y);
        context.rotate(allowFlip && facingLeft ? -pitch : pitch);
        context.scale(scaleX * (flipX ? -1 : 1), scaleY * (bellyUp ? -1 : 1));
        context.drawImage(image, (frame % columns) * width, Math.floor(frame / columns) * height, width, height,
            -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
        context.restore();
        return true;
    }
}
