import { fileURLToPath } from 'node:url';
import type { InferenceSession } from 'onnxruntime-web';
import sharp from 'sharp';
import type { Box } from '../challenge/types.js';
import type { InlineAttachment } from './LLMProvider.js';
import type { Detection, PeopleCounter } from './PeopleCounter.js';

/** YuNet (OpenCV model zoo, MIT licence), 230 KB, fixed 640 × 640 input. */
export const YUNET_MODEL = fileURLToPath(new URL('../../models/face_detection_yunet_2023mar.onnx', import.meta.url));

const TILE = 640;
const STEP = 576; // 64 px overlap, so a face on a tile border is whole in one of them
const STRIDES = [8, 16, 32] as const;
/** The operating point measured in T11: above it, almost every box was a face. */
export const MIN_SCORE = 0.5;
/** Faces miss people looking down, so the count is a floor; the lecturer fixes the boxes. */
export const FACE_CONFIDENCE = 0.6;

export interface Face {
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
}

type Outputs = Record<string, { data: ArrayLike<number> }>;

/** One tile's raw outputs → faces in tile pixels, offset to the photo. Score = √(class × objectness), as in OpenCV. */
export function decodeTile(out: Outputs, ox: number, oy: number, minScore = MIN_SCORE): Face[] {
  const faces: Face[] = [];
  for (const s of STRIDES) {
    const cols = TILE / s;
    const cls = out[`cls_${s}`].data, obj = out[`obj_${s}`].data, bbox = out[`bbox_${s}`].data;
    for (let i = 0; i < cls.length; i++) {
      const score = Math.sqrt(clamp01(cls[i]) * clamp01(obj[i]));
      if (score < minScore) continue;
      const cx = ((i % cols) + bbox[i * 4]) * s + ox;
      const cy = (Math.floor(i / cols) + bbox[i * 4 + 1]) * s + oy;
      const w = Math.exp(bbox[i * 4 + 2]) * s, h = Math.exp(bbox[i * 4 + 3]) * s;
      faces.push({ x: cx - w / 2, y: cy - h / 2, w, h, score });
    }
  }
  return faces;
}

/**
 * Keeps the best face of each cluster. Besides the usual overlap test, a face whose centre lies inside a better face
 * is the same person (tiles and scales produce a smaller second box on one face).
 */
export function suppress(faces: Face[]): Face[] {
  const kept: Face[] = [];
  for (const f of [...faces].sort((a, b) => b.score - a.score)) {
    const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
    if (kept.some((k) => iou(k, f) > 0.3 || (cx > k.x && cx < k.x + k.w && cy > k.y && cy < k.y + k.h))) continue;
    kept.push(f);
  }
  return kept;
}

/**
 * A face box → a box for the person, on 0–1 photo coordinates: head and shoulders, as wide as the shoulders, so a
 * student's tap on their seat in the visual check lands in it. Clamped to the photo.
 */
export function faceToPerson(f: Face, width: number, height: number): Box {
  const x0 = Math.max(0, f.x - 0.6 * f.w), x1 = Math.min(width, f.x + 1.6 * f.w);
  const y0 = Math.max(0, f.y - 0.3 * f.h), y1 = Math.min(height, f.y + 2.4 * f.h);
  return { x: x0 / width, y: y0 / height, w: (x1 - x0) / width, h: (y1 - y0) / height };
}

/** Counts faces with YuNet on overlapping tiles of the photo, on the server (WebAssembly, no native code). */
export class FaceCounter implements PeopleCounter {
  private session: Promise<InferenceSession> | null = null;

  constructor(private readonly modelPath = YUNET_MODEL) {}

  async detect(photo: InlineAttachment): Promise<Detection> {
    const ort = await import('onnxruntime-web');
    // One thread: the API shares a small server; a photo takes ~0.1–0.2 s anyway.
    ort.env.wasm.numThreads = 1;
    this.session ??= ort.InferenceSession.create(this.modelPath).catch((e: unknown) => {
      this.session = null; // a failed load is retried on the next photo
      throw e;
    });
    const session = await this.session;

    const { data, info } = await sharp(photo.data).rotate().removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width, height } = info;
    const faces: Face[] = [];
    for (let oy = 0; ; oy += STEP) {
      for (let ox = 0; ; ox += STEP) {
        const out = await session.run({ input: new ort.Tensor('float32', tile(data, width, height, ox, oy), [1, 3, TILE, TILE]) });
        faces.push(...decodeTile(out as Outputs, ox, oy));
        if (ox + TILE >= width) break;
      }
      if (oy + TILE >= height) break;
    }
    const boxes = suppress(faces).map((f) => faceToPerson(f, width, height));
    return { count: boxes.length, confidence: boxes.length > 0 ? FACE_CONFIDENCE : 0, boxes, method: 'faces' };
  }
}

/** A 640 × 640 window of the RGB photo as YuNet's input: BGR planes, 0–255, zero-padded past the edges. */
function tile(rgb: Buffer, width: number, height: number, ox: number, oy: number): Float32Array {
  const plane = TILE * TILE;
  const input = new Float32Array(3 * plane);
  for (let y = 0; y < TILE && oy + y < height; y++) {
    for (let x = 0; x < TILE && ox + x < width; x++) {
      const k = ((oy + y) * width + ox + x) * 3, i = y * TILE + x;
      input[i] = rgb[k + 2];
      input[plane + i] = rgb[k + 1];
      input[2 * plane + i] = rgb[k];
    }
  }
  return input;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function iou(a: Face, b: Face): number {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return (w * h) / (a.w * a.h + b.w * b.h - w * h);
}
