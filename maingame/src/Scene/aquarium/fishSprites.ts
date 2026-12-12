import { cards } from "../../cards/cards.ts";
import type { Fish, FishAppearance } from "../../fishData/class/fish.ts";
import { SuperFish } from "../../fishData/class/superFish.ts";

export const spriteRadius = 47;
const swimSheet = { frameCount: 32, framesPerSecond: 12 };
type FishSprite = NonNullable<FishAppearance["sprite"]>;
type DrawableSprite = Omit<FishSprite, "sheet"> & {
    sheet?: FishSprite["sheet"] | typeof swimSheet;
    sourceFacesLeft?: boolean;
};
type SpriteFrame = { x: number; y: number; width: number; height: number; resize: number };
export type SpriteMouth = { x: number; y: number; age: number; allowFlip: boolean; sourceFacesLeft: boolean };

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
            const sourceFacesLeft = fish.movementType === "Squid";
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

function getFrame(image: HTMLImageElement, sheet: DrawableSprite["sheet"], age: number): SpriteFrame | undefined {
    let width = image.naturalWidth;
    let height = image.naturalHeight;
    if (!image.complete || !width || !height) return;
    if (sheet && "frameWidth" in sheet) {
        width = sheet.frameWidth;
        height = sheet.frameHeight;
    } else if (sheet) {
        const columns = inferSwimColumns(width, height);
        if (!columns) return;
        width /= columns;
        height /= sheet.frameCount / columns;
    }
    const columns = Math.floor(image.naturalWidth / width);
    let frame = 0;
    if (sheet) {
        const { frameCount, framesPerSecond } = sheet;
        const rows = Math.floor(image.naturalHeight / height);
        if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0
            || !Number.isSafeInteger(frameCount) || frameCount < 1 || frameCount > columns * rows
            || !Number.isFinite(framesPerSecond) || framesPerSecond <= 0) return;
        frame = Math.floor((age % (frameCount / framesPerSecond)) * framesPerSecond) % frameCount;
    }
    return { x: (frame % columns) * width, y: Math.floor(frame / columns) * height, width, height,
        resize: 2 * spriteRadius / Math.hypot(width, height) };
}

function getSpriteTransform(heading: number, allowFlip: boolean, sourceFacesLeft: boolean) {
    const facingLeft = Math.cos(heading) < 0;
    const pitch = Math.atan2(Math.sin(heading), Math.abs(Math.cos(heading)));
    return {
        rotation: allowFlip && facingLeft ? -pitch : pitch,
        mirror: allowFlip && facingLeft !== sourceFacesLeft ? -1 : 1,
    };
}

export function getSpriteMouthOffset(mouth: SpriteMouth, heading: number, scale: number): { x: number; y: number } {
    const { rotation, mirror } = getSpriteTransform(heading, mouth.allowFlip, mouth.sourceFacesLeft);
    const x = mouth.x * mirror;
    const { y } = mouth;
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    return { x: (cos * x - sin * y) * scale, y: (sin * x + cos * y) * scale };
}

function readFramePixels(image: HTMLImageElement, frame: SpriteFrame): Uint8ClampedArray | undefined {
    const { x, y, width, height } = frame;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(image, x, y, width, height, 0, 0, width, height);
    return context.getImageData(0, 0, width, height).data;
}

export class FishSprites {
    private readonly images = new Map<string, HTMLImageElement>();
    private readonly bottomOffsets = new Map<string, number>();

    getSprite(fish: Fish): DrawableSprite | undefined {
        const sprites = swimSprites.get(fish);
        if (fish instanceof SuperFish && fish.isEvolved && sprites?.evolved) return sprites.evolved;
        return sprites?.base ?? fish.sprite;
    }

    private getImage(src: string): HTMLImageElement {
        let image = this.images.get(src);
        if (!image) {
            image = new Image();
            image.src = src;
            this.images.set(src, image);
        }
        return image;
    }

    async readMouth(fish: Fish, age: number): Promise<SpriteMouth | undefined> {
        const sprite = this.getSprite(fish);
        if (!sprite) return;
        const { src, sheet, allowFlip = true, sourceFacesLeft = false } = sprite;
        const image = this.getImage(src);
        try {
            if (!image.complete) await image.decode();
            const frame = getFrame(image, sheet, age);
            if (!frame) return;
            const { width, height, resize } = frame;
            const data = readFramePixels(image, frame);
            if (!data) return;
            const center = Math.floor(height / 2);
            const band = Math.min(center, height - 1 - center, Math.floor(height * 0.15));
            const isOpaque = (x: number, y: number) => data[(y * width + x) * 4 + 3] >= 128;
            // Scan inward from the face side, checking rows nearest the center first.
            for (let column = 0; column < width; column++) {
                const x = sourceFacesLeft ? column : width - 1 - column;
                for (let offset = 0; offset <= band; offset++) {
                    const y = isOpaque(x, center - offset) ? center - offset : center + offset;
                    if (!isOpaque(x, y)) continue;
                    return { x: (x + 0.5 - width / 2) * resize, y: (y + 0.5 - height / 2) * resize,
                        age, allowFlip, sourceFacesLeft };
                }
            }
        } catch {
            // A sprite that cannot be read still uses the feeding profile's mouth position.
        }
    }

    getBottomOffset(fish: Fish, age: number): number | undefined {
        const sprite = this.getSprite(fish);
        if (!sprite) return;
        const image = this.getImage(sprite.src);
        const frame = getFrame(image, sprite.sheet, age);
        if (!frame) return;
        const key = `${sprite.src}:${frame.x}:${frame.y}:${frame.width}:${frame.height}`;
        const cached = this.bottomOffsets.get(key);
        if (cached !== undefined) return cached;

        const { width, height, resize } = frame;
        let offset = height * resize / 2;
        try {
            const pixels = readFramePixels(image, frame);
            if (pixels) {
                for (let index = pixels.length - 1; index >= 0; index -= 4) {
                    if (pixels[index] < 128) continue;
                    const row = Math.floor(index / (4 * width));
                    offset = (row + 1 - height / 2) * resize;
                    break;
                }
            }
        } catch {
            // Use the frame edge if the image pixels are unavailable.
        }
        this.bottomOffsets.set(key, offset);
        return offset;
    }

    draw(
        context: CanvasRenderingContext2D,
        { src, allowFlip = true, sheet, sourceFacesLeft = false }: DrawableSprite,
        x: number, y: number, scaleX: number, scaleY: number, heading: number, age: number, bellyUp: boolean,
    ): boolean {
        const image = this.getImage(src);
        const frame = getFrame(image, sheet, age);
        if (!frame) return false;
        const { width, height, resize } = frame;
        const { rotation, mirror } = getSpriteTransform(heading, allowFlip, sourceFacesLeft);
        const drawWidth = width * resize;
        const drawHeight = height * resize;
        context.save();
        context.translate(x, y);
        context.rotate(rotation);
        context.scale(scaleX * mirror, scaleY * (bellyUp ? -1 : 1));
        context.drawImage(image, frame.x, frame.y, width, height,
            -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
        context.restore();
        return true;
    }
}
