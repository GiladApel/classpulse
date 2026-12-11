import { describe, expect, it } from 'vitest';
import { busyLog, isOverloaded } from './GeminiProvider.js';

describe('GeminiProvider', () => {
  it('treats 503 and 429 from the service as overloaded, anything else as a real error', () => {
    expect(isOverloaded({ status: 503, message: 'high demand' })).toBe(true);
    expect(isOverloaded({ status: 429 })).toBe(true);
    expect(isOverloaded({ status: 400 })).toBe(false);
    expect(isOverloaded(new Error('boom'))).toBe(false);
    expect(isOverloaded(null)).toBe(false);
  });

  it('logs the status, so Google overload (503) and our own quota (429) can be told apart', () => {
    expect(busyLog('summarize_lecture', { status: 429, message: 'RESOURCE_EXHAUSTED' })).toBe('Gemini busy on summarize_lecture: 429 RESOURCE_EXHAUSTED');
  });
});
