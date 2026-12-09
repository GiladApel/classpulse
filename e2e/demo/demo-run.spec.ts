import { expect, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import PocketBase from 'pocketbase';
import { CLASSROOM, makeClass, metersNorth, PB_URL } from '../support';

// The demo timeline on the local copy with 1 lecturer and 8 synthetic students, through the same API the phones use
// (mock AI). Every number it reports is counted back from the system, then written to docs/assets/demo-run.json for
// the demo plan §5. Run with `npm run demo:run`.
const API = 'http://127.0.0.1:8788';
const OUT = fileURLToPath(new URL('../../docs/assets/demo-run.json', import.meta.url));
const NAMES = ['דנה כהן', 'אבי לוי', 'נועה מזרחי', 'איתי פרץ', 'מאיה ביטון', 'יואב שפירא', 'שירה אזולאי', 'עומר דהן'];

let klass: Awaited<ReturnType<typeof makeClass>>;
test.beforeAll(async () => {
  klass = await makeClass('demo-run', NAMES);
});
test.afterAll(async () => klass?.cleanup());

const clients = new Map<string, PocketBase>();
async function signIn(email: string) {
  const pb = new PocketBase(PB_URL);
  await pb.collection('users').authWithPassword(email, 'e2e-pass-1234');
  clients.set(email, pb);
  return async <T = unknown>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> => {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${pb.authStore.token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: (res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text) as T };
  };
}

const at = (p: { latitude: number; longitude: number; accuracy: number }) => ({ lat: p.latitude, lng: p.longitude, accuracyM: p.accuracy });

test('demo run: 8 students through check-in, I am lost, questions, a poll, the end of the lesson and the export', async () => {
  test.setTimeout(5 * 60_000);
  const lecturer = await signIn(klass.lecturer.email);
  const students = await Promise.all(klass.students.map((s) => signIn(s.email)));

  const started = await lecturer<{ id: string }>('POST', '/sessions', {
    courseId: klass.courseId,
    title: 'הרצאה 5 · תבניות עיצוב',
    location: at(CLASSROOM),
    geofenceMode: 'lenient',
    geofenceRadiusM: 150,
  });
  const sessionId = started.body.id;

  // Check-in: 7 in the room, the 8th 400 m away (accepted and flagged by the lenient check).
  for (const [i, s] of students.entries()) {
    const { body: qr } = await lecturer<{ token: string }>('GET', `/sessions/${sessionId}/qr`);
    const r = await s('POST', '/checkins', { token: qr.token, deviceId: `demo-device-${i}`, location: at(metersNorth(i === 7 ? 400 : 20)) });
    expect(r.status).toBe(201);
  }

  // I'm lost: 3 of them, one with a note that becomes an anonymous question.
  for (const s of students.slice(0, 3)) await s('POST', `/sessions/${sessionId}/lost`);
  const { body: confusion } = await lecturer<{ lost: number; present: number }>('GET', `/sessions/${sessionId}/confusion`);
  await students[0]('POST', `/sessions/${sessionId}/posts`, { text: 'לא הבנתי את ההבדל בין Strategy ל-State', anonymous: true });
  const { body: q2 } = await students[1]<{ id: string }>('POST', `/sessions/${sessionId}/posts`, { text: 'אפשר עוד דוגמה ל-Observer?', anonymous: false });
  for (const s of students.slice(2, 7)) await s('POST', `/posts/${q2.id}/votes`);
  await lecturer('POST', `/posts/${q2.id}/answer`, { text: 'כן, בתחילת השיעור הבא' });

  // A poll: 8 votes, the correct answer revealed on close.
  const { body: poll } = await lecturer<{ id: string }>('POST', `/sessions/${sessionId}/polls`, {
    question: 'איזו תבנית מפרידה בין יצירת אובייקט לשימוש בו?',
    options: ['Factory', 'Observer', 'Adapter', 'Singleton'],
    correctIndex: 0,
    open: true,
    durationSec: 120,
  });
  const choices = [0, 0, 0, 0, 0, 1, 1, 2];
  for (const [i, s] of students.entries()) await s('POST', `/polls/${poll.id}/votes`, { optionIndex: choices[i] });
  const { body: closed } = await lecturer<{ counts: number[]; total: number }>('POST', `/polls/${poll.id}/close`);

  // The end of the lesson: 5 anonymous comments, then the lecturer's export.
  await lecturer('POST', `/sessions/${sessionId}/end`);
  const ratings = ['clear', 'clear', 'too_fast', 'clear', 'unclear'];
  for (const [i, rating] of ratings.entries()) await students[i]('POST', `/sessions/${sessionId}/feedback`, { rating, comment: i === 2 ? 'החלק על Observer היה מהיר' : '' });
  const { body: feedback } = await lecturer<{ responses: number; counts: Record<string, number> }>('GET', `/sessions/${sessionId}/feedback`);
  const { body: csv } = await lecturer<string>('GET', `/sessions/${sessionId}/export?format=csv`);

  // Counted with the lecturer's own access, i.e. what the lecturer's screens show.
  const pb = clients.get(klass.lecturer.email)!;
  const records = await pb.collection('attendance_records').getFullList({ filter: pb.filter('session = {:s}', { s: sessionId }) });
  const posts = await pb.collection('feed_posts').getFullList({ filter: pb.filter('session = {:s}', { s: sessionId }) });

  const results = {
    ranAt: new Date().toISOString().slice(0, 10),
    setup: '1 lecturer and 8 synthetic students on the local copy, mock AI, through the API the phones use',
    attendance: { checkedIn: records.length, present: records.filter((r) => r.status === 'present').length, flaggedByLocation: records.filter((r) => r.geo_flag).length },
    lost: confusion,
    questions: { posts: posts.length, anonymous: posts.filter((p) => p.anonymous).length, topVotes: Math.max(...posts.map((p) => p.votes)), answered: posts.filter((p) => p.answer).length },
    poll: { votes: closed.total, counts: closed.counts, correctShare: Math.round((closed.counts[0] / closed.total) * 100) },
    feedback: { responses: feedback.responses, counts: feedback.counts },
    export: { csvRows: csv.trim().split('\n').length - 1 },
  };
  writeFileSync(OUT, JSON.stringify(results, null, 2) + '\n');
  console.log(JSON.stringify(results, null, 2));

  expect(results.attendance.checkedIn).toBe(8);
  expect(results.attendance.flaggedByLocation).toBe(1);
  expect(results.poll.votes).toBe(8);
  expect(results.export.csvRows).toBe(8);
});
