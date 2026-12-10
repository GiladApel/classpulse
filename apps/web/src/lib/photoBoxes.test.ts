import { describe, expect, it } from 'vitest';
import { type Box, boxAt, boxBetween, boxUnder } from './photoBoxes';

const near = (b: Box) => ({ x: +b.x.toFixed(3), y: +b.y.toFixed(3), w: +b.w.toFixed(3), h: +b.h.toFixed(3) });

describe('photoBoxes', () => {
  it('a box tapped next to others on the same row takes their size', () => {
    const row = [
      { x: 0.1, y: 0.2, w: 0.03, h: 0.1 },
      { x: 0.3, y: 0.21, w: 0.04, h: 0.1 },
      { x: 0.5, y: 0.19, w: 0.03, h: 0.12 },
    ];
    expect(near(boxAt(0.7, 0.25, row, 1.5))).toMatchObject({ w: 0.03, h: 0.1 });
  });

  it('without boxes on that row, a back-row box is much smaller than a front-row one', () => {
    const back = boxAt(0.5, 0.2, [], 2);
    const front = boxAt(0.5, 0.85, [], 2);
    expect(front.w / back.w).toBeGreaterThan(2.5);
    expect(back.h / back.w).toBeCloseTo(2.6); // 1.3 × the photo's 2:1 aspect: taller than wide on screen
  });

  it('boxes elsewhere in the photo are scaled for depth', () => {
    const front = [{ x: 0.2, y: 0.7, w: 0.08, h: 0.2 }];
    expect(boxAt(0.5, 0.2, front, 2).w).toBeLessThan(0.04);
  });

  it('a box near the edge stays inside the photo', () => {
    const b = boxAt(0.99, 0.99, [], 1);
    expect(b.x + b.w).toBeLessThanOrEqual(1);
    expect(b.y + b.h).toBeLessThanOrEqual(1);
  });

  it('a drag in any direction gives the box between its corners, inside the photo', () => {
    expect(near(boxBetween({ x: 0.5, y: 0.6 }, { x: 0.3, y: 0.2 }))).toEqual({ x: 0.3, y: 0.2, w: 0.2, h: 0.4 });
    expect(near(boxBetween({ x: 0.9, y: 0.9 }, { x: 1.2, y: 1.1 }))).toEqual({ x: 0.9, y: 0.9, w: 0.1, h: 0.1 });
  });

  it('a tap selects the smallest box under it', () => {
    const boxes = [
      { x: 0, y: 0, w: 0.5, h: 0.5 },
      { x: 0.1, y: 0.1, w: 0.1, h: 0.1 },
    ];
    expect(boxUnder(0.15, 0.15, boxes)).toBe(1);
    expect(boxUnder(0.4, 0.4, boxes)).toBe(0);
    expect(boxUnder(0.9, 0.9, boxes)).toBe(-1);
  });
});
