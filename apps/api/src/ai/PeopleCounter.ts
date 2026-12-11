import type { Box } from '../challenge/types.js';
import type { InlineAttachment } from './LLMProvider.js';

export interface Detection {
  count: number;
  confidence: number;
  boxes: Box[];
  /** Who counted: the language model (people), or the face detector that stands in when the model is unavailable. */
  method: 'ai' | 'faces';
}

/** Counts the people in a class photo and returns a box per person (Strategy: the model, or the face detector). */
export interface PeopleCounter {
  detect(photo: InlineAttachment): Promise<Detection>;
}

/**
 * Asks the primary counter and, if it fails for any reason (busy, quota, a broken answer), the fallback. The class
 * check then always starts from boxes the lecturer can fix, instead of "the AI service is busy". If both fail, the
 * primary's error is rethrown, so the caller still learns that the model was busy.
 */
export class FallbackPeopleCounter implements PeopleCounter {
  constructor(
    private readonly primary: PeopleCounter,
    private readonly fallback: PeopleCounter,
  ) {}

  async detect(photo: InlineAttachment): Promise<Detection> {
    try {
      return await this.primary.detect(photo);
    } catch (first) {
      console.warn('People count fell back to the face detector:', first instanceof Error ? first.message : first);
      try {
        return await this.fallback.detect(photo);
      } catch (second) {
        console.warn('The face detector failed too:', second instanceof Error ? second.message : second);
        throw first;
      }
    }
  }
}
