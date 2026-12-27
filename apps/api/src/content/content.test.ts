import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { HomeworkGuideGenerator } from '../ai/HomeworkGuideGenerator.js';
import { HomeworkReviewer } from '../ai/HomeworkReviewer.js';
import { LectureCoach } from '../ai/LectureCoach.js';
import { LectureSummarizer } from '../ai/LectureSummarizer.js';
import { LLMBusyError, LLMOutputError } from '../ai/LLMProvider.js';
import { DEFAULT_FIXTURES, MockProvider } from '../ai/MockProvider.js';
import { BackgroundQueue } from '../infra/BackgroundQueue.js';
import { FixedClock } from '../infra/Clock.js';
import {
  InMemoryAssignmentRepository,
  InMemoryInsightsRepository,
  InMemoryRecordingRepository,
  InMemorySubmissionRepository,
} from '../infra/memory/InMemoryContentRepositories.js';
import { UploadStore } from '../infra/UploadStore.js';
import { DomainError } from '../shared/errors.js';
import { makeSession, minimalPdf, T0 } from '../test/fixtures.js';
import { HomeworkAnalysisService, MAX_CHECKS } from './HomeworkAnalysisService.js';
import { RecordingPipeline } from './RecordingPipeline.js';
import { SimilarityAnalyzer } from './SimilarityAnalyzer.js';
import { TextExtractor } from './TextExtractor.js';

const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: DomainError) => e.code);
const tempDir = () => mkdtemp(join(tmpdir(), 'cp-test-'));

describe('SimilarityAnalyzer', () => {
  it('returns each pair above the threshold once, most similar first', () => {
    const pairs = SimilarityAnalyzer.pairsAbove(new Map([['a', [1, 2, 3, 4]], ['b', [1, 2, 3, 4]], ['c', [7, 8, 9]], ['d', [1, 2, 3, 5]]]), 0.5);
    expect(pairs.map((p) => `${p.a}-${p.b}`)).toEqual(['a-b', 'a-d', 'b-d']);
    expect(pairs[0].similarity).toBe(1);
  });
});

describe('LectureSummarizer', () => {
  it('sorts chapters, drops malformed items and duplicate start times, caps questions at 5', async () => {
    const llm = new MockProvider({
      summarize_lecture: {
        tldr: ' סיכום ',
        chapters: [{ start: '10:00', title: 'ב', summary: '' }, { start: '00:00', title: 'א', summary: 's' }, { start: '10:00', title: 'כפול', summary: '' }, { start: 600, title: 'x' }, { title: 'no time' }, { start: '1:02:03', title: 'ג' }],
        concepts: [{ term: 'T', explanation: 'E' }, { term: '', explanation: 'x' }],
        questions: Array.from({ length: 7 }, (_, i) => ({ question: `q${i}`, answer: 'a' })),
      },
    });
    const s = await new LectureSummarizer(llm).summarize({ transcript: '00:00 hello' });
    expect(s.tldr).toBe('סיכום');
    expect(s.chapters.map((c) => [c.startSec, c.title])).toEqual([[0, 'א'], [600, 'ב'], [3723, 'ג']]);
    expect(s.concepts).toHaveLength(1);
    expect(s.questions).toHaveLength(5);
    expect(llm.calls[0].prompt).toContain('Transcript:\n00:00 hello');
    expect(llm.calls[0].files).toEqual([]);
  });

  it('media goes as an attachment; empty tldr or no chapters is an LLM error', async () => {
    const llm = new MockProvider();
    await new LectureSummarizer(llm).summarize({ media: { mimeType: 'video/mp4', path: '/tmp/x.mp4' } });
    expect(llm.calls[0].files).toEqual([{ mimeType: 'video/mp4', path: '/tmp/x.mp4' }]);
    expect(() => LectureSummarizer.validate({ tldr: '', chapters: [] })).toThrow(LLMOutputError);
    expect(() => LectureSummarizer.validate({ tldr: 'x', chapters: [] })).toThrow('no valid chapters');
  });
});

describe('UploadStore', () => {
  it('appends in order, ignores a repeated chunk, rejects a gap', async () => {
    const store = new UploadStore(await tempDir());
    expect(await store.append('r1', 0, Buffer.from('abc'))).toBe(3);
    expect(await store.append('r1', 0, Buffer.from('abc'))).toBe(3);
    expect(await store.append('r1', 5, Buffer.from('x'))).toBeNull();
    expect(await store.append('r1', 3, Buffer.from('de'))).toBe(5);
    await store.remove('r1');
    expect(await store.size('r1')).toBe(0);
    expect(() => store.path('../etc')).toThrow();
  });
});

describe('BackgroundQueue', () => {
  it('runs jobs in order and a failing job does not stop the next', async () => {
    const q = new BackgroundQueue();
    const ran: number[] = [];
    q.add('1', async () => void ran.push(1));
    q.add('2', async () => {
      throw new Error('boom');
    });
    q.add('3', async () => void ran.push(3));
    await q.idle();
    expect(ran).toEqual([1, 3]);
    expect(q.size).toBe(0);
  });
});

describe('RecordingPipeline', () => {
  let clock: FixedClock;
  let repo: InMemoryRecordingRepository;
  let uploads: UploadStore;
  let queue: BackgroundQueue;
  let llm: MockProvider;
  let lostAt: { at: Date; n: string }[];
  const session = makeSession({ startedAt: T0 });

  const pipeline = () =>
    new RecordingPipeline(
      repo,
      uploads,
      new LectureSummarizer(llm),
      new LectureCoach(llm),
      {
        session: async () => session,
        of: async () => ({ unansweredQuestions: [{ text: 'מה ההבדל בין State ל-Strategy?', upvotes: 4 }], polls: [], feedback: { responses: 1, counts: null } }),
        lessonsOf: async () => [session, makeSession({ id: 'sess2', title: 'L2', startedAt: new Date(T0.getTime() + 7 * 86_400_000) })],
      },
      {
        // Same bucketing contract as ConfusionMeter.series, from a fixed list of signals.
        series: async (_id, from, to, bucketSec = 60) => {
          const n = Math.ceil((to.getTime() - from.getTime()) / (bucketSec * 1000));
          return Array.from({ length: n }, (_, i) => ({
            t: new Date(from.getTime() + i * bucketSec * 1000),
            count: new Set(lostAt.filter((s) => Math.floor((s.at.getTime() - from.getTime()) / (bucketSec * 1000)) === i).map((s) => s.n)).size,
          }));
        },
      },
      { presentCount: async () => 10 },
      queue,
      clock,
    );

  beforeEach(async () => {
    clock = new FixedClock(T0);
    repo = new InMemoryRecordingRepository();
    uploads = new UploadStore(await tempDir());
    queue = new BackgroundQueue();
    llm = new MockProvider();
    lostAt = [];
  });

  it('chunked upload → queued → summary; the temp file is always deleted', async () => {
    const p = pipeline();
    const rec = await p.start(session, { filename: 'lecture.mp4', mimeType: 'video/mp4', sizeBytes: 6, offsetSec: 120 });
    expect(rec).toMatchObject({ kind: 'media', status: 'uploading', offsetSec: 120 });
    expect(await code(p.complete(rec))).toBe('UPLOAD_INCOMPLETE');
    expect(await p.appendChunk(rec, 0, Buffer.from('abc'))).toBe(3);
    expect(await code(p.appendChunk(rec, 5, Buffer.from('z')))).toBe('UPLOAD_GAP');
    expect(await code(p.appendChunk(rec, 3, Buffer.from('defg')))).toBe('UPLOAD_TOO_LONG');
    await p.appendChunk(rec, 3, Buffer.from('def'));
    expect((await p.complete(rec)).status).toBe('queued');
    await queue.idle();

    const done = await p.get(rec.id);
    expect(done.status).toBe('done');
    expect(done.summary?.chapters.length).toBeGreaterThan(0);
    expect(llm.calls[0].files?.[0]).toEqual({ mimeType: 'video/mp4', path: uploads.path(rec.id) });
    expect(await uploads.size(rec.id)).toBe(0);
    expect(await code(p.appendChunk(done, 6, Buffer.from('x')))).toBe('UPLOAD_CLOSED');

    // The lecturer's report read the same video, with the class signals as evidence.
    expect(done.coaching).toMatchObject({ scores: { clarity: 4, pace: 2, engagement: 3 } });
    expect(done.coaching!.tips[2].atSec).toBeNull();
    const coachCall = llm.calls.find((c) => c.task === 'coach_lecture')!;
    expect(coachCall.files?.[0]).toEqual({ mimeType: 'video/mp4', path: uploads.path(rec.id) });
    expect(coachCall.prompt).toContain('מה ההבדל בין State ל-Strategy?');
  });

  it("a failed report keeps the summary; the lecturer retries it from the summary; the course trend lists each lesson's scores", async () => {
    const fx = { ...DEFAULT_FIXTURES, coach_lecture: { tips: [] } as unknown };
    llm = new MockProvider(fx as typeof DEFAULT_FIXTURES);
    const p = pipeline();
    const rec = await p.start(session, { filename: 'lecture.txt', mimeType: 'text/plain', sizeBytes: 5, offsetSec: 0 });
    await p.appendChunk(rec, 0, Buffer.from('hello'));
    await p.complete(rec);
    await queue.idle();
    const failed = await p.get(rec.id);
    expect(failed).toMatchObject({ status: 'done', coaching: null, coachingError: expect.stringContaining('נסו שוב') });
    expect(failed.summary).not.toBeNull();
    expect(await p.coachingTrend(session.courseId)).toEqual([]);

    fx.coach_lecture = DEFAULT_FIXTURES.coach_lecture;
    const retried = await p.retryCoaching(failed);
    expect(retried).toMatchObject({ coachingError: '', coaching: { scores: { pace: 2 } } });
    expect(llm.calls.at(-1)!.prompt).toContain('[5:00] Strategy');
    expect(await p.coachingTrend(session.courseId)).toEqual([{ sessionId: session.id, title: session.title, startedAt: session.startedAt, scores: { clarity: 4, pace: 2, engagement: 3 } }]);
    expect(await code(p.retryCoaching(await p.start(session, { filename: 'l.mp4', mimeType: 'video/mp4', sizeBytes: 1, offsetSec: 0 })))).toBe('NOT_READY');
  });

  it('transcripts are sent as text; an LLM failure marks the recording failed and still deletes the file', async () => {
    llm = new MockProvider({ summarize_lecture: { tldr: '', chapters: [] } });
    const p = pipeline();
    const rec = await p.start(session, { filename: 'lecture.vtt', mimeType: '', sizeBytes: 5, offsetSec: 0 });
    expect(rec.kind).toBe('transcript');
    await p.appendChunk(rec, 0, Buffer.from('hello'));
    await p.complete(rec);
    await queue.idle();
    expect(llm.calls[0].prompt).toContain('Transcript:\nhello');
    expect(await p.get(rec.id)).toMatchObject({ status: 'failed', error: 'ה-AI החזיר סיכום לא תקין — נסו שוב' });
    expect(await uploads.size(rec.id)).toBe(0);
  });

  it('a busy AI says so, and a failed transcript asks for the transcript again, not for a transcript', async () => {
    llm = new MockProvider({ ...DEFAULT_FIXTURES, summarize_lecture: () => { throw new LLMBusyError(); } });
    const p = pipeline();
    const busy = await p.start(session, { filename: 'a.vtt', mimeType: '', sizeBytes: 1, offsetSec: 0 });
    await p.appendChunk(busy, 0, Buffer.from('x'));
    await p.complete(busy);
    await queue.idle();
    expect(await p.get(busy.id)).toMatchObject({ status: 'failed', error: 'שירות ה-AI עמוס כרגע — העלו שוב בעוד כמה דקות' });

    llm = new MockProvider({ ...DEFAULT_FIXTURES, summarize_lecture: () => { throw new Error('network'); } });
    const q = pipeline();
    const broken = await q.start(session, { filename: 'b.vtt', mimeType: '', sizeBytes: 1, offsetSec: 0 });
    await q.appendChunk(broken, 0, Buffer.from('x'));
    await q.complete(broken);
    await queue.idle();
    expect(await q.get(broken.id)).toMatchObject({ status: 'failed', error: 'העיבוד נכשל — העלו את התמליל שוב' });
  });

  it('rejects unsupported and oversized files', async () => {
    const p = pipeline();
    expect(await code(p.start(session, { filename: 'x.docx', mimeType: 'application/msword', sizeBytes: 5, offsetSec: 0 }))).toBe('UNSUPPORTED_FILE');
    expect(await code(p.start(session, { filename: 'x.txt', mimeType: 'text/plain', sizeBytes: 3 * 1024 * 1024, offsetSec: 0 }))).toBe('FILE_TOO_LARGE');
  });

  it('timeline shifts "lost" buckets onto the recording clock and names the chapter of each spike', async () => {
    const p = pipeline();
    const rec = await repo.create({
      ...(await p.start(session, { filename: 'l.mp4', mimeType: 'video/mp4', sizeBytes: 1, offsetSec: 120 })),
      status: 'done',
      summary: LectureSummarizer.validate(DEFAULT_FIXTURES.summarize_lecture as Record<string, unknown>),
    });
    // Recording started 2 min into the session; 3 students lost 23–24 min into the session = 21 min into the recording.
    const at = (min: number) => new Date(T0.getTime() + min * 60_000);
    lostAt = [{ at: at(23.2), n: '1' }, { at: at(23.5), n: '2' }, { at: at(23.9), n: '3' }, { at: at(23.95), n: '3' }, { at: at(40), n: '1' }];
    const ended = { ...session, endedAt: at(45) };
    const t = await p.timeline(ended, rec);
    expect(t.buckets[0]).toEqual({ t: 0, count: 0 }); // buckets entirely before the recording started are dropped
    expect(t.buckets.find((b) => b.t === 21 * 60)?.count).toBe(3);
    expect(t.spikes).toEqual([{ t: 1260, count: 3, chapter: 'State' }]);
  });

  it('publish only when done; restart recovery fails unfinished jobs', async () => {
    const p = pipeline();
    const rec = await p.start(session, { filename: 'l.mp4', mimeType: 'video/mp4', sizeBytes: 3, offsetSec: 0 });
    expect(await code(p.publish(rec, true))).toBe('NOT_READY');
    await p.appendChunk(rec, 0, Buffer.from('abc'));
    expect(await p.recoverInterrupted()).toBe(1);
    expect(await p.get(rec.id)).toMatchObject({ status: 'failed' });
    expect(await uploads.size(rec.id)).toBe(0);
  });
});

describe('HomeworkAnalysisService', () => {
  let assignments: InMemoryAssignmentRepository;
  let subs: InMemorySubmissionRepository;
  let insights: InMemoryInsightsRepository;
  let queue: BackgroundQueue;
  let clock: FixedClock;
  let llm: MockProvider;
  let fx: typeof DEFAULT_FIXTURES;
  let svc: HomeworkAnalysisService;
  const course = { id: 'c1', code: 'I2SE', name: 'הנדסת תוכנה', lecturerId: 'lect1' };
  const inCourse = new Set(['1', '2', '3', '4']);
  const student = (n: string) => ({ id: `u${n}`, studentNumber: n, name: `סטודנט ${n}` });
  const homeworkPdf = { data: Buffer.from('%PDF-1.4 homework'), filename: 'hw.pdf', mimeType: 'application/pdf' };
  const solution = (text = 'Strategy lets the algorithm change at runtime, unlike a long if/else chain in the client') => [
    { data: minimalPdf(text), filename: 'sol.pdf', mimeType: 'application/pdf' },
  ];
  const photo = [{ data: Buffer.from([0xff, 0xd8, 0xff]), filename: 'p1.jpg', mimeType: 'image/jpeg' }];

  const make = () =>
    new HomeworkAnalysisService(
      assignments,
      subs,
      insights,
      new TextExtractor(),
      new HomeworkGuideGenerator(llm),
      new HomeworkReviewer(llm),
      {
        requireMember: async (_c, n) => {
          if (!inCourse.has(n)) throw new DomainError('NOT_IN_COURSE', 'x');
        },
      },
      queue,
      clock,
    );

  const ready = async () => {
    const a = await svc.publish(course, { title: 'תרגיל 2', sessionId: 's1' }, homeworkPdf);
    await queue.idle();
    return svc.getAssignment(a.id);
  };

  beforeEach(() => {
    assignments = new InMemoryAssignmentRepository();
    subs = new InMemorySubmissionRepository();
    insights = new InMemoryInsightsRepository();
    assignments.onDelete = (id) => subs.removeByAssignment(id);
    queue = new BackgroundQueue();
    clock = new FixedClock(T0);
    fx = { ...DEFAULT_FIXTURES };
    llm = new MockProvider(fx);
    svc = make();
  });

  it('publish stores the PDF and reads it in the background into a hidden guide and a public outline', async () => {
    const a = await svc.publish(course, { title: '  תרגיל 2 ', sessionId: 's1' }, homeworkPdf);
    expect(a).toMatchObject({ title: 'תרגיל 2', sessionId: 's1', guideStatus: 'generating', outline: null });
    await queue.idle();
    const done = await svc.getAssignment(a.id);
    expect(done.guideStatus).toBe('ready');
    expect(done.outline?.questions.map((q) => q.sections.map((s) => s.id))).toEqual([['q1.1', 'q1.2'], ['q2.1']]);
    expect(JSON.stringify(done)).not.toContain('Context מחזיק'); // the expected answer stays in the hidden guide
    expect((await assignments.getGuide(a.id))?.questions[0].sections[1].expected).toBe('Context מחזיק הפניה לממשק');
    expect(llm.calls[0].files).toEqual([{ mimeType: 'application/pdf', data: homeworkPdf.data }]);
    expect(await code(svc.publish(course, { title: ' ' }, homeworkPdf))).toBe('INVALID_ASSIGNMENT');
  });

  it('a guide that fails can be retried from the stored PDF', async () => {
    fx.generate_homework_guide = { questions: [] };
    const a = await svc.publish(course, { title: 'x' }, homeworkPdf);
    await queue.idle();
    const failed = await svc.getAssignment(a.id);
    expect(failed).toMatchObject({ guideStatus: 'failed', guideError: expect.stringContaining('לא הצליח לזהות שאלות') });
    expect(await code(svc.check(failed, student('1'), solution()))).toBe('GUIDE_NOT_READY');

    fx.generate_homework_guide = DEFAULT_FIXTURES.generate_homework_guide;
    expect((await svc.retryGuide(failed)).guideStatus).toBe('generating');
    await queue.idle();
    expect((await svc.getAssignment(a.id)).guideStatus).toBe('ready');
    expect(await code(svc.retryGuide(await svc.getAssignment(a.id)))).toBe('GUIDE_NOT_FAILED');
  });

  it("the lecturer's notes go to the AI; the rubric can be rebuilt with new notes until someone hands in", async () => {
    const a = await svc.publish(course, { title: 'תרגיל', notes: '  בלי דיאגרמה - עד 50  ' }, homeworkPdf);
    expect(a.notes).toBe('בלי דיאגרמה - עד 50');
    expect(await code(svc.regenerateRubric(a, 'x'))).toBe('GUIDE_IN_PROGRESS');
    await queue.idle();
    expect(llm.calls[0].prompt).toContain('בלי דיאגרמה - עד 50');

    const ready1 = await svc.getAssignment(a.id);
    const rubric = await svc.rubric(ready1);
    expect(rubric).toMatchObject({ notes: 'בלי דיאגרמה - עד 50', locked: false });
    expect(rubric.guide?.questions[0].sections[1].expected).toBe('Context מחזיק הפניה לממשק');

    expect((await svc.regenerateRubric(ready1, ' להקפיד על SOLID ')).guideStatus).toBe('generating');
    await queue.idle();
    expect(llm.calls.at(-1)!.prompt).toContain('להקפיד על SOLID');
    const ready2 = await svc.getAssignment(a.id);
    expect(ready2).toMatchObject({ guideStatus: 'ready', notes: 'להקפיד על SOLID' });

    await svc.check(ready2, student('1'), solution());
    await queue.idle();
    expect(llm.calls.at(-1)!.prompt).toContain('להקפיד על SOLID'); // the reviewer follows the notes too
    await svc.handIn(ready2, student('1'), solution());
    await queue.idle();
    expect((await svc.rubric(ready2)).locked).toBe(true);
    expect(await code(svc.regenerateRubric(ready2, 'אחר'))).toBe('RUBRIC_LOCKED');
  });

  it('a check gives a per-section report and the server-side scores; the practice file is not kept', async () => {
    const a = await ready();
    const started = await svc.check(a, student('1'), solution());
    expect(started).toMatchObject({ status: 'processing', checkCount: 0, report: null, total: null });
    await queue.idle();
    const done = await svc.getSubmission(started.id);
    expect(done.status).toBe('done');
    expect(done.checkCount).toBe(1);
    expect(done.report!.marks.map((m) => [m.id, m.answered, m.score])).toEqual([
      ['q1.1', true, 85],
      ['q1.2', true, 60],
      ['q2.1', false, 0],
    ]);
    expect(done.report!.questions).toEqual([
      { id: 'q1', score: 73 },
      { id: 'q2', score: 0 },
    ]);
    expect(done.total).toBe(36); // (72.5 + 0) / 2 rounded
    const call = llm.calls.at(-1)!;
    expect(call.task).toBe('review_homework_solution');
    expect(call.prompt).toContain('Context מחזיק הפניה לממשק'); // the reviewer sees the expected answers
    expect(call.prompt).toContain('BEFORE handing it in');
    expect(JSON.stringify(done)).not.toContain('Strategy lets the algorithm');
    expect(done.files).toEqual([]);
    expect(subs.handedIn.has(done.id)).toBe(false);
  });

  it('photos are reviewed too; non-members and a running check are rejected', async () => {
    const a = await ready();
    expect(await code(svc.check(a, student('9'), photo))).toBe('NOT_IN_COURSE');
    const s = await svc.check(a, student('2'), photo);
    expect(await code(svc.check(a, student('2'), photo))).toBe('CHECK_IN_PROGRESS');
    await queue.idle();
    expect((await svc.getSubmission(s.id)).status).toBe('done');
    expect(llm.calls.at(-1)!.files).toEqual([{ mimeType: 'image/jpeg', data: photo[0].data }]);
    await subs.update(s.id, { status: 'processing' });
    expect(await code(svc.handIn(a, student('2'), photo))).toBe('CHECK_IN_PROGRESS');
  });

  it(`${MAX_CHECKS} checks per homework; a failed check does not count and keeps the previous result`, async () => {
    const a = await ready();
    for (let i = 0; i < MAX_CHECKS; i++) {
      await svc.check(a, student('1'), solution());
      await queue.idle();
      if (i === 0) {
        fx.review_homework_solution = { sections: [{ id: 'nope' }] };
        await svc.check(a, student('1'), solution());
        await queue.idle();
        const failed = await subs.findByAssignmentAndStudent(a.id, '1');
        expect(failed).toMatchObject({ status: 'failed', checkCount: 1, total: 36, error: expect.stringContaining('לא נספרה') });
        fx.review_homework_solution = DEFAULT_FIXTURES.review_homework_solution;
      }
    }
    expect((await subs.findByAssignmentAndStudent(a.id, '1'))?.checkCount).toBe(MAX_CHECKS);
    expect(await code(svc.check(a, student('1'), solution()))).toBe('NO_CHECKS_LEFT');
  });

  it('hand-in: once, the files are kept and graded as a draft for the lecturer; no checks after it', async () => {
    const a = await ready();
    await svc.check(a, student('1'), solution());
    await queue.idle();
    const handed = await svc.handIn(a, student('1'), solution());
    expect(handed).toMatchObject({ checkCount: 1, total: 36, finalStatus: 'processing', files: ['sol.pdf'], handedInAt: T0 });
    await queue.idle();
    const graded = await svc.getSubmission(handed.id);
    expect(graded).toMatchObject({ finalStatus: 'done', finalTotal: 36 });
    expect(graded.finalReport!.marks).toHaveLength(3);
    expect(llm.calls.at(-1)!.prompt).toContain('HANDED IN');
    expect(llm.calls.at(-1)!.files).toEqual([{ mimeType: 'application/pdf', data: solution()[0].data }]);
    expect(subs.sketches.get(handed.id)?.length).toBeGreaterThan(0);

    expect(await code(svc.handIn(a, student('1'), solution()))).toBe('ALREADY_HANDED_IN');
    expect(await code(svc.check(a, student('1'), solution()))).toBe('ALREADY_HANDED_IN');
    expect(await code(svc.handIn(a, student('9'), solution()))).toBe('NOT_IN_COURSE');

    // Handing in without any practice check is allowed.
    const direct = await svc.handIn(a, student('2'), photo);
    await queue.idle();
    expect(await svc.getSubmission(direct.id)).toMatchObject({ checkCount: 0, report: null, finalStatus: 'done' });
  });

  it('a failed grading keeps the files and the lecturer can run it again', async () => {
    const a = await ready();
    fx.review_homework_solution = { sections: [] };
    const handed = await svc.handIn(a, student('1'), solution());
    await queue.idle();
    const failed = await svc.getSubmission(handed.id);
    expect(failed).toMatchObject({ finalStatus: 'failed', finalError: expect.stringContaining('לנסות שוב'), finalTotal: null });
    expect(await code(svc.check(a, student('1'), solution()))).toBe('ALREADY_HANDED_IN');

    fx.review_homework_solution = DEFAULT_FIXTURES.review_homework_solution;
    expect((await svc.retryFinal(failed)).finalStatus).toBe('processing');
    await queue.idle();
    const done = await svc.getSubmission(handed.id);
    expect(done).toMatchObject({ finalStatus: 'done', finalTotal: 36 });
    expect(await code(svc.retryFinal(done))).toBe('FINAL_NOT_FAILED');
  });

  it('a student sees the questions without the requirements and checks left; the lecturer sees the rubric outline', async () => {
    const a = await ready();
    await svc.check(a, student('1'), solution());
    await queue.idle();
    const mine = (await subs.findByAssignmentAndStudent(a.id, '1'))!;
    const asStudent = await svc.view(mine, { lecturer: false });
    expect(asStudent.checksLeft).toBe(MAX_CHECKS - 1);
    expect(asStudent.outline!.questions[0].sections.map((s) => s.requirements)).toEqual([[], []]);
    expect(asStudent.outline!.questions[0].sections[0].asked).toBe(a.outline!.questions[0].sections[0].asked);
    const asLecturer = await svc.view(mine, { lecturer: true });
    expect(asLecturer.outline).toEqual(a.outline);

    await svc.handIn(a, student('1'), solution());
    await queue.idle();
    expect((await svc.view((await svc.getSubmission(mine.id)), { lecturer: false })).checksLeft).toBe(0);
  });

  it('the chart is for the lecturer: graded hand-ins with names, highest first; practice checks are not in it', async () => {
    const a = await ready();
    await svc.check(a, student('3'), solution());
    for (const n of ['1', '2']) await svc.handIn(a, student(n), solution());
    await queue.idle();
    const chart = await svc.chart(a);
    expect(chart.graded).toBe(2);
    expect(chart.rows.map((r) => r.studentName).sort()).toEqual(['סטודנט 1', 'סטודנט 2']);
    expect(chart.rows[0]).toMatchObject({ total: 36, questions: { q1: 73, q2: 0 }, sections: { 'q1.1': 85, 'q1.2': 60, 'q2.1': 0 } });
  });

  it('insights: common mistakes from the graded hand-ins and the copied pair; delete removes the homework and its rows', async () => {
    const a = await ready();
    const text = 'Strategy lets the algorithm change at runtime, unlike a long if/else chain in the client code';
    for (const n of ['1', '2']) await svc.handIn(a, student(n), solution(text));
    await svc.handIn(a, student('3'), solution('Observer pushes updates to subscribers so nobody has to poll the server again and again'));
    await svc.check(a, student('4'), solution(text)); // practice only: not in the insights
    await queue.idle();
    const built = await svc.buildInsights(a);
    expect(built.submissionCount).toBe(3);
    expect(built.commonMistakes[0].title).toBe('חסרות בדיקות יחידה');
    const ids = (await svc.listSubmissions(a.id)).filter((s) => ['1', '2'].includes(s.studentNumber)).map((s) => s.id).sort();
    expect(built.similarPairs.map((p) => [p.a, p.b].sort())).toEqual([ids]);

    await svc.remove(a);
    expect(await code(svc.getAssignment(a.id))).toBe('NOT_FOUND');
    expect(await svc.listSubmissions(a.id)).toEqual([]);
  });

  it('a late hand-in is marked; restart recovery fails a running check, a running grading and a guide being read', async () => {
    const a = await svc.getAssignment((await ready()).id);
    await assignments.update(a.id, { dueAt: new Date(T0.getTime() - 1000) });
    const late = await svc.check(await svc.getAssignment(a.id), student('1'), solution());
    expect(late.late).toBe(true);
    const handed = await svc.handIn(await svc.getAssignment(a.id), student('2'), solution());
    expect(handed.late).toBe(true);
    await queue.idle();

    // As if the server stopped mid-way: a check, a grading and a guide still marked as running.
    await subs.update(late.id, { status: 'processing' });
    await subs.update(handed.id, { finalStatus: 'processing' });
    const reading = await assignments.create({ courseId: 'c1', title: 'שנייה', createdAt: T0, guideStatus: 'generating', guideError: '', outline: null, notes: '' });
    expect(await svc.recoverInterrupted()).toBe(3);
    expect(await svc.getSubmission(late.id)).toMatchObject({ status: 'failed', checkCount: 1 });
    expect(await svc.getSubmission(handed.id)).toMatchObject({ finalStatus: 'failed' });
    expect((await svc.getAssignment(reading.id)).guideStatus).toBe('failed');
  });
});

describe('TextExtractor', () => {
  it('reads a real PDF text layer', async () => {
    const { text, kind } = await new TextExtractor().extract({ data: minimalPdf('Strategy pattern homework answer'), filename: 'hw.pdf', mimeType: 'application/pdf' });
    expect(text).toContain('Strategy pattern homework answer');
    expect(kind).toBe('prose');
    expect(await code(new TextExtractor().extract({ data: Buffer.from('not a pdf'), filename: 'hw.pdf', mimeType: 'application/pdf' }))).toBe('UNREADABLE_FILE');
  });
});


// The pipeline relies on remove() to honour "recordings are never kept".
it('UploadStore leaves no files behind after remove', async () => {
  const dir = await tempDir();
  const store = new UploadStore(dir);
  await store.append('x', 0, Buffer.from('a'));
  await store.remove('x');
  expect(await readdir(dir)).toEqual([]);
});
