import { randomBytes } from 'node:crypto';
import { type InlineAttachment, LLMBusyError } from '../ai/LLMProvider.js';
import type { Detection, PeopleCounter } from '../ai/PeopleCounter.js';
import type { AttendanceService } from '../attendance/AttendanceService.js';
import { PHOTO_HOURS_AFTER_LESSON } from '../attendance/SessionService.js';
import type { AttendanceRecord, Session } from '../attendance/types.js';
import type { Clock } from '../infra/Clock.js';
import type { ImageProcessor } from '../infra/ImageProcessor.js';
import { ConflictError, DomainError, NotFoundError } from '../shared/errors.js';
import type { Challenge, SubmittedResponse } from './Challenge.js';
import { ChallengeFactory } from './ChallengeFactory.js';
import type { ChallengeRepository, ChallengeResponseRepository, HeadcountRepository } from './repositories.js';
import type { Box, ChallengeData, ChallengeType, Headcount, ResponsePayload, Verdict } from './types.js';

export interface HeadcountResult {
  headcount: Headcount;
  presentCount: number;
  mismatch: boolean;
  detectionFailed: boolean;
  /** The model service was overloaded, so the count may work on a retry. */
  aiBusy: boolean;
  /** Who counted: the model, the face detector that stood in for it, or nobody (failed or marked by hand). */
  countedBy: Detection['method'] | null;
}

export interface ChallengeOptions {
  /** Check-ins may exceed the photo count by this fraction (min 1 person) before we call it a mismatch. */
  mismatchTolerance: number;
  durationSec: Record<ChallengeType, number>;
}

/** A mismatch check after class: students tap their seat on the class photo within a day (never after its photo is deleted). */
export const AFTER_CLASS_SEC = 24 * 60 * 60;

export const MAX_BOXES = 300;

const DEFAULTS: ChallengeOptions = { mismatchTolerance: 0.1, durationSec: { visual_ping: 45 } };

const FLAG_REASON: Partial<Record<Verdict, string>> = {
  empty_seat: 'בדיקה ויזואלית: הקשה על מקום ריק',
  collision: 'בדיקה ויזואלית: אותו מקום כמו סטודנט אחר',
  no_response: 'לא הגיב לבדיקת נוכחות',
};

/** Application service orchestrating headcount → challenge → verdicts → attendance flags. */
export class ChallengeManager {
  private readonly opts: ChallengeOptions;

  constructor(
    private readonly detector: PeopleCounter,
    private readonly images: ImageProcessor,
    private readonly headcounts: HeadcountRepository,
    private readonly challenges: ChallengeRepository,
    private readonly responses: ChallengeResponseRepository,
    private readonly attendance: AttendanceService,
    private readonly clock: Clock,
    opts: Partial<ChallengeOptions> = {},
  ) {
    this.opts = { ...DEFAULTS, ...opts };
  }

  async snapHeadcount(session: Session, photo: InlineAttachment): Promise<HeadcountResult> {
    const normalized = await this.images.normalize(photo.data);
    let aiBusy = false;
    const [presentCount, detection] = await Promise.all([
      this.attendance.presentCount(session.id),
      this.detector.detect({ mimeType: 'image/jpeg', data: normalized }).catch((e: unknown): Detection | null => {
        aiBusy = e instanceof LLMBusyError;
        console.warn('People detection failed:', e instanceof Error ? e.message : e);
        return null;
      }),
    ]);

    const headcount = await this.headcounts.create(
      {
        sessionId: session.id,
        peopleCount: detection?.count ?? null,
        confidence: detection?.confidence ?? 0,
        boxes: detection?.boxes ?? [],
        checkinsAtSnap: presentCount,
        createdAt: this.clock.now(),
      },
      normalized,
    );
    return { headcount, presentCount, mismatch: this.isMismatch(presentCount, detection?.count ?? null), detectionFailed: !detection, aiBusy, countedBy: detection?.method ?? null };
  }

  /** Runs the detection again on the stored photo, e.g. after the model service was busy. Same lock as correctBoxes. */
  async redetect(session: Session, headcountId: string): Promise<HeadcountResult> {
    const headcount = await this.headcounts.get(headcountId);
    if (!headcount || headcount.sessionId !== session.id) throw new NotFoundError('Headcount');
    if (await this.challenges.existsForHeadcount(headcountId)) throw new ConflictError('PHOTO_IN_USE', 'כבר נשלחה בדיקה על התמונה הזאת');
    const photo = await this.headcounts.getPhoto(headcountId);
    if (!photo) throw new ConflictError('PHOTO_GONE', 'התמונה נמחקה 24 שעות אחרי השיעור');

    let detection: Detection;
    try {
      detection = await this.detector.detect({ mimeType: 'image/jpeg', data: photo });
    } catch (e) {
      if (e instanceof LLMBusyError) throw e;
      console.warn('People detection failed again:', e instanceof Error ? e.message : e);
      throw new DomainError('DETECTION_FAILED', 'גם הפעם לא הצלחנו לספור אנשים בתמונה. אפשר לסמן אותם ידנית או לצלם שוב.');
    }
    const updated = await this.headcounts.update(headcountId, { boxes: detection.boxes, peopleCount: detection.count, confidence: detection.confidence });
    const presentCount = await this.attendance.presentCount(session.id);
    return { headcount: updated, presentCount, mismatch: this.isMismatch(presentCount, detection.count), detectionFailed: false, aiBusy: false, countedBy: detection.method };
  }

  /**
   * The lecturer fixes the AI's boxes: adds a person it missed, removes one that is not a person. The count becomes the
   * number of boxes, and the lecturer's count is trusted (confidence 1). Refused once a check used the photo, because
   * the boxes decide that check's verdicts.
   */
  async correctBoxes(session: Session, headcountId: string, boxes: Box[]): Promise<HeadcountResult> {
    const headcount = await this.headcounts.get(headcountId);
    if (!headcount || headcount.sessionId !== session.id) throw new NotFoundError('Headcount');
    if (boxes.length > MAX_BOXES) throw new DomainError('TOO_MANY_BOXES', `אפשר לסמן עד ${MAX_BOXES} אנשים`);
    if (!boxes.every(insidePhoto)) throw new DomainError('BAD_BOX', 'ריבוע מחוץ לתמונה');
    if (await this.challenges.existsForHeadcount(headcountId)) throw new ConflictError('PHOTO_IN_USE', 'כבר נשלחה בדיקה על התמונה הזאת');

    const updated = await this.headcounts.update(headcountId, { boxes, peopleCount: boxes.length, confidence: 1 });
    const presentCount = await this.attendance.presentCount(session.id);
    return { headcount: updated, presentCount, mismatch: this.isMismatch(presentCount, boxes.length), detectionFailed: false, aiBusy: false, countedBy: null };
  }

  private isMismatch(presentCount: number, people: number | null): boolean {
    if (people === null) return false;
    return presentCount > people + Math.max(1, Math.round(people * this.opts.mismatchTolerance));
  }

  /**
   * `afterClass` runs a visual ping on a class photo for AFTER_CLASS_SEC, also once the lesson has ended, so students
   * confirm their attendance from the lesson page instead of within 45 seconds in the room.
   */
  async launch(session: Session, type: ChallengeType, headcountId?: string, opts: { afterClass?: boolean } = {}): Promise<ChallengeData> {
    if (opts.afterClass) {
      if (!headcountId) throw new ConflictError('PHOTO_REQUIRED', 'בדיקה אחרי השיעור צריכה תמונת כיתה');
    } else if (session.status !== 'active') throw new ConflictError('SESSION_ENDED', 'השיעור הסתיים');
    if (await this.challenges.findActiveBySession(session.id)) throw new ConflictError('CHALLENGE_ACTIVE', 'כבר רצה בדיקה');

    const headcount = headcountId ? await this.headcounts.get(headcountId) : null;
    if (headcountId && (!headcount || headcount.sessionId !== session.id)) throw new NotFoundError('Headcount');

    const now = this.clock.now();
    const data: ChallengeData = {
      id: '',
      sessionId: session.id,
      headcountId: headcount?.id,
      type,
      status: 'pending',
      startedAt: now,
      expiresAt: now,
      secret: randomBytes(32).toString('base64url'),
    };
    const challenge = ChallengeFactory.create(data, { headcount });
    const image = headcount ? await this.headcounts.getPhoto(headcount.id) : null;
    if (headcount && !image) throw new ConflictError('PHOTO_GONE', 'התמונה נמחקה 24 שעות אחרי השיעור');
    challenge.start(now, opts.afterClass ? this.afterClassSec(session, now) : this.opts.durationSec[type]);

    const { id: _, ...toSave } = challenge.state;
    return this.challenges.create(toSave, image ?? undefined);
  }

  /** A day, cut short so the check closes before its photo is deleted. */
  private afterClassSec(session: Session, now: Date): number {
    if (!session.endedAt) return AFTER_CLASS_SEC;
    const photoGoneMs = session.endedAt.getTime() + PHOTO_HOURS_AFTER_LESSON * 3600_000;
    return Math.max(0, Math.min(AFTER_CLASS_SEC, Math.floor((photoGoneMs - now.getTime()) / 1000)));
  }

  async submitResponse(challengeId: string, student: { id: string; studentNumber: string }, payload: ResponsePayload): Promise<void> {
    const { challenge } = await this.load(challengeId);
    const eligible = await this.eligibleRecords(challenge.state);
    const already = await this.responses.findByChallengeAndStudent(challengeId, student.studentNumber);
    const now = this.clock.now();
    challenge.accept(
      { studentNumber: student.studentNumber, payload },
      { eligible: new Set(eligible.map((r) => r.studentNumber)), alreadyAnswered: !!already, now },
    );
    await this.responses.create({
      challengeId,
      studentId: student.id,
      studentNumber: student.studentNumber,
      tap: payload.tap,
      respondedAt: now,
      verdict: 'pending',
    });
  }

  async getHeadcount(id: string): Promise<Headcount> {
    const headcount = await this.headcounts.get(id);
    if (!headcount) throw new NotFoundError('Headcount');
    return headcount;
  }

  async get(challengeId: string): Promise<ChallengeData> {
    const data = await this.challenges.get(challengeId);
    if (!data) throw new NotFoundError('Challenge');
    return data;
  }

  /** Called by a timer; returns how many challenges were closed. */
  async closeExpired(): Promise<number> {
    const due = await this.challenges.listActiveExpired(this.clock.now());
    for (const data of due) await this.close(data.id, false);
    return due.length;
  }

  async close(challengeId: string, force: boolean): Promise<Map<string, Verdict>> {
    const { challenge } = await this.load(challengeId);
    const eligible = await this.eligibleRecords(challenge.state);
    const stored = await this.responses.listByChallenge(challengeId);
    const submitted: SubmittedResponse[] = stored.map((r) => ({ studentNumber: r.studentNumber, payload: { tap: r.tap } }));

    const verdicts = challenge.close(submitted, eligible.map((r) => r.studentNumber), this.clock.now(), force);
    await this.challenges.update(challengeId, { status: 'closed' });

    const byStudent = new Map(stored.map((r) => [r.studentNumber, r]));
    const recordOf = new Map(eligible.map((r) => [r.studentNumber, r]));
    for (const [studentNumber, verdict] of verdicts) {
      const response = byStudent.get(studentNumber);
      if (response) await this.responses.setVerdict(response.id, verdict);
      else {
        await this.responses.create({ challengeId, studentId: recordOf.get(studentNumber)?.studentId, studentNumber, respondedAt: this.clock.now(), verdict });
      }
      const record = recordOf.get(studentNumber);
      if (record && verdict !== 'ok') await this.attendance.flag(record.id, FLAG_REASON[verdict] ?? verdict);
    }
    return verdicts;
  }

  private async load(challengeId: string): Promise<{ challenge: Challenge }> {
    const data = await this.challenges.get(challengeId);
    if (!data) throw new NotFoundError('Challenge');
    const headcount = data.headcountId ? await this.headcounts.get(data.headcountId) : null;
    return { challenge: ChallengeFactory.create(data, { headcount }) };
  }

  /** Students checked in (not removed) when the challenge started; late arrivals are not challenged. */
  private async eligibleRecords(data: ChallengeData): Promise<AttendanceRecord[]> {
    const records = await this.attendance.listForSession(data.sessionId);
    return records.filter((r) => r.status !== 'removed' && r.checkedInAt.getTime() <= data.startedAt.getTime());
  }
}

const EPS = 1e-6;
const insidePhoto = (b: Box) =>
  [b.x, b.y, b.w, b.h].every(Number.isFinite) && b.x >= 0 && b.y >= 0 && b.w > 0 && b.h > 0 && b.x + b.w <= 1 + EPS && b.y + b.h <= 1 + EPS;
