import { describe, expect, it } from 'vitest';
import { LLMBusyError } from './LLMProvider.js';
import { type Detection, FallbackPeopleCounter, type PeopleCounter } from './PeopleCounter.js';

const photo = { mimeType: 'image/jpeg', data: Buffer.from('x') };
const counts = (d: Detection): PeopleCounter => ({ detect: async () => d });
const fails = (e: Error): PeopleCounter => ({
  detect: async () => {
    throw e;
  },
});
const AI: Detection = { count: 3, confidence: 0.9, boxes: [], method: 'ai' };
const FACES: Detection = { count: 2, confidence: 0.6, boxes: [], method: 'faces' };

describe('FallbackPeopleCounter', () => {
  it('uses the model when it answers, and the face detector when it does not', async () => {
    expect(await new FallbackPeopleCounter(counts(AI), counts(FACES)).detect(photo)).toBe(AI);
    expect(await new FallbackPeopleCounter(fails(new LLMBusyError()), counts(FACES)).detect(photo)).toBe(FACES);
    expect(await new FallbackPeopleCounter(fails(new Error('quota')), counts(FACES)).detect(photo)).toBe(FACES);
  });

  it("when both fail, the model's error comes back, so a busy model is still reported as busy", async () => {
    await expect(new FallbackPeopleCounter(fails(new LLMBusyError()), fails(new Error('wasm'))).detect(photo)).rejects.toBeInstanceOf(LLMBusyError);
  });
});
