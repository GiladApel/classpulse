/** "MM:SS" or "H:MM:SS" → whole seconds; anything else → null. The model places video moments correctly as a clock time but not as a seconds count (field test T3). */
export function parseClock(v: unknown): number | null {
  const m = typeof v === 'string' ? /^(\d+):([0-5]\d)(?::([0-5]\d))?$/.exec(v.trim()) : null;
  if (!m) return null;
  const [a, b, c] = [Number(m[1]), Number(m[2]), m[3] === undefined ? null : Number(m[3])];
  return c === null ? a * 60 + b : a * 3600 + b * 60 + c;
}
