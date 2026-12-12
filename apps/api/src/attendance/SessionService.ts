import { randomBytes } from 'node:crypto';
import type { ChallengeRepository, HeadcountRepository } from '../challenge/repositories.js';
import type { Clock } from '../infra/Clock.js';
import { DomainError, ForbiddenError, NotFoundError } from '../shared/errors.js';
import type { QrTokenService } from './QrTokenService.js';
import type { CourseRepository, SessionRepository } from './repositories.js';
import type { Course, Session } from './types.js';

export interface StartSessionInput {
  courseId: string;
  /** Empty → "הרצאה N", numbered by the course's lessons so far. */
  title: string;
}

export interface QrTicket {
  token: string;
  refreshInMs: number;
}

/** A lesson still open this long after it started was left open by mistake; it is ended at this point. */
export const MAX_LESSON_HOURS = 5;

/** Privacy: class photos are kept for the after-class check, then deleted this long after the lesson ends. */
export const PHOTO_HOURS_AFTER_LESSON = 24;

export class SessionService {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly courses: CourseRepository,
    private readonly tokens: QrTokenService,
    private readonly clock: Clock,
    private readonly headcounts: Pick<HeadcountRepository, 'purgePhotos'>,
    private readonly challenges: Pick<ChallengeRepository, 'purgeImages'>,
  ) {}

  async start(lecturerId: string, input: StartSessionInput): Promise<Session> {
    const course = await this.courses.get(input.courseId);
    if (!course) throw new NotFoundError('Course');
    if (course.lecturerId !== lecturerId) throw new ForbiddenError('Not your course');
    return this.sessions.create({
      courseId: course.id,
      lecturerId,
      title: input.title.trim() || `הרצאה ${(await this.sessions.countByCourse(course.id)) + 1}`,
      status: 'active',
      startedAt: this.clock.now(),
      qrSecret: randomBytes(32).toString('base64url'),
    });
  }

  /** Some lecturers want phones down during class: questions wait for the course forum and the end-of-lecture comments. */
  async setQuestionsPaused(session: Session, paused: boolean): Promise<Session> {
    if (session.status !== 'active') throw new DomainError('SESSION_ENDED', 'השיעור כבר הסתיים');
    return this.sessions.update(session.id, { questionsPaused: paused });
  }

  async end(session: Session): Promise<Session> {
    if (session.status === 'ended') return session;
    return this.sessions.update(session.id, { status: 'ended', endedAt: this.clock.now() });
  }

  /**
   * Ends lessons the lecturer forgot to end, as if they ended MAX_LESSON_HOURS after the start, so the lecture's timeline
   * and summary stay within the lesson. Called by a timer; returns how many it ended.
   */
  async endForgotten(): Promise<number> {
    const limitMs = MAX_LESSON_HOURS * 3600_000;
    const forgotten = await this.sessions.listActiveStartedBefore(new Date(this.clock.now().getTime() - limitMs));
    for (const s of forgotten) {
      await this.sessions.update(s.id, { status: 'ended', endedAt: new Date(s.startedAt.getTime() + limitMs) });
    }
    return forgotten.length;
  }

  /** Deletes the class photos of lessons that ended PHOTO_HOURS_AFTER_LESSON ago. Called by a timer; returns how many lessons. */
  async purgeOldPhotos(): Promise<number> {
    const due = await this.sessions.listPhotosToPurge(new Date(this.clock.now().getTime() - PHOTO_HOURS_AFTER_LESSON * 3600_000));
    for (const s of due) {
      await this.headcounts.purgePhotos(s.id);
      await this.challenges.purgeImages(s.id);
      await this.sessions.update(s.id, { photosPurged: true });
    }
    return due.length;
  }

  currentQrToken(session: Session): QrTicket {
    if (session.status !== 'active') throw new DomainError('SESSION_ENDED', 'Session has ended');
    return { token: this.tokens.issue(session.id, session.qrSecret), refreshInMs: this.tokens.msUntilNextWindow() };
  }

  async get(sessionId: string): Promise<Session> {
    const session = await this.sessions.get(sessionId);
    if (!session) throw new NotFoundError('Session');
    return session;
  }

  async getCourse(courseId: string): Promise<Course> {
    const course = await this.courses.get(courseId);
    if (!course) throw new NotFoundError('Course');
    return course;
  }

  async getOwnedCourse(courseId: string, lecturerId: string): Promise<Course> {
    const course = await this.getCourse(courseId);
    if (course.lecturerId !== lecturerId) throw new ForbiddenError('Not your course');
    return course;
  }

  async getOwned(sessionId: string, lecturerId: string): Promise<Session> {
    const session = await this.get(sessionId);
    if (session.lecturerId !== lecturerId) throw new ForbiddenError('Not your session');
    return session;
  }
}
