import { describe, expect, it } from 'vitest';
import { isOverloaded } from './GeminiProvider.js';

describe('GeminiProvider', () => {
  it('treats 503 and 429 from the service as overloaded, anything else as a real error', () => {
    expect(isOverloaded({ status: 503, message: 'high demand' })).toBe(true);
    expect(isOverloaded({ status: 429 })).toBe(true);
    expect(isOverloaded({ status: 400 })).toBe(false);
    expect(isOverloaded(new Error('boom'))).toBe(false);
    expect(isOverloaded(null)).toBe(false);
  });
});
