import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import AppShell from '../components/AppShell';
import ClassChart from '../components/ClassChart';
import { Button, Card, type Column, DataTable, EmptyState, ErrorText, inputClass, Menu, PageHeader, Section, Spinner, useConfirm } from '../components/ui';
import { api, ApiError, shownStudentId } from '../lib/api';
import { type AssignmentRecord, type GuideOutline, MAX_CHECKS, openHomeworkPdf, type Rubric, type SubmissionDto, type SubmissionRecord } from '../lib/content';
import { parseDate } from '../lib/device';
import { pb } from '../lib/pb';
import { useLiveRecords } from '../lib/useLiveRecords';
import { ArrowLeftRight, EllipsisVertical, FileText, Lock, Sparkles, Trash2, Users } from '../lib/icons';
import { Bidi } from '../components/ui/Bidi';

interface Who {
  submissionId: string;
  studentName: string;
  studentNumber: string;
}

interface Insights {
  submissionCount: number;
  commonMistakes: { title: string; description: string; count: number }[];
  similarPairs: { a: Who; b: Who; similarity: number }[];
  builtAt: string;
}

const when = (iso: string) => parseDate(iso).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' });

/**
 * Lecturer: who checked and handed in, with the AI's grade (first, as it is what the page is opened for), the chart and
 * the class analysis once there are grades, and the rubric with the notes that steer it (folded once it is locked).
 */
export default function AssignmentAdminPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const hw = useLiveRecords<AssignmentRecord>('assignments', pb.filter('id = {:a}', { a: id }))[0];
  // Live rows only signal a change: the grades are hidden fields, so the table itself comes from the API.
  const live = useLiveRecords<SubmissionRecord>('submissions', pb.filter('assignment = {:a}', { a: id }));
  const [rows, setRows] = useState<SubmissionDto[]>([]);
  const [rubric, setRubric] = useState<Rubric | null>(null);
  const [notes, setNotes] = useState('');
  const [insights, setInsights] = useState<Insights | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  // The class to count against: the course's roster (a student who only attended may still hand in, so never fewer than the rows).
  const [rosterSize, setRosterSize] = useState(0);
  const changeKey = live.map((s) => `${s.id}${s.status}${s.check_count}${s.final_status}`).join();

  useEffect(() => {
    if (!hw?.course) return;
    pb.collection('enrollments')
      .getList(1, 1, { filter: pb.filter('course = {:c}', { c: hw.course }), skipTotal: false })
      .then((r) => setRosterSize(r.totalItems), (e) => console.error('roster size', e));
  }, [hw?.course]);
  useEffect(() => {
    api.get<Insights | null>(`/assignments/${id}/insights`).then(setInsights, (e) => console.error('insights', e));
  }, [id]);
  useEffect(() => {
    api.get<SubmissionDto[]>(`/assignments/${id}/submissions`).then(setRows, (e) => console.error('submissions', e));
  }, [id, changeKey]);
  useEffect(() => {
    api.get<Rubric>(`/assignments/${id}/rubric`).then((r) => {
      setRubric(r);
      setNotes(r.notes);
    }, (e) => console.error('rubric', e));
  }, [id, hw?.guide_status, rows.some((r) => r.handedInAt)]);

  const confirm = useConfirm();
  const run = async (label: string, fn: () => Promise<unknown>) => {
    setError('');
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'שגיאה');
    } finally {
      setBusy('');
    }
  };

  const analyze = () => run('insights', async () => setInsights(await api.post<Insights>(`/assignments/${id}/insights`)));
  const retry = () => run('retry', () => api.post(`/assignments/${id}/guide/retry`));
  const rebuild = () =>
    run('rubric', async () => {
      if (!(await confirm({ title: 'לבנות את המחוון מחדש?', body: 'המחוון ייבנה לפי ההנחיות. בדיקות התרגול שכבר נעשו נשארות לפי המחוון הקודם.', confirmLabel: 'בנייה מחדש' }))) return;
      await api.put(`/assignments/${id}/rubric`, { notes });
    });
  const regrade = (submissionId: string) => run(`final-${submissionId}`, () => api.post(`/submissions/${submissionId}/final/retry`));
  const remove = () =>
    run('delete', async () => {
      if (!hw || !(await confirm({ title: `למחוק את "${hw.title}"?`, body: 'הקובץ, המחוון, הבדיקות וההגשות של הסטודנטים יימחקו.', confirmLabel: 'מחיקה', danger: true }))) return;
      await api.del(`/assignments/${id}`);
      navigate(hw.session ? `/lesson/${hw.session}?tab=homework` : `/course/${hw.course}?tab=homework`, { replace: true });
    });

  const guide = rubric?.guide ?? null;
  const outline: GuideOutline | null = guide && { questions: guide.questions };
  const handedIn = rows.filter((s) => s.handedInAt);
  const graded = handedIn.filter((s) => s.finalStatus === 'done');
  const sorted = [...rows].sort((a, b) => (b.finalTotal ?? -1) - (a.finalTotal ?? -1) || a.studentName.localeCompare(b.studentName));

  const columns: Column<SubmissionDto>[] = [
    {
      header: 'שם',
      cell: (s) => (
        <Link to={`/hw/${s.id}`} className="font-medium text-zinc-950 underline-offset-2 hover:underline">
          {s.studentName}
        </Link>
      ),
    },
    { header: 'מס׳ סטודנט', wide: true, cell: (s) => <span dir="ltr" className="tabular-nums">{shownStudentId(s.studentNumber)}</span> },
    { header: 'בדיקות', cell: (s) => <span className="tabular-nums">{s.checkCount}/{MAX_CHECKS}</span> },
    {
      header: 'הגשה',
      cell: (s) =>
        s.handedInAt ? (
          <>
            {when(s.handedInAt)}
            {s.late && <span className="ms-1 text-bad">(באיחור)</span>}
          </>
        ) : (
          <span className="text-zinc-500">לא הוגש</span>
        ),
    },
    {
      header: 'ציון AI',
      cell: (s) =>
        s.finalStatus === 'done' ? (
          <b className="tabular-nums">{s.finalTotal}</b>
        ) : s.finalStatus === 'processing' ? (
          <span className="text-zinc-600">בבדיקה…</span>
        ) : s.finalStatus === 'failed' ? (
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-bad" title={s.finalError}>
              נכשל
            </span>
            <Button variant="ghost" size="sm" onClick={() => regrade(s.id)} disabled={!!busy}>
              ניסיון נוסף
            </Button>
          </span>
        ) : (
          '—'
        ),
    },
  ];

  return (
    <AppShell back={hw ? (hw.session ? `/lesson/${hw.session}?tab=homework` : `/course/${hw.course}?tab=homework`) : '/dash'} wide>
      {hw && (
        <>
          <PageHeader
            title={hw.title}
            meta={hw.due_at && `להגשה עד ${when(hw.due_at)}`}
            actions={
              <>
                <Button variant="secondary" icon={FileText} onClick={() => openHomeworkPdf(hw)}>
                  המטלה
                </Button>
                <Menu icon={EllipsisVertical} iconLabel="עוד: מטלה" variant="ghost" items={[{ label: 'מחיקת המטלה', icon: Trash2, danger: true, onSelect: remove }]} />
              </>
            }
          />
          <ErrorText>{error}</ErrorText>

          <Section title={`סטודנטים (${handedIn.length} הגישו מתוך ${Math.max(rosterSize, rows.length)})`}>
            {rosterSize > rows.length && <p className="mb-3 text-sm text-zinc-600">{rosterSize - rows.length} מהרשימה עוד לא בדקו ולא הגישו.</p>}
            <DataTable
              caption="הגשות הסטודנטים"
              columns={columns}
              rows={sorted}
              rowKey={(s) => s.id}
              empty={
                <EmptyState icon={Users} title="עוד אף אחד לא בדק או הגיש">
                  כל סטודנט מקבל משוב עד {MAX_CHECKS} פעמים ואז מגיש. ההגשות יופיעו כאן עם הערכת ה-AI.
                </EmptyState>
              }
            />
          </Section>

          {graded.length > 0 && (
            <>
              <Card>
                <ClassChart assignmentId={id} outline={outline} refreshKey={changeKey} />
              </Card>
              <Section
                title="ניתוח ההגשות"
                actions={
                  <Button variant="secondary" icon={Sparkles} onClick={analyze} loading={busy === 'insights'} disabled={!!busy}>
                    {insights ? 'ניתוח מחדש' : 'ניתוח ההגשות'}
                  </Button>
                }
              >
                {insights ? (
                  <div className="grid gap-6 md:grid-cols-2">
                    <div>
                      <h3 className="mb-2 font-semibold">טעויות נפוצות ({insights.submissionCount} הגשות)</h3>
                      {insights.commonMistakes.length === 0 && <p className="text-sm text-zinc-600">לא נמצאו טעויות חוזרות.</p>}
                      <ul className="flex flex-col gap-2 text-sm">
                        {insights.commonMistakes.map((m) => (
                          <li key={m.title}>
                            <span className="font-medium">{m.title}</span> <span className="text-zinc-600">({m.count})</span>
                            {m.description && <p className="text-zinc-600">{m.description}</p>}
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-xs text-zinc-500">הסטודנטים רואים את הרשימה הזו בלי שמות.</p>
                    </div>
                    <div>
                      <h3 className="mb-2 font-semibold">הגשות דומות מאוד, לבדיקה ידנית</h3>
                      {insights.similarPairs.length === 0 ? (
                        <p className="text-sm text-zinc-600">לא נמצאו זוגות דומים.</p>
                      ) : (
                        <ul className="flex flex-col gap-1 text-sm">
                          {insights.similarPairs.map((p) => (
                            <li key={`${p.a.submissionId}-${p.b.submissionId}`} className="flex flex-wrap items-center gap-2">
                              <span className="rounded bg-bad-soft px-2 py-0.5 tabular-nums text-bad">{Math.round(p.similarity * 100)}%</span>
                              <Link to={`/hw/${p.a.submissionId}`} className="text-zinc-950 hover:underline">
                                {p.a.studentName}
                              </Link>
                              <ArrowLeftRight aria-label="דומה ל" className="size-4 text-zinc-500" />
                              <Link to={`/hw/${p.b.submissionId}`} className="text-zinc-950 hover:underline">
                                {p.b.studentName}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="mt-2 text-xs text-zinc-500">דמיון בטקסט של קובצי PDF שהוגשו: סימן לבדיקה, לא הוכחה להעתקה. הגשות מצולמות לא נבדקות. רק אתם רואים את הרשימה.</p>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-zinc-600">ה-AI מוצא טעויות שחוזרות אצל כמה סטודנטים והגשות דומות מאוד.</p>
                )}
              </Section>
            </>
          )}

          <Section title="מחוון הבדיקה">
            <div className="flex flex-col gap-3">
              {hw.guide_status === 'generating' && <Spinner label="ה-AI קורא את המטלה ובונה את המחוון…" />}
              {hw.guide_status === 'failed' && (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-bad">{hw.guide_error || 'קריאת המטלה נכשלה'}</p>
                  <Button variant="secondary" onClick={retry} loading={busy === 'retry'} disabled={!!busy}>
                    ניסיון נוסף
                  </Button>
                </div>
              )}
              {rubric?.locked && (
                <p className="flex items-center gap-2 text-sm text-zinc-600">
                  <Lock aria-hidden className="size-4 shrink-0" />
                  כבר יש הגשות: המחוון נעול כדי שכל ההגשות ייבדקו לפיו.
                </p>
              )}
              {hw.guide_status === 'ready' && guide && (
                <details open={!rubric?.locked}>
                  <summary className="min-h-11 cursor-pointer content-center text-sm font-medium">
                    הצגת המחוון ({guide.questions.length} שאלות)
                  </summary>
                  {guide.instructions && <p className="mb-2 text-sm text-zinc-600">{guide.instructions}</p>}
                  <ol className="flex flex-col gap-3 text-sm">
                    {guide.questions.map((q, qi) => (
                      <li key={q.id}>
                        <b>
                          {qi + 1}. <Bidi>{q.title}</Bidi>
                        </b>
                        <ul className="ms-4 flex list-disc flex-col gap-1 text-zinc-700">
                          {q.sections.map((s) => (
                            <li key={s.id}>
                              <Bidi>{s.asked}</Bidi>
                              {s.requirements.length > 0 && <span className="text-zinc-600"> · {s.requirements.join(' · ')}</span>}
                              <details className="text-zinc-600">
                                <summary className="cursor-pointer text-xs text-zinc-950">תשובה מצופה</summary>
                                <p className="whitespace-pre-line"><Bidi>{s.expected}</Bidi></p>
                                {s.givingAway && <p className="text-xs text-zinc-600">לא לגלות לסטודנט: {s.givingAway}</p>}
                              </details>
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
              {rubric && !rubric.locked && (
                <>
                  <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
                    הנחיות ל-AI למחוון
                    <textarea
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      maxLength={3000}
                      rows={3}
                      placeholder="מה חשוב לכם שהמחוון יבדוק, מה להחמיר ומה לא לדרוש"
                      className={inputClass}
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <Button variant="secondary" onClick={rebuild} loading={busy === 'rubric'} disabled={!!busy || hw.guide_status === 'generating'}>
                      עדכון המחוון
                    </Button>
                    <p className="text-xs text-zinc-500">הסטודנטים לא רואים את המחוון ולא את ההנחיות, רק משוב על הפתרון שלהם.</p>
                  </div>
                </>
              )}
            </div>
          </Section>
        </>
      )}
    </AppShell>
  );
}
