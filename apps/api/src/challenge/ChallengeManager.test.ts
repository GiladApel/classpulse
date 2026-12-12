import { beforeEach, describe, expect, it } from 'vitest';
import { LLMBusyError, LLMOutputError } from '../ai/LLMProvider.js';
import { DEFAULT_FIXTURES, MockProvider } from '../ai/MockProvider.js';
import { PHOTO_HOURS_AFTER_LESSON } from '../attendance/SessionService.js';
import type { Session } from '../attendance/types.js';
import { makeCtx, T0 } from '../test/fixtures.js';
import { AFTER_CLASS_SEC } from './ChallengeManager.js';
import { makeTestPorts } from '../test/testContainer.js';

// Mock detection (DEFAULT_FIXTURES): three people, boxes centred at x ≈ 0.19 / 0.50 / 0.81, y ≈ 0.55.
const SEAT = [{ x: 0.19, y: 0.55 }, { x: 0.5, y: 0.55 }, { x: 0.81, y: 0.55 }];
const EMPTY = { x: 0.5, y: 0.1 };
const photo = { mimeType: 'image/jpeg', data: Buffer.from('PHOTO') };

describe('ChallengeManager', () => {
  let t: ReturnType<typeof makeTestPorts>;
  let session: Session;

  const checkIn = async (n: string, name = n) => {
    const token = t.container.tokens.issue(session.id, session.qrSecret);
    return (await t.container.attendance.checkIn(makeCtx({ session, studentId: `u${n}`, studentNumber: n, studentName: name, deviceId: `d${n}`, token, now: t.clock.now() }))).record;
  };

  beforeEach(async () => {
    t = makeTestPorts();
    session = await t.container.sessions.start('lect1', { courseId: 'c1', title: 'L' });
  });

  describe('snapHeadcount', () => {
    it('detects, stores the photo and reports a mismatch beyond tolerance', async () => {
      for (const n of ['1', '2', '3', '4', '5']) await checkIn(n);
      const r = await t.container.challenges.snapHeadcount(session, photo);
      expect(r).toMatchObject({ presentCount: 5, mismatch: true, detectionFailed: false, headcount: { peopleCount: 3, checkinsAtSnap: 5 } });
      expect((await t.ports.headcountRepo.getPhoto(r.headcount.id))?.toString()).toBe('PHOTO');
    });

    it('no mismatch within tolerance (one extra check-in on 3 people)', async () => {
      for (const n of ['1', '2', '3', '4']) await checkIn(n);
      expect((await t.container.challenges.snapHeadcount(session, photo)).mismatch).toBe(false);
    });

    it('detection failure still stores the photo; a visual check waits until people are marked', async () => {
      t = makeTestPorts({ llm: new MockProvider({ detect_people: new LLMOutputError('boom') }) });
      session = await t.container.sessions.start('lect1', { courseId: 'c1', title: 'L' });
      const r = await t.container.challenges.snapHeadcount(session, photo);
      expect(r).toMatchObject({ detectionFailed: true, mismatch: false, headcount: { peopleCount: null } });
      await expect(t.container.challenges.launch(session, 'visual_ping', r.headcount.id)).rejects.toMatchObject({ code: 'HEADCOUNT_REQUIRED' });
    });

    it('when the model is busy, the face detector counts instead and the result says who counted', async () => {
      const faces = { detect: async () => ({ count: 2, confidence: 0.6, boxes: [{ x: 0.1, y: 0.4, w: 0.1, h: 0.2 }, { x: 0.6, y: 0.4, w: 0.1, h: 0.2 }], method: 'faces' as const }) };
      t = makeTestPorts({ llm: new MockProvider({ detect_people: new LLMBusyError() }), faceCounter: faces });
      session = await t.container.sessions.start('lect1', { courseId: 'c1', title: 'L' });
      for (const n of ['1', '2', '3', '4']) await checkIn(n);
      const r = await t.container.challenges.snapHeadcount(session, photo);
      expect(r).toMatchObject({ detectionFailed: false, aiBusy: false, countedBy: 'faces', mismatch: true, headcount: { peopleCount: 2, confidence: 0.6 } });
      expect((await t.container.challenges.redetect(session, r.headcount.id)).countedBy).toBe('faces');
    });

    it('the model counts when it can, even with the face detector ready', async () => {
      const faces = { detect: async () => Promise.reject(new Error('must not be called')) };
      t = makeTestPorts({ faceCounter: faces });
      session = await t.container.sessions.start('lect1', { courseId: 'c1', title: 'L' });
      expect(await t.container.challenges.snapHeadcount(session, photo)).toMatchObject({ countedBy: 'ai', headcount: { peopleCount: 3 } });
    });
  });

  describe('redetect', () => {
    const busyThenOk = () => {
      let calls = 0;
      const ok = DEFAULT_FIXTURES.detect_people as (r: unknown) => unknown;
      return new MockProvider({
        ...DEFAULT_FIXTURES,
        detect_people: (r: unknown) => {
          if (++calls === 1) throw new LLMBusyError();
          return typeof ok === 'function' ? ok(r) : ok;
        },
      });
    };

    it('a busy model is reported as such, and a retry on the same photo counts the people', async () => {
      t = makeTestPorts({ llm: busyThenOk() });
      session = await t.container.sessions.start('lect1', { courseId: 'c1', title: 'L' });
      const first = await t.container.challenges.snapHeadcount(session, photo);
      expect(first).toMatchObject({ detectionFailed: true, aiBusy: true, headcount: { peopleCount: null } });
      const again = await t.container.challenges.redetect(session, first.headcount.id);
      expect(again).toMatchObject({ detectionFailed: false, aiBusy: false, headcount: { peopleCount: 3 } });
    });

    it('a retry that fails says so; it is refused once a check used the photo or after the photo was deleted', async () => {
      t = makeTestPorts({ llm: new MockProvider({ ...DEFAULT_FIXTURES, detect_people: new LLMOutputError('boom') }) });
      session = await t.container.sessions.start('lect1', { courseId: 'c1', title: 'L' });
      const m = t.container.challenges;
      const { headcount } = await m.snapHeadcount(session, photo);
      expect((await m.snapHeadcount(session, photo)).aiBusy).toBe(false);
      await expect(m.redetect(session, headcount.id)).rejects.toMatchObject({ code: 'DETECTION_FAILED' });

      await m.correctBoxes(session, headcount.id, [{ x: 0.4, y: 0.3, w: 0.1, h: 0.2 }]);
      await m.launch(session, 'visual_ping', headcount.id);
      await expect(m.redetect(session, headcount.id)).rejects.toMatchObject({ code: 'PHOTO_IN_USE' });

      const second = await m.snapHeadcount(session, photo);
      await t.ports.headcountRepo.purgePhotos(session.id);
      await expect(m.redetect(session, second.headcount.id)).rejects.toMatchObject({ code: 'PHOTO_GONE' });
    });
  });

  describe('correctBoxes', () => {
    const PERSON = { x: 0.4, y: 0.3, w: 0.1, h: 0.2 };

    it('the lecturer adds and removes boxes; the count follows the boxes and the mismatch is recomputed', async () => {
      for (const n of ['1', '2', '3', '4', '5']) await checkIn(n);
      const { headcount } = await t.container.challenges.snapHeadcount(session, photo);
      const fixed = await t.container.challenges.correctBoxes(session, headcount.id, [...headcount.boxes, PERSON, { ...PERSON, x: 0.6 }]);
      expect(fixed).toMatchObject({ presentCount: 5, mismatch: false, headcount: { peopleCount: 5, confidence: 1 } });
      expect((await t.container.challenges.getHeadcount(headcount.id)).boxes).toHaveLength(5);
    });

    it('a photo the AI could not read gets boxes by hand, and then a visual check can run', async () => {
      t = makeTestPorts({ llm: new MockProvider({ detect_people: new LLMOutputError('boom') }) });
      session = await t.container.sessions.start('lect1', { courseId: 'c1', title: 'L' });
      const { headcount } = await t.container.challenges.snapHeadcount(session, photo);
      await t.container.challenges.correctBoxes(session, headcount.id, [PERSON]);
      await expect(t.container.challenges.launch(session, 'visual_ping', headcount.id)).resolves.toMatchObject({ status: 'active' });
    });

    it('refuses boxes outside the photo, too many boxes, another session\'s photo, and a photo a check already used', async () => {
      const { headcount } = await t.container.challenges.snapHeadcount(session, photo);
      const m = t.container.challenges;
      await expect(m.correctBoxes(session, headcount.id, [{ ...PERSON, x: 0.95 }])).rejects.toMatchObject({ code: 'BAD_BOX' });
      await expect(m.correctBoxes(session, headcount.id, [{ ...PERSON, w: 0 }])).rejects.toMatchObject({ code: 'BAD_BOX' });
      await expect(m.correctBoxes(session, headcount.id, Array(301).fill({ x: 0, y: 0, w: 0.01, h: 0.01 }))).rejects.toMatchObject({ code: 'TOO_MANY_BOXES' });
      await expect(m.correctBoxes({ ...session, id: 'another-lesson' }, headcount.id, [PERSON])).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await m.launch(session, 'visual_ping', headcount.id);
      await expect(m.correctBoxes(session, headcount.id, [PERSON])).rejects.toMatchObject({ code: 'PHOTO_IN_USE' });
    });
  });

  describe('visual ping end-to-end', () => {
    it('launch → taps → expiry → verdicts persisted and non-ok records flagged', async () => {
      const [a, b, c, d] = [await checkIn('1', 'a'), await checkIn('2', 'b'), await checkIn('3', 'c'), await checkIn('4', 'd')];
      const { headcount } = await t.container.challenges.snapHeadcount(session, photo);
      const ch = await t.container.challenges.launch(session, 'visual_ping', headcount.id);
      expect(ch).toMatchObject({ status: 'active', type: 'visual_ping' });
      expect((t.ports.challengeRepo as unknown as { images: Map<string, Buffer> }).images.get(ch.id)?.toString()).toBe('PHOTO');

      const m = t.container.challenges;
      await m.submitResponse(ch.id, { id: 'u1', studentNumber: '1' }, { tap: SEAT[0] });
      await m.submitResponse(ch.id, { id: 'u2', studentNumber: '2' }, { tap: SEAT[1] });
      await m.submitResponse(ch.id, { id: 'u3', studentNumber: '3' }, { tap: EMPTY });
      // d never answers

      expect(await m.closeExpired()).toBe(0); // still running
      t.clock.advance(46_000);
      expect(await m.closeExpired()).toBe(1);

      const responses = await t.ports.responseRepo.listByChallenge(ch.id);
      expect(Object.fromEntries(responses.map((r) => [r.studentNumber, r.verdict]))).toEqual({ 1: 'ok', 2: 'ok', 3: 'empty_seat', 4: 'no_response' });

      const status = async (id: string) => (await t.container.attendance.get(id)).status;
      expect([await status(a.id), await status(b.id), await status(c.id), await status(d.id)]).toEqual(['present', 'present', 'flagged', 'flagged']);
      expect((await t.container.attendance.get(c.id)).note).toMatch(/מקום ריק/);
      expect((await t.ports.challengeRepo.get(ch.id))?.status).toBe('closed');
    });

    it('rejects a second tap, late taps, and students who were not checked in when it started', async () => {
      await checkIn('1');
      const { headcount } = await t.container.challenges.snapHeadcount(session, photo);
      const ch = await t.container.challenges.launch(session, 'visual_ping', headcount.id);
      t.clock.advance(1_000);
      const late = await checkIn('9');
      const m = t.container.challenges;

      await m.submitResponse(ch.id, { id: 'u1', studentNumber: '1' }, { tap: SEAT[0] });
      await expect(m.submitResponse(ch.id, { id: 'u1', studentNumber: '1' }, { tap: SEAT[1] })).rejects.toMatchObject({ code: 'ALREADY_ANSWERED' });
      await expect(m.submitResponse(ch.id, { id: 'u9', studentNumber: late.studentNumber }, { tap: SEAT[1] })).rejects.toMatchObject({ code: 'NOT_ELIGIBLE' });
      t.clock.advance(46_000);
      await expect(m.submitResponse(ch.id, { id: 'u1', studentNumber: '1' }, { tap: SEAT[0] })).rejects.toMatchObject({ code: 'CHALLENGE_EXPIRED' });
    });

    it('only one active challenge per session; a headcount from another session is rejected', async () => {
      const { headcount } = await t.container.challenges.snapHeadcount(session, photo);
      await t.container.challenges.launch(session, 'visual_ping', headcount.id);
      await expect(t.container.challenges.launch(session, 'visual_ping', headcount.id)).rejects.toMatchObject({ code: 'CHALLENGE_ACTIVE' });

      const other = await t.container.sessions.start('lect1', { courseId: 'c1', title: 'Other' });
      await expect(t.container.challenges.launch(other, 'visual_ping', headcount.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });

    it('after class: on an ended lesson, a visual ping runs for a day and closes with the same verdicts', async () => {
      const [a, b] = [await checkIn('1'), await checkIn('2')];
      const { headcount } = await t.container.challenges.snapHeadcount(session, photo);
      const ended = await t.container.sessions.end(session);
      const m = t.container.challenges;
      await expect(m.launch(ended, 'visual_ping', headcount.id)).rejects.toMatchObject({ code: 'SESSION_ENDED' });
      await expect(m.launch(ended, 'visual_ping', undefined, { afterClass: true })).rejects.toMatchObject({ code: 'PHOTO_REQUIRED' });

      const ch = await m.launch(ended, 'visual_ping', headcount.id, { afterClass: true });
      expect(ch.expiresAt.getTime() - ch.startedAt.getTime()).toBe(AFTER_CLASS_SEC * 1000);
      t.clock.advance(3 * 3600_000); // hours later, from home
      await m.submitResponse(ch.id, { id: 'u1', studentNumber: '1' }, { tap: SEAT[0] });
      expect(await m.closeExpired()).toBe(0);
      t.clock.advance(AFTER_CLASS_SEC * 1000);
      expect(await m.closeExpired()).toBe(1);
      expect((await t.container.attendance.get(a.id)).status).toBe('present');
      expect((await t.container.attendance.get(b.id)).status).toBe('flagged'); // no answer: the lecturer decides
    });

    it('after class: the check closes before its photo is deleted, and none starts once it is gone', async () => {
      await checkIn('1');
      const { headcount } = await t.container.challenges.snapHeadcount(session, photo);
      const ended = await t.container.sessions.end(session);
      const m = t.container.challenges;
      t.clock.advance(20 * 3600_000);
      const ch = await m.launch(ended, 'visual_ping', headcount.id, { afterClass: true });
      expect(ch.expiresAt.getTime() - ended.endedAt!.getTime()).toBe(PHOTO_HOURS_AFTER_LESSON * 3600_000);
      await m.closeExpired();
      t.clock.advance(5 * 3600_000);
      await m.closeExpired();
      expect(await t.container.sessions.purgeOldPhotos()).toBe(1);
      await expect(m.launch(ended, 'visual_ping', headcount.id, { afterClass: true })).rejects.toMatchObject({ code: 'PHOTO_GONE' });
    });

    it('lecturer can close early (force)', async () => {
      await checkIn('1');
      const { headcount } = await t.container.challenges.snapHeadcount(session, photo);
      const ch = await t.container.challenges.launch(session, 'visual_ping', headcount.id);
      const verdicts = await t.container.challenges.close(ch.id, true);
      expect(Object.fromEntries(verdicts)).toEqual({ 1: 'no_response' });
    });
  });

  it('lecturer confirm restores a flagged record; flag never resurrects a removed one', async () => {
    const a = await checkIn('1');
    await t.container.attendance.flag(a.id, 'x');
    expect((await t.container.attendance.confirm(a.id)).status).toBe('present');
    await t.container.attendance.remove(a.id, 'gone');
    expect((await t.container.attendance.flag(a.id, 'y')).status).toBe('removed');
    expect(await t.container.attendance.presentCount(session.id)).toBe(0);
  });

  it('T0 sanity: fixtures use a fixed clock', () => {
    expect(t.clock.now()).toEqual(T0);
  });
});
