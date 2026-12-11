import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness, type TestUser } from './harness.js';

describe('Integration: admin roles against real PocketBase', () => {
  let h: Harness;
  let student: TestUser;
  let other: TestUser;

  beforeAll(async () => {
    h = await createHarness();
    [student, other] = [await h.makeUser('student', h.studentNo()), await h.makeUser('student', h.studentNo())];
  });

  afterAll(async () => {
    await h?.cleanup();
  });

  it('the admin role change is written by the API; a user still cannot change their own role', async () => {
    const admins = h.container.admins;
    const promoted = await admins.setRole(h.lecturer.record.id, student.record.id, 'lecturer');
    expect(promoted.role).toBe('lecturer');
    expect((await h.admin.collection('users').getOne(student.record.id)).role).toBe('lecturer');
    await admins.setRole(h.lecturer.record.id, student.record.id, 'student');
    await expect(other.pb.collection('users').update(other.record.id, { role: 'lecturer' })).rejects.toHaveProperty('status');
  });

  it('counts what a user left across the collections and deletes only an unused account', async () => {
    const admins = h.container.admins;
    const session = await h.startSession();
    await h.checkIn(session.id, student);
    await expect(admins.remove(h.lecturer.record.id, h.lecturer.record.id)).rejects.toMatchObject({ code: 'OWN_ACCOUNT' });
    await expect(admins.remove(other.record.id, h.lecturer.record.id)).rejects.toMatchObject({ code: 'USER_HAS_DATA', message: expect.stringContaining('קורס אחד') });
    await expect(admins.remove(h.lecturer.record.id, student.record.id)).rejects.toMatchObject({ message: expect.stringContaining('רשומת נוכחות אחת') });

    const unused = await h.makeUser('student');
    await admins.remove(h.lecturer.record.id, unused.record.id);
    await expect(h.admin.collection('users').getOne(unused.record.id)).rejects.toHaveProperty('status', 404);
    await h.call(h.lecturer, 'POST', `/sessions/${session.id}/end`);
  });
});
