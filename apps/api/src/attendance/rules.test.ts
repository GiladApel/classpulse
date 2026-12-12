import { beforeEach, describe, expect, it } from 'vitest';
import { FixedClock } from '../infra/Clock.js';
import { InMemoryAttendanceRepository } from '../infra/memory/InMemoryAttendanceRepository.js';
import { makeCtx, makeSession, T0 } from '../test/fixtures.js';
import { DeviceBindingRule } from './DeviceBindingRule.js';
import { DuplicateStudentRule } from './DuplicateStudentRule.js';
import { QrTokenService } from './QrTokenService.js';
import { SessionActiveRule } from './SessionActiveRule.js';
import { TokenRule } from './TokenRule.js';
import type { AttendanceRecord } from './types.js';

const record = (over: Partial<AttendanceRecord> = {}): Omit<AttendanceRecord, 'id'> => ({
  sessionId: 'sess1',
  studentNumber: '123456789',
  studentName: 'דנה',
  deviceId: 'dev-1',
  checkedInAt: T0,
  method: 'qr',
  status: 'present',
  note: '',
  ...over,
});

describe('TokenRule', () => {
  const clock = new FixedClock(T0);
  const qr = new QrTokenService(clock);
  const rule = new TokenRule(qr);
  const session = makeSession();

  it('passes a fresh token', async () => {
    const token = qr.issue(session.id, session.qrSecret);
    expect((await rule.check(makeCtx({ token }))).kind).toBe('pass');
  });

  it('rejects an expired token with a Hebrew message', async () => {
    const token = qr.issue(session.id, session.qrSecret);
    clock.advance(25_000);
    const r = await rule.check(makeCtx({ token }));
    expect(r).toMatchObject({ kind: 'reject', code: 'TOKEN_EXPIRED' });
    expect(r.message).toMatch(/סרקו שוב/);
    clock.advance(-25_000);
  });

  it('rejects a token issued for another session', async () => {
    const token = qr.issue('other', session.qrSecret);
    expect(await rule.check(makeCtx({ token }))).toMatchObject({ kind: 'reject', code: 'TOKEN_INVALID' });
  });
});

describe('SessionActiveRule', () => {
  it('passes active, rejects ended', async () => {
    const rule = new SessionActiveRule();
    expect((await rule.check(makeCtx())).kind).toBe('pass');
    const ended = makeCtx({ session: makeSession({ status: 'ended' }) });
    expect(await rule.check(ended)).toMatchObject({ kind: 'reject', code: 'SESSION_ENDED' });
  });
});

describe('DuplicateStudentRule', () => {
  let repo: InMemoryAttendanceRepository;
  beforeEach(() => (repo = new InMemoryAttendanceRepository()));

  it('passes the first check-in', async () => {
    expect((await new DuplicateStudentRule(repo).check(makeCtx())).kind).toBe('pass');
  });

  it('rejects a second check-in and points at the existing record', async () => {
    const existing = await repo.create(record());
    const r = await new DuplicateStudentRule(repo).check(makeCtx());
    expect(r).toMatchObject({ kind: 'reject', code: 'ALREADY_CHECKED_IN', data: { recordId: existing.id } });
  });

  it('rejects a student whose record was removed by the lecturer', async () => {
    await repo.create(record({ status: 'removed' }));
    expect(await new DuplicateStudentRule(repo).check(makeCtx())).toMatchObject({ code: 'REMOVED' });
  });
});

describe('DeviceBindingRule', () => {
  let repo: InMemoryAttendanceRepository;
  beforeEach(() => (repo = new InMemoryAttendanceRepository()));

  it('passes the same student on the same device', async () => {
    await repo.create(record());
    expect((await new DeviceBindingRule(repo).check(makeCtx())).kind).toBe('pass');
  });

  it('rejects another student on an already-used device', async () => {
    await repo.create(record({ studentNumber: '999999999' }));
    expect(await new DeviceBindingRule(repo).check(makeCtx())).toMatchObject({ kind: 'reject', code: 'DEVICE_IN_USE' });
  });

  it('rejects a missing device id', async () => {
    expect(await new DeviceBindingRule(repo).check(makeCtx({ deviceId: '' }))).toMatchObject({ code: 'DEVICE_MISSING' });
  });
});
