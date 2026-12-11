import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { decodeTile, FACE_CONFIDENCE, type Face, FaceCounter, faceToPerson, suppress } from './FaceCounter.js';

/** YuNet's twelve outputs for one 640 × 640 tile, all zero except the anchors given. */
function outputs(anchors: { stride: 8 | 16 | 32; i: number; cls: number; obj: number; bbox: [number, number, number, number] }[]) {
  const out: Record<string, { data: Float32Array }> = {};
  for (const s of [8, 16, 32]) {
    const n = (640 / s) ** 2;
    out[`cls_${s}`] = { data: new Float32Array(n) };
    out[`obj_${s}`] = { data: new Float32Array(n) };
    out[`bbox_${s}`] = { data: new Float32Array(n * 4) };
  }
  for (const a of anchors) {
    out[`cls_${a.stride}`].data[a.i] = a.cls;
    out[`obj_${a.stride}`].data[a.i] = a.obj;
    out[`bbox_${a.stride}`].data.set(a.bbox, a.i * 4);
  }
  return out;
}

const face = (x: number, y: number, w: number, score: number): Face => ({ x, y, w, h: w * 1.2, score });

describe('FaceCounter', () => {
  it('decodes an anchor into a face on the photo, offset by its tile, and drops weak ones', () => {
    // Stride 16, row 2, column 3 (80 columns): centre (3.5 × 16, 2.5 × 16) = (56, 40); size e^0 × 16 = 16 px.
    const strong = { stride: 16 as const, i: 2 * 40 + 3, cls: 0.9, obj: 0.9, bbox: [0.5, 0.5, 0, 0] as [number, number, number, number] };
    const weak = { stride: 8 as const, i: 5, cls: 0.2, obj: 0.2, bbox: [0, 0, 0, 0] as [number, number, number, number] };
    const faces = decodeTile(outputs([strong, weak]), 576, 0);
    expect(faces).toHaveLength(1);
    expect(faces[0]).toMatchObject({ x: 576 + 56 - 8, y: 40 - 8, w: 16, h: 16 });
    expect(faces[0].score).toBeCloseTo(0.9);
  });

  it('keeps one box per face: overlapping boxes and a smaller box inside a better one are the same person', () => {
    const kept = suppress([
      face(100, 100, 40, 0.9),
      face(104, 102, 40, 0.7), // overlaps the first
      face(110, 112, 14, 0.6), // centre inside the first
      face(150, 100, 40, 0.8), // the neighbour on the same row
    ]);
    expect(kept.map((f) => f.x)).toEqual([100, 150]);
  });

  it('turns a face into a head-and-shoulders box on 0–1 coordinates, inside the photo', () => {
    const b = faceToPerson(face(100, 50, 20, 0.9), 400, 200);
    expect(b.x).toBeCloseTo(88 / 400);
    expect(b.w).toBeCloseTo(44 / 400);
    expect(b.y).toBeCloseTo(42.8 / 200);
    expect(b.h).toBeCloseTo(64.8 / 200); // from 0.3 face heights above it to 2.4 below its top
    const edge = faceToPerson(face(0, 190, 20, 0.9), 400, 200);
    expect(edge.x).toBe(0);
    expect(edge.y + edge.h).toBeCloseTo(1);
  });

  it('runs the real model on the server: a photo with nobody in it counts nobody', async () => {
    const empty = await sharp({ create: { width: 900, height: 700, channels: 3, background: '#d4d4d8' } }).jpeg().toBuffer();
    const d = await new FaceCounter().detect({ mimeType: 'image/jpeg', data: empty });
    expect(d).toEqual({ count: 0, confidence: 0, boxes: [], method: 'faces' });
    expect(FACE_CONFIDENCE).toBeLessThan(1); // never mistaken for a count the lecturer marked by hand
  });
});
