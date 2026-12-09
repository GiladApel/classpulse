import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import AppShell from '../components/AppShell';
import HomeworkReport from '../components/HomeworkReport';
import { Badge, Button, ErrorText, FilePicker, PageHeader, Section, Skeleton, Spinner, useConfirm } from '../components/ui';
import { api } from '../lib/api';
import { type AssignmentRecord, MAX_CHECKS, openHandInFile, openHomeworkPdf, type SubmissionRecord, type SubmissionView } from '../lib/content';
import { parseDate } from '../lib/device';
import { CircleCheck, FileText, Paperclip, Send, Sparkles } from '../lib/icons';
import { pb } from '../lib/pb';
import { errorMessage, useAction } from '../lib/useAction';
import { useLiveRecords } from '../lib/useLiveRecords';

const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
const when = (iso: string) => parseDate(iso).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' });

/** Student: read the homework, get feedback on a solution (up to MAX_CHECKS times), then hand in once. */
export default function AssignmentPage() {
  const { id = '' } = useParams();
  const userId = pb.authStore.record?.id ?? '';
  const [assignment, setAssignment] = useState<AssignmentRecord | null>(null);
  const [view, setView] = useState<SubmissionView | null>(null);
  const [sending, setSending] = useState<'' | 'check' | 'handin'>('');
  const [loadError, setLoadError] = useState('');
  const { run, error } = useAction();
  const confirm = useConfirm();
  const live = useLiveRecords<AssignmentRecord>('assignments', pb.filter('id = {:a}', { a: id }))[0];
  const mine = useLiveRecords<SubmissionRecord>('submissions', pb.filter('assignment = {:a} && student = {:u}', { a: id, u: userId }))[0];

  useEffect(() => {
    pb.collection('assignments')
      .getOne<AssignmentRecord>(id)
      .then(setAssignment, (e) => setLoadError(e?.status === 404 ? 'המטלה לא נמצאה, או שאינכם רשומים לקורס' : errorMessage(e)));
  }, [id]);
  const hw = live ?? assignment;

  // The API adds the questions of the homework (without the rubric) and the class-wide mistakes.
  useEffect(() => {
    if (!mine) return setView(null);
    api.get<SubmissionView>(`/submissions/${mine.id}`).then(setView, (e) => console.error('submission view', e));
  }, [mine?.id, mine?.status, mine?.check_count, mine?.handed_in_at]);

  const send = (kind: 'check' | 'handin') => async (files: File[]) => {
    if (kind === 'handin' && !(await confirm({ title: 'הגשה סופית?', body: 'אחרי ההגשה אי אפשר להחליף את הקבצים ואין עוד בדיקות.', confirmLabel: 'הגשה' }))) return;
    setSending(kind);
    const form = new FormData();
    for (const f of files) form.append('files', f);
    await run(() => api.upload(`/assignments/${id}/${kind === 'check' ? 'checks' : 'handin'}`, form));
    setSending('');
  };

  const due = hw?.due_at ? parseDate(hw.due_at) : null;
  const used = mine?.check_count ?? 0;
  const left = MAX_CHECKS - used;
  const handedIn = !!mine?.handed_in_at;
  const checking = sending === 'check' || mine?.status === 'processing';
  const open = hw?.guide_status === 'ready' && !handedIn;
  const practice = view?.submission;

  return (
    <AppShell back={hw ? (hw.session ? `/lesson/${hw.session}?tab=homework` : `/course/${hw.course}?tab=homework`) : '/'}>
      <ErrorText>{loadError}</ErrorText>
      {!hw && !loadError && <Skeleton lines={2} className="py-2" />}
      {hw && (
        <>
          <PageHeader
            title={hw.title}
            meta={due && <span className={due < new Date() ? 'text-bad' : ''}>להגשה עד {when(hw.due_at)}</span>}
            actions={
              <Button variant="secondary" icon={FileText} onClick={() => openHomeworkPdf(hw)}>
                פתיחת המטלה (PDF)
              </Button>
            }
          />
          {hw.guide_status === 'generating' && (
            <p role="status" className="flex items-center gap-2 text-sm text-zinc-600">
              <Spinner /> ה-AI עוד קורא את המטלה; הבדיקה וההגשה ייפתחו בעוד רגע.
            </p>
          )}
          {hw.guide_status === 'failed' && <p className="text-sm text-warn">המטלה עוד לא מוכנה. המרצה צריך/ה לנסות שוב.</p>}
          <ErrorText>{error}</ErrorText>

          <Section
            title="משוב לפני הגשה"
            actions={
              !handedIn && (
                <FilePicker
                  label={used === 0 ? 'קבלת משוב' : 'בדיקה נוספת'}
                  icon={Sparkles}
                  accept={ACCEPT}
                  multiple
                  onFiles={send('check')}
                  busy={checking}
                  disabled={left <= 0 || !open}
                  variant="primary"
                />
              )
            }
          >
            <div className="flex flex-col gap-3">
              <p className="text-sm text-zinc-600">
                {handedIn ? 'המטלה הוגשה — אין עוד בדיקות.' : `נותרו ${left} מתוך ${MAX_CHECKS} בדיקות`} · PDF אחד או עד 10 תמונות. קובץ הבדיקה לא נשמר.
              </p>
              {mine?.status === 'processing' && (
                <p role="status" className="flex items-center gap-2 rounded-xl bg-zinc-100 px-3 py-2">
                  <Spinner /> ה-AI בודק את הפתרון… זה לוקח בדרך כלל פחות מדקה.
                </p>
              )}
              <ErrorText>{mine?.status === 'failed' && (mine.error || 'הבדיקה נכשלה. נסו שוב (הבדיקה לא נספרה).')}</ErrorText>
              {!handedIn && left <= 0 && <p className="text-sm text-zinc-600">ניצלתם את הבדיקות — אפשר לתקן לפי המשוב ולהגיש.</p>}
              {practice?.report && view?.outline && <HomeworkReport report={practice.report} total={practice.total} outline={view.outline} commonMistakes={view.commonMistakes} />}
            </div>
          </Section>

          <Section title="הגשת המטלה">
            {handedIn && mine ? (
              <div className="flex flex-col gap-3">
                <p className="flex flex-wrap items-center gap-2 rounded-xl border border-ok-line bg-ok-soft px-3 py-2 text-ok">
                  <CircleCheck aria-hidden className="size-4" />
                  הוגש ב-{when(mine.handed_in_at)}
                  {mine.late && <Badge tone="bad">באיחור</Badge>}
                </p>
                <ul className="flex flex-wrap gap-2 text-sm">
                  {mine.files.map((f, i) => (
                    <li key={f}>
                      <Button variant="secondary" size="sm" icon={Paperclip} onClick={() => openHandInFile(mine.id, f)}>
                        קובץ {i + 1}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-zinc-600">הגשה אחת סופית: PDF אחד או עד 10 תמונות. הקבצים נשמרים למרצה.</p>
                <FilePicker label="הגשה סופית" icon={Send} accept={ACCEPT} multiple onFiles={send('handin')} busy={sending === 'handin'} disabled={!!sending || checking || !open} />
              </div>
            )}
          </Section>
        </>
      )}
    </AppShell>
  );
}
