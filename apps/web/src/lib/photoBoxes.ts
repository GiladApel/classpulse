/** A person box on the class photo, in shares (0..1) of the photo's width and height. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const centreY = (b: Box) => b.y + b.h / 2;

/** Boxes whose centres are this close in height are on the same row of seats. */
const SAME_ROW = 0.06;

/**
 * The width of a seated person, as a share of the photo's width, at height y. A class photo is taken from the front, so
 * people at the top (the back rows) look about a third the size of people at the bottom.
 */
const personWidthAt = (y: number) => 0.01 + 0.07 * y;

/**
 * A box for a person tapped at (x, y): the size of the boxes on the same row; else the photo's boxes scaled for depth;
 * else a seated person's size at that height. `aspect` is the photo's width / height.
 */
export function boxAt(x: number, y: number, boxes: Box[], aspect: number): Box {
  const row = boxes.filter((b) => Math.abs(centreY(b) - y) <= SAME_ROW);
  let w: number;
  let h: number;
  if (row.length) {
    w = median(row.map((b) => b.w));
    h = median(row.map((b) => b.h));
  } else if (boxes.length) {
    const k = personWidthAt(y) / personWidthAt(median(boxes.map(centreY)));
    w = median(boxes.map((b) => b.w)) * k;
    h = median(boxes.map((b) => b.h)) * k;
  } else {
    w = personWidthAt(y);
    h = w * 1.3 * aspect;
  }
  w = Math.min(w, 1);
  h = Math.min(h, 1);
  return { x: Math.min(Math.max(0, x - w / 2), 1 - w), y: Math.min(Math.max(0, y - h / 2), 1 - h), w, h };
}

/** The box between two corners of a drag, kept inside the photo. */
export function boxBetween(a: { x: number; y: number }, b: { x: number; y: number }): Box {
  const clamp = (v: number) => Math.min(Math.max(v, 0), 1);
  const [x0, x1] = [clamp(Math.min(a.x, b.x)), clamp(Math.max(a.x, b.x))];
  const [y0, y1] = [clamp(Math.min(a.y, b.y)), clamp(Math.max(a.y, b.y))];
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The smallest box under the point, or -1. */
export function boxUnder(x: number, y: number, boxes: Box[]): number {
  let best = -1;
  boxes.forEach((b, i) => {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h && (best < 0 || b.w * b.h < boxes[best].w * boxes[best].h)) best = i;
  });
  return best;
}
