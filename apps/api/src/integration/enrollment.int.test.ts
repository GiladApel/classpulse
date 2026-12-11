import type { RecordModel } from 'pocketbase';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Course } from '../attendance/types.js';
import { MAX_LESSON_HOURS } from '../attendance/SessionService.js';
import { createHarness, type Harness, type TestUser } from './harness.js';

describe('Integration: roster and timetable access against real PocketBase', () => {
  let h: Harness;
  let course: Course;
  let other: RecordModel; // a second course of the same lecturer
  let s1: string;
  let enrolled: TestUser; // on the roster, never attended
  let otherCourseOnly: TestUser; // on the other course's roster
  let outsider: TestUser;

  beforeAll(async () => {
    h = await createHarness();
    course = await h.container.sessions.getCourse(h.course.id);
    other = await h.admin.collection('courses').create({ code: `INT2${h.run}`, name: 'Other', lecturer: h.lecturer.record.id });
    [enrolled, otherCourseOnly, outsider] = [
      await h.makeUser('student', h.studentNo()),
      await h.makeUser('student', h.studentNo()),
      await h.makeUser('student', h.studentNo()),
    ];
    await h.container.courses.importRoster(course, { text: `${enrolled.record.student_id} רשום\n999999998 עוד מישהו` });
    await h.container.courses.enroll(await h.container.sessions.getCourse(other.id), { studentNumber: otherCourseOnly.record.student_id, name: 'אחר' });
    await h.container.courses.setTimetable(course, [{ weekday: 0, starts: '10:00', ends: '12:00', room: '305' }]);

    s1 = (await h.startSession()).id;
    await h.call(h.lecturer, 'POST', `/sessions/${s1}/practice`, { question: 'למה Observer?' });
    await h.call(h.lecturer, 'POST', `/sessions/${s1}/materials`, { title: 'שקפים', url: 'https://example.com/slides' });
    const poll = (await h.call(h.lecturer, 'POST', `/sessions/${s1}/polls`, { question: 'Q', options: ['a', 'b'], open: true })).body;
    await h.call(h.lecturer, 'POST', `/polls/${poll.id}/close`);
  });

  afterAll(async () => {
    await h?.admin.collection('courses').delete(other.id).catch(() => {});
    await h?.cleanup();
  });

  const list = (u: TestUser, collection: string, filter: string) => u.pb.collection(collection).getFullList({ filter });

  it('an enrolled student who never attended reads the lecture content; others in or out of the course do not', async () => {
    const bySession = `session = "${s1}"`;
    for (const name of ['practice_questions', 'materials', 'polls']) {
      expect(await list(enrolled, name, bySession)).toHaveLength(1);
      expect(await list(otherCourseOnly, name, bySession)).toEqual([]);
      expect(await list(outsider, name, bySession)).toEqual([]);
    }
  });

  it('a student sees only their own roster row; the lecturer sees the whole roster', async () => {
    const mine = await list(enrolled, 'enrollments', `course = "${course.id}"`);
    expect(mine.map((e) => e.student_number)).toEqual([enrolled.record.student_id]);
    expect(await list(outsider, 'enrollments', `course = "${course.id}"`)).toEqual([]);
    expect(await list(h.lecturer, 'enrollments', `course = "${course.id}"`)).toHaveLength(2);
  });

  it('the timetable is visible to members and the lecturer only', async () => {
    const byCourse = `course = "${course.id}"`;
    expect((await list(enrolled, 'course_slots', byCourse)).map((s) => [s.weekday, s.starts, s.ends, s.room])).toEqual([[0, '10:00', '12:00', '305']]);
    expect(await list(h.lecturer, 'course_slots', byCourse)).toHaveLength(1);
    expect(await list(otherCourseOnly, 'course_slots', byCourse)).toEqual([]);
    expect(await list(outsider, 'course_slots', byCourse)).toEqual([]);
  });

  it('a roster row by email opens the course only to the student who signs in with that email, once linked', async () => {
    // Neither user has a student key yet, and the new row's key is empty: an empty key must never match an empty key.
    const newcomer = await h.makeUser('student');
    const stranger = await h.makeUser('student');
    // As if the lecturer uploaded the roster before this student ever signed in (enroll() would link her at once).
    await h.admin.collection('enrollments').create({ course: course.id, email: newcomer.record.email, student_number: '', name: 'חדשה', added_at: new Date().toISOString() });
    const bySession = `session = "${s1}"`;
    for (const u of [newcomer, stranger]) {
      expect(await list(u, 'polls', bySession)).toEqual([]);
      expect(await list(u, 'enrollments', `course = "${course.id}"`)).toEqual([]);
    }

    const linked = await h.call(newcomer, 'POST', '/me/link');
    expect(linked.body).toMatchObject({ courses: 1 });
    expect(await list(newcomer, 'polls', bySession)).toHaveLength(1);
    expect((await list(newcomer, 'enrollments', `course = "${course.id}"`)).map((e) => e.email)).toEqual([newcomer.record.email]);
    expect(await list(stranger, 'polls', bySession)).toEqual([]);
  });

  it('roster and timetable are written only through the API', async () => {
    await expect(
      outsider.pb.collection('enrollments').create({ course: course.id, student_number: outsider.record.student_id, added_at: new Date().toISOString() }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(h.lecturer.pb.collection('course_slots').create({ course: course.id, weekday: 1, starts: '08:00', ends: '09:00' })).rejects.toMatchObject({
      status: 403,
    });
  });

  it('deleting a course removes its lessons, attendance, posts, roster and timetable', async () => {
    const doomed = (await h.call(h.lecturer, 'POST', '/courses', { code: `DEL${h.run}`, name: 'למחיקה' })).body;
    const s = (await h.call(h.lecturer, 'POST', '/sessions', { courseId: doomed.id, title: 'L1', geofenceMode: 'lenient', geofenceRadiusM: 50 })).body;
    const record = await h.checkIn(s.id, enrolled);
    await h.call(enrolled, 'POST', `/courses/${doomed.id}/posts`, { text: 'שאלה בפורום' });
    await h.call(h.lecturer, 'POST', `/courses/${doomed.id}/enrollments`, { studentNumber: enrolled.record.student_id });
    await h.call(h.lecturer, 'PUT', `/courses/${doomed.id}/timetable`, { slots: [{ weekday: 1, starts: '10:00', ends: '12:00' }] });

    expect((await h.call(h.lecturer, 'DELETE', `/courses/${doomed.id}`)).body.code).toBe('SESSION_ACTIVE');
    await h.call(h.lecturer, 'POST', `/sessions/${s.id}/end`);
    expect((await h.call(h.lecturer, 'DELETE', `/courses/${doomed.id}`)).status).toBe(200);

    const left = async (collection: string, filter: string) => (await h.admin.collection(collection).getFullList({ filter })).length;
    const byCourse = `course = "${doomed.id}"`;
    expect([
      await left('courses', `id = "${doomed.id}"`),
      await left('sessions', byCourse),
      await left('attendance_records', `id = "${record.id}"`),
      await left('feed_posts', byCourse),
      await left('enrollments', byCourse),
      await left('course_slots', byCourse),
    ]).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('a lesson left open for more than MAX_LESSON_HOURS is ended by the timer query', async () => {
    const s = await h.startSession();
    const startedAt = new Date(Date.now() - (MAX_LESSON_HOURS + 1) * 3600_000);
    await h.admin.collection('sessions').update(s.id, { started_at: startedAt.toISOString() });
    expect(await h.container.sessions.endForgotten()).toBeGreaterThanOrEqual(1);
    const rec = await h.admin.collection('sessions').getOne(s.id);
    expect(rec.status).toBe('ended');
    expect(new Date(rec.ended_at.replace(' ', 'T')).getTime()).toBe(startedAt.getTime() + MAX_LESSON_HOURS * 3600_000);
  });
});
