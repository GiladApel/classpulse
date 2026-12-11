import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import type { FixedClock } from './infra/Clock.js';
import { makeTestPorts, USERS } from './test/testContainer.js';

describe('HTTP: backchannel + polls', () => {
  let app: ReturnType<typeof createApp>;
  let clock: FixedClock;
  let sessionId: string;

  const call = async (who: keyof typeof USERS, method: string, path: string, body?: unknown) => {
    const isForm = body instanceof FormData;
    const res = await app.request(path, {
      method,
      headers: { Authorization: `Bearer ${who}`, ...(isForm ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };

  const checkIn = async (who: keyof typeof USERS) => {
    const { token } = (await call('lect', 'GET', `/sessions/${sessionId}/qr`)).body;
    return (await call(who, 'POST', '/checkins', { token, deviceId: `dev-${who}` })).body.record;
  };

  beforeEach(async () => {
    const t = makeTestPorts();
    clock = t.clock;
    app = createApp(t.container);
    sessionId = (await call('lect', 'POST', '/sessions', { courseId: 'c1', title: 'L', geofenceMode: 'lenient', geofenceRadiusM: 50 })).body.id;
  });

  it("I'm lost: course members only, cooldown, lecturer-only level", async () => {
    await checkIn('dana');
    await checkIn('avi');
    expect((await call('rina', 'POST', `/sessions/${sessionId}/lost`)).body.code).toBe('NOT_IN_COURSE');
    expect((await call('fresh', 'POST', `/sessions/${sessionId}/lost`)).body.code).toBe('ONBOARDING_REQUIRED');
    expect((await call('dana', 'POST', `/sessions/${sessionId}/lost`)).body).toEqual({ accepted: true, retryInSec: 60 });
    clock.advance(5000);
    expect((await call('dana', 'POST', `/sessions/${sessionId}/lost`)).body).toEqual({ accepted: false, retryInSec: 55 });

    expect((await call('dana', 'GET', `/sessions/${sessionId}/confusion`)).status).toBe(403);
    expect((await call('lect', 'GET', `/sessions/${sessionId}/confusion`)).body).toEqual({ lost: 1, present: 2, ratio: 0.5, windowSec: 120 });
  });

  it('feed: anonymous post hides the author, upvote once, lecturer marks answered', async () => {
    await checkIn('dana');
    await checkIn('avi');
    const post = await call('dana', 'POST', `/sessions/${sessionId}/posts`, { text: '  מה ההבדל בין Strategy ל-State? ', anonymous: true });
    expect(post.status).toBe(201);
    expect(post.body).toMatchObject({ text: 'מה ההבדל בין Strategy ל-State?', displayName: null, anonymous: true });
    expect(JSON.stringify(post.body)).not.toMatch(/u1|111111111|דנה/);

    expect((await call('dana', 'POST', `/sessions/${sessionId}/posts`, { text: 'x'.repeat(501) })).status).toBe(400);
    expect((await call('dana', 'POST', `/sessions/${sessionId}/posts`, { text: 'x', anonymous: 'yes' })).status).toBe(400);

    expect((await call('avi', 'POST', `/posts/${post.body.id}/votes`)).status).toBe(201);
    expect((await call('avi', 'POST', `/posts/${post.body.id}/votes`)).body.code).toBe('ALREADY_VOTED');

    expect((await call('avi', 'POST', `/posts/${post.body.id}/answered`, { answered: true })).status).toBe(403);
    const answered = await call('lect', 'POST', `/posts/${post.body.id}/answered`, { answered: true });
    expect(answered.body).toMatchObject({ answered: true, votes: 1 });

    // The lecturer may hold questions until after class; "I'm lost" still works.
    expect((await call('dana', 'PUT', `/sessions/${sessionId}/questions`, { paused: true })).status).toBe(403);
    expect((await call('lect', 'PUT', `/sessions/${sessionId}/questions`, { paused: 'yes' })).status).toBe(400);
    expect((await call('lect', 'PUT', `/sessions/${sessionId}/questions`, { paused: true })).body.questionsPaused).toBe(true);
    expect((await call('avi', 'POST', `/sessions/${sessionId}/posts`, { text: 'עכשיו?' })).body.code).toBe('QUESTIONS_PAUSED');
    expect((await call('avi', 'POST', `/sessions/${sessionId}/lost`)).body.accepted).toBe(true);
    expect((await call('lect', 'PUT', `/sessions/${sessionId}/questions`, { paused: false })).body.questionsPaused).toBe(false);
    expect((await call('avi', 'POST', `/sessions/${sessionId}/posts`, { text: 'עכשיו?' })).status).toBe(201);

    // After class, questions go to the course forum (FR-BC-02); the lecturer still answers the lesson's questions.
    await call('lect', 'POST', `/sessions/${sessionId}/end`);
    expect((await call('avi', 'POST', `/sessions/${sessionId}/posts`, { text: 'שאלה אחרי השיעור' })).body.code).toBe('SESSION_ENDED');
    expect((await call('avi', 'POST', `/sessions/${sessionId}/lost`)).body.code).toBe('SESSION_ENDED');
    expect((await call('lect', 'POST', `/posts/${post.body.id}/answer`, { text: 'Strategy בוחר; State משתנה' })).body.answer).toBe('Strategy בוחר; State משתנה');

    const general = await call('avi', 'POST', '/courses/c1/posts', { text: 'שאלה אחרי השיעור', anonymous: false });
    expect(general).toMatchObject({ status: 201, body: { courseId: 'c1', sessionId: null, displayName: USERS.avi.name } });
    expect((await call('avi', 'POST', '/courses/c1/posts', { text: '' })).status).toBe(400);
    expect((await call('rina', 'POST', '/courses/c1/posts', { text: 'x' })).body.code).toBe('NOT_IN_COURSE');
    expect((await call('dana', 'POST', `/posts/${general.body.id}/votes`)).status).toBe(201);
    expect((await call('dana', 'POST', `/posts/${general.body.id}/answer`, { text: 'x' })).status).toBe(403);
    expect((await call('lect', 'POST', `/posts/${general.body.id}/answer`, { text: 'תשובה' })).body).toMatchObject({ answer: 'תשובה', answered: true });
  });

  it('poll from a slide: AI drafts → create (open) → vote → close reveals the answer', async () => {
    await checkIn('dana');
    await checkIn('avi');
    const form = new FormData();
    form.set('slide', new File([new Uint8Array([1, 2, 3])], 'slide.png', { type: 'image/png' }));
    expect((await call('dana', 'POST', '/polls/drafts', form)).status).toBe(403);
    expect((await call('lect', 'POST', '/polls/drafts', new FormData())).status).toBe(400);
    const { drafts } = (await call('lect', 'POST', '/polls/drafts', form)).body;
    expect(drafts).toHaveLength(3);

    const poll = await call('lect', 'POST', `/sessions/${sessionId}/polls`, { ...drafts[0], source: 'ai', open: true });
    expect(poll.status).toBe(201);
    expect(poll.body).toMatchObject({ status: 'open', source: 'ai', correctIndex: 0 });

    expect((await call('dana', 'POST', `/polls/${poll.body.id}/votes`, { optionIndex: 0 })).status).toBe(201);
    expect((await call('avi', 'POST', `/polls/${poll.body.id}/votes`, { optionIndex: 2 })).status).toBe(201);
    expect((await call('avi', 'POST', `/polls/${poll.body.id}/votes`, { optionIndex: 1 })).body.code).toBe('ALREADY_VOTED');
    expect((await call('rina', 'POST', `/polls/${poll.body.id}/votes`, { optionIndex: 1 })).body.code).toBe('NOT_IN_COURSE');

    // A timed poll: the closing time is set and returned.
    const timed = await call('lect', 'POST', `/sessions/${sessionId}/polls`, { question: 'מהר?', options: ['כן', 'לא'], open: true, durationSec: 120 });
    expect(new Date(timed.body.closesAt).getTime() - clock.now().getTime()).toBe(120_000);
    expect((await call('lect', 'POST', `/sessions/${sessionId}/polls`, { question: 'x', options: ['a', 'b'], open: true, durationSec: 5 })).body.code).toBe('INVALID_DURATION');
    expect((await call('dana', 'POST', `/polls/${poll.body.id}/close`)).status).toBe(403);
    expect((await call('lect', 'POST', `/polls/${poll.body.id}/close`)).body).toEqual({ counts: [1, 0, 1, 0], total: 2, correctIndex: 0 });
  });

  it('poll validation', async () => {
    const yn = await call('lect', 'POST', `/sessions/${sessionId}/polls`, { question: 'ברור?', options: ['כן', 'לא'] });
    expect(yn.body).toMatchObject({ status: 'draft', source: 'manual', options: ['כן', 'לא'], correctIndex: null });
    expect((await call('lect', 'POST', `/sessions/${sessionId}/polls`, { question: 'q', options: ['a', 'b'], source: 'template' })).status).toBe(400);
    expect((await call('lect', 'POST', `/sessions/${sessionId}/polls`, { question: 'q', options: 'a,b' })).status).toBe(400);
    expect((await call('lect', 'POST', `/sessions/${sessionId}/polls`, { question: 'q', options: ['a'] })).body.code).toBe('INVALID_POLL');
    expect((await call('dana', 'POST', `/sessions/${sessionId}/polls`, { question: 'q', options: ['a', 'b'] })).status).toBe(403);
    expect((await call('lect', 'POST', `/polls/${yn.body.id}/open`)).body.status).toBe('open');
  });

  it("a student enrolled in the course takes part from home without checking in: questions, upvotes, polls and I'm lost", async () => {
    await checkIn('dana');
    expect((await call('rina', 'POST', `/sessions/${sessionId}/posts`, { text: 'שאלה מהבית', anonymous: false })).body.code).toBe('NOT_IN_COURSE');
    expect((await call('lect', 'POST', '/courses/c1/enrollments', { studentNumber: '444444444', name: 'רינה' })).status).toBe(201);

    const post = await call('rina', 'POST', `/sessions/${sessionId}/posts`, { text: 'שאלה מהבית', anonymous: false });
    expect(post.status).toBe(201);
    expect((await call('rina', 'POST', `/posts/${post.body.id}/votes`)).body.code).toBe('OWN_POST');
    const danas = await call('dana', 'POST', `/sessions/${sessionId}/posts`, { text: 'שאלה מהכיתה', anonymous: true });
    expect((await call('rina', 'POST', `/posts/${danas.body.id}/votes`)).status).toBe(201);
    expect((await call('rina', 'POST', `/sessions/${sessionId}/lost`)).body).toEqual({ accepted: true, retryInSec: 60 });
    const poll = await call('lect', 'POST', `/sessions/${sessionId}/polls`, { question: 'מה נכון?', options: ['א', 'ב'], correctIndex: 0, source: 'manual', open: true });
    expect((await call('rina', 'POST', `/polls/${poll.body.id}/votes`, { optionIndex: 0 })).status).toBe(201);
    // Attendance is still only by the QR in the room.
    expect((await call('lect', 'GET', `/sessions/${sessionId}/confusion`)).body).toMatchObject({ lost: 1, present: 1 });
  });
});
