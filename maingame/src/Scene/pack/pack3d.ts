import { getPackCoverUrl } from "../../cards/packCatalog.ts";
import type { PackMeta } from "../../cards/packCatalog.ts";
import { HABITAT_LABELS } from "../../fishData/fishLabels.ts";
import {
    CARDS_PER_PACK,
    PACK_EDGE_DEPTH_RATIO,
    PACK_EDGE_TEETH,
    TEN_PULL_CARD_COUNT,
    TEN_PULL_PACK_COUNT,
} from "./packOpening.ts";
import type { OpenMode } from "./packOpening.ts";

export interface Pack3dCameraState {
    zoom: number;
    panY: number;
    yaw: number;
    pitch: number;
}

export interface Pack3dScreenRect {
    left: number;
    top: number;
    width: number;
    height: number;
    right: number;
    bottom: number;
    seamY: number;
    seamLeft: number;
    seamRight: number;
}

export interface Pack3dController {
    setPack(pack: PackMeta, mode: OpenMode): void;
    setRotation(angleY: number, tiltX?: number, tiltZ?: number): void;
    setCamera(cam: Pack3dCameraState): void;
    setSlitProgress(progress: number, dir: "ltr" | "rtl"): void;
    detachPackCap(packIndex: number, dir: "ltr" | "rtl", flashTier?: number): void;
    dropPackBody(): void;
    render(dt: number): void;
    getPackScreenRect(packIndex?: number): Pack3dScreenRect | null;
    dispose(): void;
}

interface MeshBuffers {
    vbo: WebGLBuffer;
    ibo: WebGLBuffer;
    indexCount: number;
}

interface PackSlotAnim {
    capDetached: boolean;
    capTime: number;
    capDir: number;
    slashFlash: number;
    flashColor: [number, number, number];
}

const PACK_W = 1.0;
const PACK_H = 1.6;
const SEAM_V = 0.18;
const Y_SPLIT = PACK_H * 0.5 - SEAM_V * PACK_H;
const STACK_SPACING_Z = 0.22;
const FOV_RAD = (34 * Math.PI) / 180;
const BASE_CAM_DIST = 3.55;

// ================= MINIMAL 4x4 MATRIX HELPERS (COLUMN-MAJOR) =================
function mat4Identity(): Float32Array {
    const m = new Float32Array(16);
    m[0] = 1;
    m[5] = 1;
    m[10] = 1;
    m[15] = 1;
    return m;
}

function mat4Multiply(a: Float32Array, b: Float32Array): Float32Array {
    const out = new Float32Array(16);
    for (let col = 0; col < 4; col++) {
        const b0 = b[col * 4];
        const b1 = b[col * 4 + 1];
        const b2 = b[col * 4 + 2];
        const b3 = b[col * 4 + 3];
        out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
        out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
        out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
}

function mat4Translate(x: number, y: number, z: number): Float32Array {
    const m = mat4Identity();
    m[12] = x;
    m[13] = y;
    m[14] = z;
    return m;
}

function mat4RotateX(rad: number): Float32Array {
    const m = mat4Identity();
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    m[5] = c;
    m[6] = s;
    m[9] = -s;
    m[10] = c;
    return m;
}

function mat4RotateY(rad: number): Float32Array {
    const m = mat4Identity();
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    m[0] = c;
    m[2] = -s;
    m[8] = s;
    m[10] = c;
    return m;
}

function mat4RotateZ(rad: number): Float32Array {
    const m = mat4Identity();
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    m[0] = c;
    m[1] = s;
    m[4] = -s;
    m[5] = c;
    return m;
}

function mat4Scale(sx: number, sy: number, sz: number): Float32Array {
    const m = mat4Identity();
    m[0] = sx;
    m[5] = sy;
    m[10] = sz;
    return m;
}

function mat4Perspective(fovRad: number, aspect: number, near: number, far: number): Float32Array {
    const f = 1 / Math.tan(fovRad * 0.5);
    const nf = 1 / (near - far);
    const m = new Float32Array(16);
    m[0] = f / Math.max(0.1, aspect);
    m[5] = f;
    m[10] = (far + near) * nf;
    m[11] = -1;
    m[14] = 2 * far * near * nf;
    return m;
}

function mat4LookAt(
    eyeX: number,
    eyeY: number,
    eyeZ: number,
    targetX: number,
    targetY: number,
    targetZ: number,
): Float32Array {
    let zx = eyeX - targetX;
    let zy = eyeY - targetY;
    let zz = eyeZ - targetZ;
    const zLen = Math.hypot(zx, zy, zz) || 1;
    zx /= zLen;
    zy /= zLen;
    zz /= zLen;

    let xx = zz;
    let xy = 0;
    let xz = -zx;
    const xLen = Math.hypot(xx, xy, xz) || 1;
    xx /= xLen;
    xy /= xLen;
    xz /= xLen;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    const m = new Float32Array(16);
    m[0] = xx;
    m[1] = yx;
    m[2] = zx;
    m[3] = 0;
    m[4] = xy;
    m[5] = yy;
    m[6] = zy;
    m[7] = 0;
    m[8] = xz;
    m[9] = yz;
    m[10] = zz;
    m[11] = 0;
    m[12] = -(xx * eyeX + xy * eyeY + xz * eyeZ);
    m[13] = -(yx * eyeX + yy * eyeY + yz * eyeZ);
    m[14] = -(zx * eyeX + zy * eyeY + zz * eyeZ);
    m[15] = 1;
    return m;
}

function projectWorldPoint(
    mvp: Float32Array,
    x: number,
    y: number,
    z: number,
    canvasRect: DOMRect,
): { x: number; y: number } {
    const cx = mvp[0] * x + mvp[4] * y + mvp[8] * z + mvp[12];
    const cy = mvp[1] * x + mvp[5] * y + mvp[9] * z + mvp[13];
    const cw = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
    const invW = Math.abs(cw) > 0.0001 ? 1 / cw : 1;
    const ndcX = cx * invW;
    const ndcY = cy * invW;
    return {
        x: canvasRect.left + (ndcX * 0.5 + 0.5) * canvasRect.width,
        y: canvasRect.top + (0.5 - ndcY * 0.5) * canvasRect.height,
    };
}

// ================= PROCEDURAL PILLOW PACK GEOMETRY =================
function pillowHalfThickness(u: number, v: number): number {
    const crimpTop = 0.092;
    const crimpBot = 0.908;
    const baseFlat = 0.008;
    if (v <= crimpTop || v >= crimpBot) {
        return baseFlat;
    }
    const uNorm = Math.max(0, Math.min(1, (u - 0.025) / 0.95));
    const vNorm = Math.max(0, Math.min(1, (v - crimpTop) / (crimpBot - crimpTop)));
    const profileU = Math.pow(Math.sin(Math.PI * uNorm), 0.72);
    const profileV = Math.pow(Math.sin(Math.PI * vNorm), 0.58);
    // Subtle center spine pinch on the pillow for realistic foil tension
    const pillow = 0.086 * profileU * profileV;
    return baseFlat + pillow;
}

function sawtoothOffset(u: number, teeth: number): number {
    const phase = (u * teeth) % 1;
    return phase < 0.5 ? phase * 2 : (1 - phase) * 2;
}

function buildPackPieceData(vStart: number, vEnd: number, segU: number, segV: number): {
    vertices: Float32Array;
    indices: Uint16Array;
} {
    const vertices: number[] = [];
    const indices: number[] = [];
    const teeth = PACK_EDGE_TEETH;
    const toothDepth = PACK_H * PACK_EDGE_DEPTH_RATIO;

    const addSurface = (
        rows: number,
        cols: number,
        evalPoint: (iu: number, iv: number) => { x: number; y: number; z: number; u: number; v: number },
        flipWinding: boolean,
        sideId: number,
    ): void => {
        const baseIdx = vertices.length / 9;
        const pts: { x: number; y: number; z: number; u: number; v: number }[] = [];
        const norms: [number, number, number][] = [];

        for (let iv = 0; iv <= rows; iv++) {
            for (let iu = 0; iu <= cols; iu++) {
                pts.push(evalPoint(iu, iv));
                norms.push([0, 0, 0]);
            }
        }

        const stride = cols + 1;
        const tris: [number, number, number][] = [];
        for (let iv = 0; iv < rows; iv++) {
            for (let iu = 0; iu < cols; iu++) {
                const a = iv * stride + iu;
                const b = a + 1;
                const c = a + stride;
                const d = c + 1;
                if (!flipWinding) {
                    tris.push([a, c, b], [b, c, d]);
                } else {
                    tris.push([a, b, c], [b, d, c]);
                }
            }
        }

        for (const [i0, i1, i2] of tris) {
            const p0 = pts[i0];
            const p1 = pts[i1];
            const p2 = pts[i2];
            const e1x = p1.x - p0.x;
            const e1y = p1.y - p0.y;
            const e1z = p1.z - p0.z;
            const e2x = p2.x - p0.x;
            const e2y = p2.y - p0.y;
            const e2z = p2.z - p0.z;
            const nx = e1y * e2z - e1z * e2y;
            const ny = e1z * e2x - e1x * e2z;
            const nz = e1x * e2y - e1y * e2x;
            norms[i0][0] += nx;
            norms[i0][1] += ny;
            norms[i0][2] += nz;
            norms[i1][0] += nx;
            norms[i1][1] += ny;
            norms[i1][2] += nz;
            norms[i2][0] += nx;
            norms[i2][1] += ny;
            norms[i2][2] += nz;
            indices.push(baseIdx + i0, baseIdx + i1, baseIdx + i2);
        }

        for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            const n = norms[i];
            const len = Math.hypot(n[0], n[1], n[2]) || 1;
            vertices.push(p.x, p.y, p.z, n[0] / len, n[1] / len, n[2] / len, p.u, p.v, sideId);
        }
    };

    const evalPackFace = (iu: number, iv: number, signZ: 1 | -1) => {
        const u = iu / segU;
        const v = vStart + (vEnd - vStart) * (iv / segV);
        const x = (u - 0.5) * PACK_W;
        let y = (0.5 - v) * PACK_H;

        // Serrated sawtooth edge at top (v=0) and bottom (v=1)
        if (v < 0.001) {
            y += sawtoothOffset(u, teeth) * toothDepth;
        } else if (v > 0.999) {
            y -= sawtoothOffset(u, teeth) * toothDepth;
        }

        const z = signZ * pillowHalfThickness(u, v);
        // Back texture is mirrored horizontally so reading left-to-right works when flipped 180deg
        const texU = signZ > 0 ? u : 1 - u;
        return { x, y, z, u: texU, v };
    };

    // 1. Front foil surface (normal +Z)
    addSurface(segV, segU, (iu, iv) => evalPackFace(iu, iv, 1), false, 0);

    // 2. Back foil surface (normal -Z)
    addSurface(segV, segU, (iu, iv) => evalPackFace(iu, iv, -1), true, 1);

    // 3. Sealed left & right foil side edges
    const addSideWall = (uConst: number, flip: boolean) => {
        addSurface(
            segV,
            1,
            (iu, iv) => {
                const v = vStart + (vEnd - vStart) * (iv / segV);
                const x = (uConst - 0.5) * PACK_W;
                let y = (0.5 - v) * PACK_H;
                if (v < 0.001) y += sawtoothOffset(uConst, teeth) * toothDepth;
                else if (v > 0.999) y -= sawtoothOffset(uConst, teeth) * toothDepth;
                const z = (iu === 0 ? 1 : -1) * pillowHalfThickness(uConst, v);
                return { x, y, z, u: uConst, v };
            },
            flip,
            1,
        );
    };
    addSideWall(0, true);
    addSideWall(1, false);

    // 4. Back center spine fin / folded heat-seal flap (背貼りフラップ)
    const finVStart = Math.max(vStart, 0.09);
    const finVEnd = Math.min(vEnd, 0.91);
    if (finVEnd > finVStart + 0.005) {
        const finRows = Math.max(3, Math.round(segV * ((finVEnd - finVStart) / (vEnd - vStart))));
        const evalFin = (iu: number, iv: number, offsetZ: number) => {
            const frac = iu / 3; // 0 = center spine weld, 1 = outer folded edge of fin
            const v = finVStart + (finVEnd - finVStart) * (iv / finRows);
            // Folded slightly toward -X (which appears on the right when looking at the back)
            const uOnPack = 0.5 - frac * 0.095;
            const x = (uOnPack - 0.5) * PACK_W;
            const y = (0.5 - v) * PACK_H;
            const baseZ = -pillowHalfThickness(uOnPack, v);
            // Ridge rises sharply at center weld then folds flat against back surface
            const finLift = Math.sin(Math.min(1, frac * 1.15) * Math.PI * 0.5) * 0.017 + 0.004;
            const z = baseZ - finLift + offsetZ;
            const texU = 0.5 + (frac - 0.5) * 0.08;
            return { x, y, z, u: texU, v };
        };
        // Outer face of flap (facing away from pack -Z)
        addSurface(finRows, 3, (iu, iv) => evalFin(iu, iv, -0.002), false, 2);
        // Inner face of flap (visible at grazing angle)
        addSurface(finRows, 3, (iu, iv) => evalFin(iu, iv, 0.001), true, 2);
    }

    return {
        vertices: new Float32Array(vertices),
        indices: new Uint16Array(indices),
    };
}

function buildSlashQuadData(): { vertices: Float32Array; indices: Uint16Array } {
    const hw = 0.92;
    const hh = 0.095;
    // x, y, z, u, v
    const vertices = new Float32Array([
        -hw, Y_SPLIT + hh, 0.11, 0, 0,
        hw, Y_SPLIT + hh, 0.11, 1, 0,
        -hw, Y_SPLIT - hh, 0.11, 0, 1,
        hw, Y_SPLIT - hh, 0.11, 1, 1,
    ]);
    const indices = new Uint16Array([0, 2, 1, 1, 2, 3]);
    return { vertices, indices };
}

// ================= PROCEDURAL HIGH-RES PACK TEXTURES =================
function drawCrimpBand(ctx: CanvasRenderingContext2D, w: number, y: number, h: number): void {
    const base = ctx.createLinearGradient(0, y, 0, y + h);
    base.addColorStop(0, "#e2e8f0");
    base.addColorStop(0.45, "#94a3b8");
    base.addColorStop(0.55, "#f1f5f9");
    base.addColorStop(1, "#cbd5e1");
    ctx.fillStyle = base;
    ctx.fillRect(0, y, w, h);

    for (let x = 0; x < w; x += 6) {
        ctx.fillStyle = x % 12 === 0 ? "rgba(255,255,255,0.52)" : "rgba(15,23,42,0.2)";
        ctx.fillRect(x, y, 3, h);
    }
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillRect(0, y === 0 ? h - 3 : y, w, 3);
}

function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

function createFrontTextureCanvas(pack: PackMeta, mode: OpenMode): HTMLCanvasElement {
    const w = 512;
    const h = 820;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;

    // Pack palette per series
    const palettes: Record<string, [string, string, string]> = {
        pack01: ["#bae6fd", "#0284c7", "#0c1d4a"],
        pack02: ["#a7f3d0", "#0d9488", "#042f2e"],
        pack03: ["#818cf8", "#1e1b4b", "#030712"],
        pack04: ["#fda4af", "#0ea5e9", "#075985"],
        pack05: ["#fef08a", "#dc2626", "#0f172a"],
    };
    const [c0, c1, c2] = palettes[pack.packId] ?? palettes.pack01;

    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.34, 24, w * 0.5, h * 0.42, h * 0.68);
    bgGrad.addColorStop(0, c0);
    bgGrad.addColorStop(0.46, c1);
    bgGrad.addColorStop(1, c2);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Diagonal light shafts
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.13)";
    ctx.beginPath();
    ctx.moveTo(w * 0.1, 0);
    ctx.lineTo(w * 0.36, 0);
    ctx.lineTo(w * 0.68, h);
    ctx.lineTo(w * 0.32, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(186,230,253,0.14)";
    ctx.beginPath();
    ctx.moveTo(w * 0.54, 0);
    ctx.lineTo(w * 0.78, 0);
    ctx.lineTo(w * 0.98, h);
    ctx.lineTo(w * 0.76, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Central emblem aura ring
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.42)";
    ctx.lineWidth = 5;
    ctx.fillStyle = "rgba(255,255,255,0.09)";
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.46, 174, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = pack.accent;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.46, 152, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Stylized Hero Fish Artwork matching packArtwork.ts
    ctx.save();
    ctx.translate(w * 0.5, h * 0.46);
    if (pack.packId === "pack03") {
        // Deep-sea glowing squid
        const fg = ctx.createLinearGradient(-80, -140, 80, 140);
        fg.addColorStop(0, "#f0abfc");
        fg.addColorStop(0.5, "#6366f1");
        fg.addColorStop(1, "#38bdf8");
        ctx.fillStyle = fg;
        ctx.strokeStyle = "#090d26";
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(0, -165);
        ctx.bezierCurveTo(95, -105, 102, 22, 0, 85);
        ctx.bezierCurveTo(-102, 22, -95, -105, 0, -165);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = "#c4b5fd";
        ctx.lineWidth = 11;
        ctx.lineCap = "round";
        for (const [sx, cx, ex] of [[-42, -92, -126], [-16, -42, -62], [16, 42, 62], [42, 92, 126]]) {
            ctx.beginPath();
            ctx.moveTo(sx, 62);
            ctx.quadraticCurveTo(cx, 138, ex, 200);
            ctx.stroke();
        }
        for (const ex of [-30, 30]) {
            ctx.fillStyle = "#fef08a";
            ctx.beginPath();
            ctx.arc(ex, -8, 17, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#090d26";
            ctx.beginPath();
            ctx.arc(ex, -8, 7, 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (pack.packId === "pack05") {
        // Shield + armored fish
        ctx.fillStyle = "rgba(15,23,42,0.48)";
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(0, -165);
        ctx.lineTo(154, -84);
        ctx.lineTo(126, 112);
        ctx.lineTo(0, 185);
        ctx.lineTo(-126, 112);
        ctx.lineTo(-154, -84);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        const fg = ctx.createLinearGradient(-150, -80, 150, 90);
        fg.addColorStop(0, "#fef08a");
        fg.addColorStop(0.5, "#f97316");
        fg.addColorStop(1, "#7f1d1d");
        ctx.fillStyle = fg;
        ctx.strokeStyle = "#1e293b";
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(-162, 18);
        ctx.bezierCurveTo(-82, -112, 102, -104, 174, -8);
        ctx.lineTo(116, 16);
        ctx.lineTo(160, 56);
        ctx.bezierCurveTo(88, 102, -82, 102, -162, 18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.moveTo(-36, -68);
        ctx.lineTo(14, -150);
        ctx.lineTo(42, -68);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.arc(102, -24, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(106, -24, 7, 0, Math.PI * 2);
        ctx.fill();
    } else {
        // Marlin / River Trout / Whale Shark
        const fg = ctx.createLinearGradient(-160, -100, 160, 100);
        if (pack.packId === "pack02") {
            fg.addColorStop(0, "#ffffff");
            fg.addColorStop(0.45, "#6ee7b7");
            fg.addColorStop(1, "#047857");
        } else if (pack.packId === "pack04") {
            fg.addColorStop(0, "#e0f2fe");
            fg.addColorStop(0.5, "#38bdf8");
            fg.addColorStop(1, "#0369a1");
        } else {
            fg.addColorStop(0, "#ffffff");
            fg.addColorStop(0.45, "#7cf3ff");
            fg.addColorStop(1, "#1d4ed8");
        }
        ctx.fillStyle = fg;
        ctx.strokeStyle = "#082f49";
        ctx.lineWidth = 7;

        // Tail fin
        ctx.beginPath();
        ctx.moveTo(-148, 22);
        ctx.lineTo(-212, -48);
        ctx.lineTo(-182, 22);
        ctx.lineTo(-208, 92);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Dorsal fin
        ctx.beginPath();
        ctx.moveTo(-48, -68);
        ctx.bezierCurveTo(-12, -162, 62, -156, 78, -66);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Body
        ctx.beginPath();
        ctx.moveTo(-162, 26);
        ctx.bezierCurveTo(-92, -104, 76, -112, 160, -24);
        if (pack.packId === "pack01") {
            ctx.lineTo(222, -42);
            ctx.lineTo(156, 4);
        }
        ctx.bezierCurveTo(92, 92, -74, 104, -162, 26);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Spots for pack04 whale shark
        if (pack.packId === "pack04") {
            ctx.fillStyle = "#ffffff";
            for (const [sx, sy, sr] of [[-22, -32, 9], [16, -42, 8], [44, -12, 9], [-4, 12, 7]]) {
                ctx.beginPath();
                ctx.arc(sx, sy, sr, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Eye
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(106, -24, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#082f49";
        ctx.beginPath();
        ctx.arc(110, -24, 7.5, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();

    // Subtle tear perforation hint line at 18% height
    const seamY = Math.round(h * SEAM_V);
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.36)";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(0, seamY);
    ctx.lineTo(w, seamY);
    ctx.stroke();
    ctx.restore();

    // Top & Bottom Metallic Crimp Bars
    const crimpH = Math.round(h * 0.095);
    drawCrimpBand(ctx, w, 0, crimpH);
    drawCrimpBand(ctx, w, h - crimpH, crimpH);

    // Top brand strip inside top cap area
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = "900 18px 'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("RHYTHM FISHING  •  TCG", w * 0.5, crimpH + (seamY - crimpH) * 0.5);
    ctx.restore();

    // Habitat pill badge below tear seam
    const habitatText = HABITAT_LABELS[pack.habitat];
    ctx.save();
    ctx.font = "900 22px 'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif";
    const pillW = Math.max(118, ctx.measureText(habitatText).width + 46);
    const pillH = 38;
    const pillX = (w - pillW) * 0.5;
    const pillY = seamY + 24;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 19);
    ctx.fillStyle = "rgba(6,18,40,0.78)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = "#f0f9ff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(habitatText, w * 0.5, pillY + pillH * 0.5 + 1);
    ctx.restore();

    // Bottom Title Plate
    const plateX = 34;
    const plateW = w - 68;
    const plateH = 114;
    const plateY = h - crimpH - plateH - 28;
    ctx.save();
    drawRoundedRect(ctx, plateX, plateY, plateW, plateH, 18);
    const plateGrad = ctx.createLinearGradient(0, plateY, 0, plateY + plateH);
    plateGrad.addColorStop(0, "rgba(6, 18, 40, 0.90)");
    plateGrad.addColorStop(1, "rgba(15, 23, 42, 0.95)");
    ctx.fillStyle = plateGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.72)";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 34px 'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(pack.packName, w * 0.5, plateY + 42);

    ctx.fillStyle = "#bae6fd";
    ctx.font = "800 20px 'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif";
    const subLabel = mode === "ten"
        ? `${TEN_PULL_PACK_COUNT} PACKS / ${TEN_PULL_CARD_COUNT} CARDS`
        : `${CARDS_PER_PACK} CARDS  •  BOOSTER PACK`;
    ctx.fillText(subLabel, w * 0.5, plateY + 84);
    ctx.restore();

    // Side metallic edge border framing
    ctx.save();
    const edgeL = ctx.createLinearGradient(0, 0, 26, 0);
    edgeL.addColorStop(0, "rgba(255,255,255,0.45)");
    edgeL.addColorStop(0.5, "rgba(0,0,0,0.25)");
    edgeL.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = edgeL;
    ctx.fillRect(0, crimpH, 26, h - crimpH * 2);

    const edgeR = ctx.createLinearGradient(w, 0, w - 26, 0);
    edgeR.addColorStop(0, "rgba(255,255,255,0.45)");
    edgeR.addColorStop(0.5, "rgba(0,0,0,0.25)");
    edgeR.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = edgeR;
    ctx.fillRect(w - 26, crimpH, 26, h - crimpH * 2);
    ctx.restore();

    return canvas;
}

function createBackTextureCanvas(pack: PackMeta): HTMLCanvasElement {
    const w = 512;
    const h = 820;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;

    // Authentic brushed silver foil back base
    const baseGrad = ctx.createLinearGradient(0, 0, w, h);
    baseGrad.addColorStop(0, "#e2e8f0");
    baseGrad.addColorStop(0.28, "#cbd5e1");
    baseGrad.addColorStop(0.52, "#f1f5f9");
    baseGrad.addColorStop(0.76, "#94a3b8");
    baseGrad.addColorStop(1, "#cbd5e1");
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle colored series accent top band
    const crimpH = Math.round(h * 0.095);
    const headerGrad = ctx.createLinearGradient(0, crimpH, w, crimpH + 110);
    headerGrad.addColorStop(0, "#0f172a");
    headerGrad.addColorStop(0.55, "#1e3a8a");
    headerGrad.addColorStop(1, "#0f172a");
    ctx.fillStyle = headerGrad;
    ctx.fillRect(0, crimpH, w, 108);

    ctx.fillStyle = pack.accent;
    ctx.fillRect(0, crimpH + 105, w, 4);

    // Center spine flap subtle metallic seam shadow across the entire back
    const spineX = w * 0.5;
    const spineGrad = ctx.createLinearGradient(spineX - 36, 0, spineX + 52, 0);
    spineGrad.addColorStop(0, "rgba(15,23,42,0.0)");
    spineGrad.addColorStop(0.32, "rgba(15,23,42,0.18)");
    spineGrad.addColorStop(0.45, "rgba(255,255,255,0.52)");
    spineGrad.addColorStop(0.68, "rgba(226,232,240,0.34)");
    spineGrad.addColorStop(0.84, "rgba(15,23,42,0.22)");
    spineGrad.addColorStop(1, "rgba(15,23,42,0.0)");
    ctx.fillStyle = spineGrad;
    ctx.fillRect(spineX - 36, crimpH, 88, h - crimpH * 2);

    // Series Header Text
    const packNum = pack.packId.replace(/\D/g, "") || "01";
    ctx.save();
    ctx.fillStyle = "#7dd3fc";
    ctx.font = "900 15px 'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("RHYTHM FISHING TRADING CARD GAME", 26, crimpH + 34);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 28px 'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif";
    ctx.fillText(pack.packName, 26, crimpH + 74);

    // Pack Code Badge on right
    drawRoundedRect(ctx, w - 112, crimpH + 42, 86, 38, 8);
    ctx.fillStyle = "rgba(255,255,255,0.15)";
    ctx.fill();
    ctx.strokeStyle = pack.accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 18px monospace";
    ctx.textAlign = "center";
    ctx.fillText(`RF-${packNum}`, w - 69, crimpH + 67);
    ctx.restore();

    // Spec Box: 1パック3枚入り + Rarity Legend
    const specY = crimpH + 128;
    ctx.save();
    drawRoundedRect(ctx, 24, specY, w - 48, 134, 12);
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    ctx.fill();
    ctx.strokeStyle = "rgba(15,23,42,0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.font = "900 22px 'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`1パック ${CARDS_PER_PACK}枚入り（ランダム封入）`, 40, specY + 34);

    ctx.fillStyle = "#334155";
    ctx.font = "700 14px 'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif";
    ctx.fillText(`※${CARDS_PER_PACK}枚目の確定枠は R 以上が必ず出現します。`, 40, specY + 60);

    // Rarity legend pills
    const rarities: { code: string; name: string; color: string; bg: string }[] = [
        { code: "C", name: "コモン", color: "#0369a1", bg: "#e0f2fe" },
        { code: "R", name: "レア", color: "#047857", bg: "#d1fae5" },
        { code: "SR", name: "Sレア", color: "#b45309", bg: "#fef3c7" },
        { code: "?R", name: "シークレット", color: "#7e22ce", bg: "#f3e8ff" },
    ];
    const pillGap = 8;
    const pillW = (w - 48 - 32 - pillGap * 3) / 4;
    rarities.forEach((r, idx) => {
        const px = 40 + idx * (pillW + pillGap);
        const py = specY + 78;
        drawRoundedRect(ctx, px, py, pillW, 42, 8);
        ctx.fillStyle = r.bg;
        ctx.fill();
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.fillStyle = r.color;
        ctx.textAlign = "center";
        ctx.font = "900 16px sans-serif";
        ctx.fillText(r.code, px + pillW * 0.5, py + 18);
        ctx.font = "800 11px 'Hiragino Kaku Gothic ProN', sans-serif";
        ctx.fillText(r.name, px + pillW * 0.5, py + 34);
    });
    ctx.restore();

    // Caution / Notice Box (ご注意欄)
    const noteY = specY + 150;
    ctx.save();
    drawRoundedRect(ctx, 24, noteY, w - 48, 198, 12);
    ctx.fillStyle = "rgba(15, 23, 42, 0.84)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#fde047";
    ctx.font = "900 16px 'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("▲ ご 注 意 ▲", w * 0.5, noteY + 28);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 13px 'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif";
    ctx.textAlign = "left";
    const noticeLines = [
        `・本パックには全収録カードの中からランダムで${CARDS_PER_PACK}枚封入されています。`,
        "・製品の特性上、同じカードが重複して出現する場合があります。",
        "・重複取得した魚カードはレベルが上昇し、水槽バフが強化されます。",
        "・確定パック（R / SR / ?R確定）は最終枠の排出レアリティを保証します。",
        "・パッケージのイラストと実際のカードは多少異なる場合があります。",
        "・開封後は水族館に配置して音ゲーのスコアアップに活用しよう！",
    ];
    noticeLines.forEach((line, i) => {
        ctx.fillText(line, 38, noteY + 56 + i * 23);
    });
    ctx.restore();

    // Bottom Section: JAN Barcode (left) & プラマーク + Metadata (right)
    const botY = noteY + 216;

    // JAN Barcode white label
    ctx.save();
    const bcX = 26;
    const bcY = botY;
    const bcW = 248;
    const bcH = 122;
    drawRoundedRect(ctx, bcX, bcY, bcW, bcH, 8);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const codeStr = `4 521329 0010${packNum}`;
    // Deterministic crisp JAN-13 bar pattern
    let seed = 1337 + Number(packNum) * 97;
    const barsX = bcX + 20;
    const barsW = bcW - 40;
    const barsTop = bcY + 12;
    const barsH = 74;
    ctx.fillStyle = "#0f172a";
    // Start guard
    ctx.fillRect(barsX, barsTop, 3, barsH + 8);
    ctx.fillRect(barsX + 6, barsTop, 3, barsH + 8);
    let cursor = barsX + 12;
    const midX = barsX + barsW * 0.5;
    while (cursor < barsX + barsW - 14) {
        if (Math.abs(cursor - midX) < 5) {
            ctx.fillRect(midX - 3, barsTop, 2.5, barsH + 8);
            ctx.fillRect(midX + 2, barsTop, 2.5, barsH + 8);
            cursor = midX + 8;
            continue;
        }
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const barW = 2 + (seed % 4);
        const gapW = 2 + ((seed >>> 3) % 3);
        ctx.fillRect(cursor, barsTop, barW, barsH);
        cursor += barW + gapW;
    }
    // End guard
    ctx.fillRect(barsX + barsW - 9, barsTop, 3, barsH + 8);
    ctx.fillRect(barsX + barsW - 3, barsTop, 3, barsH + 8);

    ctx.fillStyle = "#0f172a";
    ctx.font = "700 18px monospace";
    ctx.textAlign = "center";
    ctx.fillText(codeStr, bcX + bcW * 0.5, bcY + bcH - 12);
    ctx.restore();

    // Right: プラマーク (Plastic Recycling Mark) + Origin/Copyright
    ctx.save();
    const pmX = 294;
    const pmY = botY;
    const pmW = w - pmX - 26;
    const pmH = 122;
    drawRoundedRect(ctx, pmX, pmY, pmW, pmH, 8);
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    ctx.fill();
    ctx.strokeStyle = "rgba(15,23,42,0.35)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // プラ icon box
    const iconX = pmX + 16;
    const iconY = pmY + 14;
    const iconSize = 54;
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 3.2;
    drawRoundedRect(ctx, iconX, iconY, iconSize, iconSize, 10);
    ctx.stroke();
    // Small recycling arrow notches on top & bottom border
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.moveTo(iconX + iconSize - 6, iconY - 4);
    ctx.lineTo(iconX + iconSize + 5, iconY + 4);
    ctx.lineTo(iconX + iconSize - 6, iconY + 10);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(iconX + 6, iconY + iconSize + 4);
    ctx.lineTo(iconX - 5, iconY + iconSize - 4);
    ctx.lineTo(iconX + 6, iconY + iconSize - 10);
    ctx.closePath();
    ctx.fill();

    ctx.font = "900 22px 'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("プラ", iconX + iconSize * 0.5, iconY + iconSize * 0.5 + 1);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#1e293b";
    ctx.font = "800 13px 'Hiragino Kaku Gothic ProN', sans-serif";
    ctx.fillText("外装：PP, PET", iconX + iconSize + 12, iconY + 24);
    ctx.font = "700 12px 'Hiragino Kaku Gothic ProN', sans-serif";
    ctx.fillText(`対象：${HABITAT_LABELS[pack.habitat]}エリア`, iconX + iconSize + 12, iconY + 46);

    ctx.fillStyle = "#334155";
    ctx.font = "800 12px sans-serif";
    ctx.fillText("AQUA NOTE / RHYTHM FISHING", pmX + 14, pmY + 92);
    ctx.font = "700 11px sans-serif";
    ctx.fillStyle = "#475569";
    ctx.fillText("NOT FOR SALE • IN-GAME ITEM", pmX + 14, pmY + 110);
    ctx.restore();

    // Top & Bottom Metallic Crimp Bars
    drawCrimpBand(ctx, w, 0, crimpH);
    drawCrimpBand(ctx, w, h - crimpH, crimpH);

    return canvas;
}

// ================= WEBGL SHADERS =================
const PACK_VERT_SRC = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec2 aUv;
attribute float aSide;

uniform mat4 uModel;
uniform mat4 uViewProj;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec2 vUv;
varying float vSide;

void main() {
    vec4 worldPos = uModel * vec4(aPos, 1.0);
    vWorldPos = worldPos.xyz;
    vNormal = normalize(mat3(uModel) * aNormal);
    vUv = aUv;
    vSide = aSide;
    gl_Position = uViewProj * worldPos;
}
`;

const PACK_FRAG_SRC = `
precision mediump float;

uniform sampler2D uFrontTex;
uniform sampler2D uBackTex;
uniform vec3 uCamPos;
uniform float uAlpha;
uniform float uSlitProgress;
uniform float uSlitDir;
uniform float uSlashFlash;
uniform vec3 uFlashColor;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec2 vUv;
varying float vSide;

void main() {
    vec4 texCol = vSide < 0.5 ? texture2D(uFrontTex, vUv) : texture2D(uBackTex, vUv);
    vec3 N = normalize(vNormal);
    if (!gl_FrontFacing) N = -N;

    // Fine vertical metallic crimp ridges on top & bottom sealed bands
    bool isCrimp = (vUv.y < 0.095 || vUv.y > 0.905);
    if (isCrimp) {
        float ridge = sin(vUv.x * 265.0);
        N = normalize(N + vec3(ridge * 0.26, 0.0, 0.0));
    }

    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 L1 = normalize(vec3(0.42, 0.68, 0.88));
    vec3 L2 = normalize(vec3(-0.78, 0.22, 0.45));
    vec3 L3 = normalize(vec3(0.05, -0.55, -0.82));

    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0);
    float diff3 = max(dot(N, L3), 0.0);

    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);
    vec3 H3 = normalize(L3 + V);

    // Anisotropic-feeling dual-lobe metallic foil specular
    float specTight = pow(max(dot(N, H1), 0.0), isCrimp ? 42.0 : 28.0);
    float specBroad = pow(max(dot(N, H1), 0.0), 6.0);
    float specRim = pow(max(dot(N, H2), 0.0), 14.0);
    float specBack = pow(max(dot(N, H3), 0.0), 18.0);

    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.6);

    // Traveling aluminum foil sheen across pillow curvature
    float sheenPhase = dot(N, vec3(0.65, 0.22, 0.72)) * 3.2;
    float foilBand = smoothstep(0.58, 0.98, abs(sin(sheenPhase)));

    // Subtle iridescent foil tint at grazing angles
    vec3 irid = 0.5 + 0.5 * cos(6.28318 * (fresnel * 0.65 + vUv.y * 0.35 + vec3(0.0, 0.33, 0.67)));

    float ambient = 0.44;
    vec3 lit = texCol.rgb * (ambient + diff1 * 0.62 + diff2 * 0.24 + diff3 * 0.24);
    float metallicBoost = (vSide > 0.5 || isCrimp) ? 1.25 : 0.92;
    lit += vec3(1.0, 0.99, 0.96) * (specTight * 0.55 + specBroad * 0.16) * metallicBoost;
    lit += vec3(0.68, 0.93, 1.0) * (specRim * 0.30 + fresnel * 0.32);
    lit += vec3(0.92, 0.96, 1.0) * (specBack * 0.24 + foilBand * 0.12 * metallicBoost);
    lit += irid * fresnel * (vSide > 1.5 ? 0.18 : 0.11);

    // Subtle back-flap metallic seam highlight
    if (vSide > 1.5) {
        lit = mix(lit, lit * 1.12 + vec3(0.06, 0.08, 0.11), 0.35);
    }

    // Live tear seam glow along v = 0.18
    float distToSeam = abs(vUv.y - 0.18);
    if (uSlitProgress > 0.005 && vSide < 0.5 && distToSeam < 0.032) {
        float uDir = uSlitDir > 0.0 ? vUv.x : (1.0 - vUv.x);
        if (uDir <= uSlitProgress + 0.02) {
            float glow = exp(-distToSeam * 110.0) * (0.45 + 0.55 * uSlitProgress);
            lit += vec3(0.65, 0.95, 1.0) * glow * 1.3;
        }
    }

    // Bright slash flash across seam on snap / cascade cut
    if (uSlashFlash > 0.005 && distToSeam < 0.065) {
        float flashGlow = exp(-distToSeam * 65.0) * uSlashFlash;
        lit += mix(uFlashColor, vec3(1.0), 0.55) * flashGlow * 1.8;
    }

    gl_FragColor = vec4(lit, texCol.a * uAlpha);
}
`;

const SLASH_VERT_SRC = `
attribute vec3 aPos;
attribute vec2 aUv;

uniform mat4 uModel;
uniform mat4 uViewProj;

varying vec2 vUv;

void main() {
    vUv = aUv;
    gl_Position = uViewProj * uModel * vec4(aPos, 1.0);
}
`;

const SLASH_FRAG_SRC = `
precision mediump float;

uniform float uIntensity;
uniform vec3 uColor;

varying vec2 vUv;

void main() {
    float dy = abs(vUv.y - 0.5) * 2.0;
    float dx = abs(vUv.x - 0.5) * 2.0;
    float core = exp(-dy * dy * 28.0) * smoothstep(1.0, 0.15, dx);
    float halo = exp(-dy * dy * 4.5) * smoothstep(1.0, 0.0, dx);
    vec3 col = mix(uColor, vec3(1.0, 1.0, 1.0), clamp(core * 1.25, 0.0, 1.0));
    float alpha = (core * 1.15 + halo * 0.65) * uIntensity;
    gl_FragColor = vec4(col * alpha, alpha);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
    }
    return shader;
}

function createProgram(gl: WebGLRenderingContext, vertSrc: string, fragSrc: string): WebGLProgram | null {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        return null;
    }
    const prog = gl.createProgram();
    if (!prog) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        return null;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.deleteProgram(prog);
        return null;
    }
    return prog;
}

function uploadMesh(gl: WebGLRenderingContext, vertices: Float32Array, indices: Uint16Array): MeshBuffers | null {
    const vbo = gl.createBuffer();
    const ibo = gl.createBuffer();
    if (!vbo || !ibo) return null;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    return { vbo, ibo, indexCount: indices.length };
}

function uploadTexture(
    gl: WebGLRenderingContext,
    tex: WebGLTexture,
    source: HTMLCanvasElement | HTMLImageElement,
): void {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
}

// ================= MAIN CONTROLLER FACTORY =================
export function createPack3dRenderer(canvas: HTMLCanvasElement): Pack3dController | null {
    const gl = canvas.getContext("webgl", {
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        powerPreference: "high-performance",
    });
    if (!gl) return null;

    const packProg = createProgram(gl, PACK_VERT_SRC, PACK_FRAG_SRC);
    const slashProg = createProgram(gl, SLASH_VERT_SRC, SLASH_FRAG_SRC);
    if (!packProg || !slashProg) {
        if (packProg) gl.deleteProgram(packProg);
        if (slashProg) gl.deleteProgram(slashProg);
        return null;
    }

    const capGeom = buildPackPieceData(0, SEAM_V, 48, 8);
    const bodyGeom = buildPackPieceData(SEAM_V, 1, 48, 22);
    const slashGeom = buildSlashQuadData();

    const capMesh = uploadMesh(gl, capGeom.vertices, capGeom.indices);
    const bodyMesh = uploadMesh(gl, bodyGeom.vertices, bodyGeom.indices);
    const slashMesh = uploadMesh(gl, slashGeom.vertices, slashGeom.indices);
    const frontTex = gl.createTexture();
    const backTex = gl.createTexture();

    if (!capMesh || !bodyMesh || !slashMesh || !frontTex || !backTex) {
        return null;
    }

    const packLoc = {
        aPos: gl.getAttribLocation(packProg, "aPos"),
        aNormal: gl.getAttribLocation(packProg, "aNormal"),
        aUv: gl.getAttribLocation(packProg, "aUv"),
        aSide: gl.getAttribLocation(packProg, "aSide"),
        uModel: gl.getUniformLocation(packProg, "uModel"),
        uViewProj: gl.getUniformLocation(packProg, "uViewProj"),
        uFrontTex: gl.getUniformLocation(packProg, "uFrontTex"),
        uBackTex: gl.getUniformLocation(packProg, "uBackTex"),
        uCamPos: gl.getUniformLocation(packProg, "uCamPos"),
        uAlpha: gl.getUniformLocation(packProg, "uAlpha"),
        uSlitProgress: gl.getUniformLocation(packProg, "uSlitProgress"),
        uSlitDir: gl.getUniformLocation(packProg, "uSlitDir"),
        uSlashFlash: gl.getUniformLocation(packProg, "uSlashFlash"),
        uFlashColor: gl.getUniformLocation(packProg, "uFlashColor"),
    };

    const slashLoc = {
        aPos: gl.getAttribLocation(slashProg, "aPos"),
        aUv: gl.getAttribLocation(slashProg, "aUv"),
        uModel: gl.getUniformLocation(slashProg, "uModel"),
        uViewProj: gl.getUniformLocation(slashProg, "uViewProj"),
        uIntensity: gl.getUniformLocation(slashProg, "uIntensity"),
        uColor: gl.getUniformLocation(slashProg, "uColor"),
    };

    let packCount = 1;
    let packSlots: PackSlotAnim[] = [];
    let rotY = 0;
    let rotX = 0;
    let rotZ = 0;
    let slitProgress = 0;
    let slitDir: "ltr" | "rtl" = "ltr";
    let bodyDropping = false;
    let bodyDropTime = 0;
    let camState: Pack3dCameraState = { zoom: 1.34, panY: -0.24, yaw: 0, pitch: 0 };
    let lastCamPos: [number, number, number] = [0, 0, BASE_CAM_DIST];
    let disposed = false;
    let frontTextureRequest = 0;

    function resetSlots(count: number): void {
        packCount = count;
        packSlots = Array.from({ length: count }, () => ({
            capDetached: false,
            capTime: 0,
            capDir: 1,
            slashFlash: 0,
            flashColor: [0.49, 0.83, 0.99],
        }));
    }
    resetSlots(1);

    function computeCameraMatrices(aspect: number): { viewProj: Float32Array; camPos: [number, number, number] } {
        const dist = BASE_CAM_DIST / Math.max(0.35, camState.zoom);
        const centerZ = packCount > 1 ? -((packCount - 1) * STACK_SPACING_Z) * 0.42 : 0;
        // Blend pivot between pack 0 (when yaw ~ 0) and stack midpoint (when yaw is oblique)
        const obliqueBlend = Math.min(1, Math.abs(camState.yaw) / 0.35);
        const targetZ = centerZ * obliqueBlend;
        const targetY = -camState.panY;

        const eyeX = Math.sin(camState.yaw) * Math.cos(camState.pitch) * dist;
        const eyeY = targetY + Math.sin(camState.pitch) * dist;
        const eyeZ = targetZ + Math.cos(camState.yaw) * Math.cos(camState.pitch) * dist;

        const proj = mat4Perspective(FOV_RAD, aspect, 0.1, 30);
        const view = mat4LookAt(eyeX, eyeY, eyeZ, 0, targetY, targetZ);
        return {
            viewProj: mat4Multiply(proj, view),
            camPos: [eyeX, eyeY, eyeZ],
        };
    }

    function computePackBaseModel(packIndex: number): Float32Array {
        const pivotZ = packCount > 1 ? -((packCount - 1) * STACK_SPACING_Z) * 0.5 : 0;
        const localZ = -packIndex * STACK_SPACING_Z - pivotZ;

        // Rotate entire pack (or 10-pack stack) smoothly around its center of mass
        const toPivot = mat4Translate(0, 0, pivotZ);
        const rY = mat4RotateY(rotY);
        const rX = mat4RotateX(rotX);
        const rZ = mat4RotateZ(rotZ);
        const offset = mat4Translate(0, 0, localZ);

        let m = mat4Multiply(toPivot, rY);
        m = mat4Multiply(m, rX);
        m = mat4Multiply(m, rZ);
        m = mat4Multiply(m, offset);

        if (bodyDropping) {
            const t = Math.min(1, bodyDropTime / 0.56);
            const ease = t * t * (2.2 - 1.2 * t);
            m = mat4Multiply(mat4Translate(0, -ease * 1.45, 0), m);
        }
        return m;
    }

    function computeCapModel(packIndex: number, slot: PackSlotAnim): { model: Float32Array; alpha: number } {
        const base = computePackBaseModel(packIndex);
        if (!slot.capDetached) {
            const bodyAlpha = bodyDropping ? Math.max(0, 1 - bodyDropTime / 0.45) : 1;
            return { model: base, alpha: bodyAlpha };
        }
        const t = Math.min(1, slot.capTime / 0.56);
        const easeOut = 1 - Math.pow(1 - t, 2.4);
        const tx = slot.capDir * (0.14 * t + 0.92 * easeOut);
        const ty = 0.48 * easeOut + 1.05 * t * t;
        const tz = 0.26 * easeOut;
        const rz = -slot.capDir * (0.95 * easeOut);
        const rx = -0.75 * easeOut;
        const s = 1 - 0.14 * t;

        // Pivot cap rotation around seam height
        let capM = mat4Multiply(base, mat4Translate(tx, ty + Y_SPLIT, tz));
        capM = mat4Multiply(capM, mat4RotateZ(rz));
        capM = mat4Multiply(capM, mat4RotateX(rx));
        capM = mat4Multiply(capM, mat4Scale(s, s, s));
        capM = mat4Multiply(capM, mat4Translate(0, -Y_SPLIT, 0));

        const alpha = t < 0.25 ? 1 : Math.max(0, 1 - (t - 0.25) / 0.75);
        return { model: capM, alpha };
    }

    function bindPackMesh(mesh: MeshBuffers): void {
        const stride = 9 * 4;
        gl!.bindBuffer(gl!.ARRAY_BUFFER, mesh.vbo);
        gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, mesh.ibo);
        if (packLoc.aPos >= 0) {
            gl!.enableVertexAttribArray(packLoc.aPos);
            gl!.vertexAttribPointer(packLoc.aPos, 3, gl!.FLOAT, false, stride, 0);
        }
        if (packLoc.aNormal >= 0) {
            gl!.enableVertexAttribArray(packLoc.aNormal);
            gl!.vertexAttribPointer(packLoc.aNormal, 3, gl!.FLOAT, false, stride, 3 * 4);
        }
        if (packLoc.aUv >= 0) {
            gl!.enableVertexAttribArray(packLoc.aUv);
            gl!.vertexAttribPointer(packLoc.aUv, 2, gl!.FLOAT, false, stride, 6 * 4);
        }
        if (packLoc.aSide >= 0) {
            gl!.enableVertexAttribArray(packLoc.aSide);
            gl!.vertexAttribPointer(packLoc.aSide, 1, gl!.FLOAT, false, stride, 8 * 4);
        }
    }

    function unbindPackAttribs(): void {
        if (packLoc.aPos >= 0) gl!.disableVertexAttribArray(packLoc.aPos);
        if (packLoc.aNormal >= 0) gl!.disableVertexAttribArray(packLoc.aNormal);
        if (packLoc.aUv >= 0) gl!.disableVertexAttribArray(packLoc.aUv);
        if (packLoc.aSide >= 0) gl!.disableVertexAttribArray(packLoc.aSide);
    }

    function resizeIfNeeded(): boolean {
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (w <= 0 || h <= 0) return false;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const tw = Math.round(w * dpr);
        const th = Math.round(h * dpr);
        if (canvas.width !== tw || canvas.height !== th) {
            canvas.width = tw;
            canvas.height = th;
        }
        gl!.viewport(0, 0, tw, th);
        return true;
    }

    return {
        setPack(pack: PackMeta, mode: OpenMode): void {
            if (disposed) return;
            const request = ++frontTextureRequest;
            const frontCanvas = createFrontTextureCanvas(pack, mode);
            const backCanvas = createBackTextureCanvas(pack);
            uploadTexture(gl, frontTex, frontCanvas);
            uploadTexture(gl, backTex, backCanvas);

            const coverUrl = getPackCoverUrl(pack.packId);
            if (coverUrl) {
                const cover = new Image();
                cover.onload = () => {
                    if (disposed || request !== frontTextureRequest) return;
                    uploadTexture(gl, frontTex, cover);
                };
                cover.src = coverUrl;
            }

            resetSlots(mode === "ten" ? TEN_PULL_PACK_COUNT : 1);
            slitProgress = 0;
            slitDir = "ltr";
            bodyDropping = false;
            bodyDropTime = 0;
        },

        setRotation(angleY: number, tiltX = 0, tiltZ = 0): void {
            rotY = angleY;
            rotX = tiltX;
            rotZ = tiltZ;
        },

        setCamera(cam: Pack3dCameraState): void {
            camState = { ...cam };
        },

        setSlitProgress(progress: number, dir: "ltr" | "rtl"): void {
            slitProgress = Math.max(0, Math.min(1, progress));
            slitDir = dir;
        },

        detachPackCap(packIndex: number, dir: "ltr" | "rtl", flashTier = 1): void {
            const slot = packSlots[packIndex];
            if (!slot) return;
            slot.capDetached = true;
            slot.capTime = 0;
            slot.capDir = dir === "rtl" ? -1 : 1;
            slot.slashFlash = 1.0;
            slot.flashColor = flashTier >= 4
                ? [0.94, 0.67, 0.99]
                : flashTier >= 3
                ? [0.99, 0.85, 0.32]
                : [0.49, 0.86, 1.0];
        },

        dropPackBody(): void {
            bodyDropping = true;
            bodyDropTime = 0;
        },

        render(dt: number): void {
            if (disposed) return;
            if (!resizeIfNeeded()) return;

            const safeDt = Math.min(Math.max(dt, 0), 0.05);
            if (bodyDropping) bodyDropTime += safeDt;
            for (const slot of packSlots) {
                if (slot.capDetached) slot.capTime += safeDt;
                if (slot.slashFlash > 0) {
                    slot.slashFlash = Math.max(0, slot.slashFlash - safeDt * 2.8);
                }
            }

            const aspect = canvas.width / Math.max(1, canvas.height);
            const { viewProj, camPos } = computeCameraMatrices(aspect);
            lastCamPos = camPos;

            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LEQUAL);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

            const bodyAlpha = bodyDropping ? Math.max(0, 1 - bodyDropTime / 0.45) : 1;

            // Pass 1: Opaque / Semi-opaque pack bodies + attached caps
            gl.useProgram(packProg);
            gl.uniformMatrix4fv(packLoc.uViewProj, false, viewProj);
            gl.uniform3fv(packLoc.uCamPos, lastCamPos);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, frontTex);
            gl.uniform1i(packLoc.uFrontTex, 0);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, backTex);
            gl.uniform1i(packLoc.uBackTex, 1);

            if (bodyAlpha > 0.01) {
                gl.depthMask(bodyAlpha > 0.95);
                bindPackMesh(bodyMesh);
                for (let i = packCount - 1; i >= 0; i--) {
                    const slot = packSlots[i];
                    const model = computePackBaseModel(i);
                    gl.uniformMatrix4fv(packLoc.uModel, false, model);
                    gl.uniform1f(packLoc.uAlpha, bodyAlpha);
                    gl.uniform1f(packLoc.uSlitProgress, i === 0 ? slitProgress : 0);
                    gl.uniform1f(packLoc.uSlitDir, slitDir === "ltr" ? 1 : -1);
                    gl.uniform1f(packLoc.uSlashFlash, slot.slashFlash);
                    gl.uniform3fv(packLoc.uFlashColor, slot.flashColor);
                    gl.drawElements(gl.TRIANGLES, bodyMesh.indexCount, gl.UNSIGNED_SHORT, 0);
                }
            }

            // Pass 2: Pack top caps (attached first with depth write, then detached flying caps)
            bindPackMesh(capMesh);
            for (let i = packCount - 1; i >= 0; i--) {
                const slot = packSlots[i];
                if (slot.capDetached) continue;
                if (bodyAlpha <= 0.01) continue;
                gl.depthMask(bodyAlpha > 0.95);
                const { model, alpha } = computeCapModel(i, slot);
                gl.uniformMatrix4fv(packLoc.uModel, false, model);
                gl.uniform1f(packLoc.uAlpha, alpha);
                gl.uniform1f(packLoc.uSlitProgress, i === 0 ? slitProgress : 0);
                gl.uniform1f(packLoc.uSlitDir, slitDir === "ltr" ? 1 : -1);
                gl.uniform1f(packLoc.uSlashFlash, slot.slashFlash);
                gl.uniform3fv(packLoc.uFlashColor, slot.flashColor);
                gl.drawElements(gl.TRIANGLES, capMesh.indexCount, gl.UNSIGNED_SHORT, 0);
            }

            gl.depthMask(false);
            for (let i = packCount - 1; i >= 0; i--) {
                const slot = packSlots[i];
                if (!slot.capDetached) continue;
                const { model, alpha } = computeCapModel(i, slot);
                if (alpha <= 0.01) continue;
                gl.uniformMatrix4fv(packLoc.uModel, false, model);
                gl.uniform1f(packLoc.uAlpha, alpha);
                gl.uniform1f(packLoc.uSlitProgress, 0);
                gl.uniform1f(packLoc.uSlitDir, 1);
                gl.uniform1f(packLoc.uSlashFlash, slot.slashFlash);
                gl.uniform3fv(packLoc.uFlashColor, slot.flashColor);
                gl.drawElements(gl.TRIANGLES, capMesh.indexCount, gl.UNSIGNED_SHORT, 0);
            }

            unbindPackAttribs();

            // Pass 3: Additive 3D glowing slash planes along each pack's cut seam
            let hasActiveSlash = false;
            for (const slot of packSlots) {
                if (slot.slashFlash > 0.01) {
                    hasActiveSlash = true;
                    break;
                }
            }
            if (hasActiveSlash) {
                gl.useProgram(slashProg);
                gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
                gl.depthMask(false);
                gl.uniformMatrix4fv(slashLoc.uViewProj, false, viewProj);

                gl.bindBuffer(gl.ARRAY_BUFFER, slashMesh.vbo);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, slashMesh.ibo);
                if (slashLoc.aPos >= 0) {
                    gl.enableVertexAttribArray(slashLoc.aPos);
                    gl.vertexAttribPointer(slashLoc.aPos, 3, gl.FLOAT, false, 5 * 4, 0);
                }
                if (slashLoc.aUv >= 0) {
                    gl.enableVertexAttribArray(slashLoc.aUv);
                    gl.vertexAttribPointer(slashLoc.aUv, 2, gl.FLOAT, false, 5 * 4, 3 * 4);
                }

                for (let i = 0; i < packCount; i++) {
                    const slot = packSlots[i];
                    if (slot.slashFlash <= 0.01) continue;
                    const expandX = 1.0 + (1.0 - slot.slashFlash) * 0.95;
                    const expandY = 0.55 + slot.slashFlash * 1.1;
                    const baseM = computePackBaseModel(i);
                    let m = mat4Multiply(baseM, mat4Translate(0, Y_SPLIT, 0));
                    m = mat4Multiply(m, mat4Scale(expandX, expandY, 1));
                    m = mat4Multiply(m, mat4Translate(0, -Y_SPLIT, 0));
                    gl.uniformMatrix4fv(slashLoc.uModel, false, m);
                    gl.uniform1f(slashLoc.uIntensity, slot.slashFlash);
                    gl.uniform3fv(slashLoc.uColor, slot.flashColor);
                    gl.drawElements(gl.TRIANGLES, slashMesh.indexCount, gl.UNSIGNED_SHORT, 0);
                }
                if (slashLoc.aPos >= 0) gl.disableVertexAttribArray(slashLoc.aPos);
                if (slashLoc.aUv >= 0) gl.disableVertexAttribArray(slashLoc.aUv);
                gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            }

            gl.depthMask(true);
        },

        getPackScreenRect(packIndex = 0): Pack3dScreenRect | null {
            if (disposed) return null;
            const canvasRect = canvas.getBoundingClientRect();
            if (canvasRect.width <= 0 || canvasRect.height <= 0) return null;
            const idx = Math.max(0, Math.min(packCount - 1, packIndex));
            const aspect = canvasRect.width / Math.max(1, canvasRect.height);
            const { viewProj } = computeCameraMatrices(aspect);
            const mvp = mat4Multiply(viewProj, computePackBaseModel(idx));

            const tl = projectWorldPoint(mvp, -PACK_W * 0.5, PACK_H * 0.5, 0.02, canvasRect);
            const tr = projectWorldPoint(mvp, PACK_W * 0.5, PACK_H * 0.5, 0.02, canvasRect);
            const bl = projectWorldPoint(mvp, -PACK_W * 0.5, -PACK_H * 0.5, 0.02, canvasRect);
            const br = projectWorldPoint(mvp, PACK_W * 0.5, -PACK_H * 0.5, 0.02, canvasRect);
            const sl = projectWorldPoint(mvp, -PACK_W * 0.5, Y_SPLIT, 0.05, canvasRect);
            const sr = projectWorldPoint(mvp, PACK_W * 0.5, Y_SPLIT, 0.05, canvasRect);

            const left = Math.min(tl.x, tr.x, bl.x, br.x);
            const right = Math.max(tl.x, tr.x, bl.x, br.x);
            const top = Math.min(tl.y, tr.y, bl.y, br.y);
            const bottom = Math.max(tl.y, tr.y, bl.y, br.y);
            return {
                left,
                top,
                right,
                bottom,
                width: Math.max(1, right - left),
                height: Math.max(1, bottom - top),
                seamY: (sl.y + sr.y) * 0.5,
                seamLeft: Math.min(sl.x, sr.x),
                seamRight: Math.max(sl.x, sr.x),
            };
        },

        dispose(): void {
            if (disposed) return;
            disposed = true;
            gl.deleteBuffer(capMesh.vbo);
            gl.deleteBuffer(capMesh.ibo);
            gl.deleteBuffer(bodyMesh.vbo);
            gl.deleteBuffer(bodyMesh.ibo);
            gl.deleteBuffer(slashMesh.vbo);
            gl.deleteBuffer(slashMesh.ibo);
            gl.deleteTexture(frontTex);
            gl.deleteTexture(backTex);
            gl.deleteProgram(packProg);
            gl.deleteProgram(slashProg);
        },
    };
}
