import type { ChallengeData, ChallengeResponse, Headcount, Verdict } from './types.js';

export interface HeadcountRepository {
  create(data: Omit<Headcount, 'id'>, photo: Buffer): Promise<Headcount>;
  get(id: string): Promise<Headcount | null>;
  update(id: string, data: Pick<Headcount, 'boxes' | 'peopleCount' | 'confidence'>): Promise<Headcount>;
  /** The photo, or null once it was deleted (PHOTO_HOURS_AFTER_LESSON after the lesson). */
  getPhoto(id: string): Promise<Buffer | null>;
  purgePhotos(sessionId: string): Promise<void>;
}

export interface ChallengeRepository {
  create(data: Omit<ChallengeData, 'id'>, image?: Buffer): Promise<ChallengeData>;
  get(id: string): Promise<ChallengeData | null>;
  update(id: string, data: Partial<Omit<ChallengeData, 'id'>>): Promise<ChallengeData>;
  findActiveBySession(sessionId: string): Promise<ChallengeData | null>;
  /** True once any check has used this class photo. */
  existsForHeadcount(headcountId: string): Promise<boolean>;
  listActiveExpired(now: Date): Promise<ChallengeData[]>;
  /** Deletes the class photo the lesson's checks showed to students. */
  purgeImages(sessionId: string): Promise<void>;
}

export interface ChallengeResponseRepository {
  create(data: Omit<ChallengeResponse, 'id'>): Promise<ChallengeResponse>;
  findByChallengeAndStudent(challengeId: string, studentNumber: string): Promise<ChallengeResponse | null>;
  listByChallenge(challengeId: string): Promise<ChallengeResponse[]>;
  setVerdict(id: string, verdict: Verdict): Promise<void>;
}
