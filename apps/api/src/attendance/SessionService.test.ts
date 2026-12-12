import { beforeEach, describe, expect, it } from 'vitest';
import { FixedClock } from '../infra/Clock.js';
import { InMemoryChallengeRepository, InMemoryHeadcountRepository } from '../infra/memory/InMemoryChallengeRepositories.js';
import { InMemoryCourseRepository } from '../infra/memory/InMemoryCourseRepository.js';
import { InMemorySessionRepository } from '../infra/memory/InMemorySessionRepository.js';
import { T0 } from '../test/fixtures.js';
import { QrTokenService } from './QrTokenService.js';
import { MAX_LESSON_HOURS, PHOTO_HOURS_AFTER_LESSON, SessionService } from './SessionService.js';

describe('SessionService', () => {
  let clock: FixedClock;
  let tokens: QrTokenService;
  let svc: SessionService;
  let headcounts: InMemoryHeadcountRepository;
  let challenges: InMemoryChallengeRepository;
  const input = { courseId: 'c1', title: 'הרצאה 5' };

  beforeEach(() => {
    clock = new FixedClock(T0);
    tokens = new QrTokenService(clock);
    const courses = new InMemoryCourseRepository([{ id: 'c1', code: 'I2SE', name: 'הנדסת תוכנה', lecturerId: 'lect1' }]);
    headcounts = new InMemoryHeadcountRepository();
    challenges = new InMemoryChallengeRepository();
    svc = new SessionService(new InMemorySessionRepository(), courses, tokens, clock, headcounts, challenges);
  });

  it('keeps the class photos for PHOTO_HOURS_AFTER_LESSON after the lesson ends, then deletes them once', async () => {
    const s = await svc.start('lect1', input);
    const hc = await headcounts.create({ sessionId: s.id, peopleCount: 3, confidence: 1, boxes: [], checkinsAtSnap: 3, createdAt: T0 }, Buffer.from('photo'));
    const ch = await challenges.create({ sessionId: s.id, headcountId: hc.id, type: 'visual_ping', status: 'closed', startedAt: T0, expiresAt: T0, secret: 'x' }, Buffer.from('photo'));
    await svc.end(s);
    clock.advance(PHOTO_HOURS_AFTER_LESSON * 3600_000 - 60_000);
    expect(await svc.purgeOldPhotos()).toBe(0);
    expect(await headcounts.getPhoto(hc.id)).toEqual(Buffer.from('photo'));
    clock.advance(60_000);
    expect(await svc.purgeOldPhotos()).toBe(1);
    expect(await headcounts.getPhoto(hc.id)).toBeNull();
    expect(challenges.images.has(ch.id)).toBe(false);
    expect((await svc.get(s.id)).photosPurged).toBe(true);
    expect(await svc.purgeOldPhotos()).toBe(0);
  });

  it('a lesson left open is ended MAX_LESSON_HOURS after its start; a shorter one stays open', async () => {
    const forgotten = await svc.start('lect1', input);
    clock.advance(2 * 3600_000);
    const recent = await svc.start('lect1', { ...input, title: 'שיעור שני' });
    clock.advance((MAX_LESSON_HOURS - 1) * 3600_000);
    expect(await svc.endForgotten()).toBe(1);
    expect(await svc.get(forgotten.id)).toMatchObject({ status: 'ended', endedAt: new Date(T0.getTime() + MAX_LESSON_HOURS * 3600_000) });
    expect((await svc.get(recent.id)).status).toBe('active');
    expect(await svc.endForgotten()).toBe(0);
  });

  it('start creates an active session with a fresh secret', async () => {
    const a = await svc.start('lect1', input);
    const b = await svc.start('lect1', input);
    expect(a).toMatchObject({ status: 'active', startedAt: T0, lecturerId: 'lect1' });
    expect(a.qrSecret).toHaveLength(43);
    expect(a.qrSecret).not.toBe(b.qrSecret);
  });

  it("an empty title becomes 'הרצאה N', numbered by the course's lessons", async () => {
    expect((await svc.start('lect1', { ...input, title: '  ' })).title).toBe('הרצאה 1');
    await svc.start('lect1', input);
    expect((await svc.start('lect1', { ...input, title: '' })).title).toBe('הרצאה 3');
  });

  it('start refuses another lecturer’s course and unknown courses', async () => {
    await expect(svc.start('intruder', input)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(svc.start('lect1', { ...input, courseId: 'nope' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('issues verifiable QR tokens while active and refuses after end', async () => {
    const s = await svc.start('lect1', input);
    const { token, refreshInMs } = svc.currentQrToken(s);
    expect(tokens.verify(token, s.qrSecret).sessionId).toBe(s.id);
    expect(refreshInMs).toBeGreaterThan(0);

    clock.advance(60_000);
    const ended = await svc.end(s);
    expect(ended).toMatchObject({ status: 'ended', endedAt: clock.now() });
    expect(() => svc.currentQrToken(ended)).toThrow(/ended/);
  });

  it('getOwned enforces ownership', async () => {
    const s = await svc.start('lect1', input);
    await expect(svc.getOwned(s.id, 'lect1')).resolves.toMatchObject({ id: s.id });
    await expect(svc.getOwned(s.id, 'other')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
