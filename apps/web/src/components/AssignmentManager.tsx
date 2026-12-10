import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../lib/api';
import { type AssignmentRecord, MAX_CHECKS } from '../lib/content';
import { parseDate } from '../lib/device';
import { BookOpen, ChevronLeft, CircleAlert, CircleCheck, Loader2, Plus } from '../lib/icons';
import { pb } from '../lib/pb';
import { useAction } from '../lib/useAction';
import { useLiveList } from '../lib/useLiveRecords';
import { Badge, Button, Dialog, EmptyState, ErrorText, Field, inputClass, Section, Skeleton } from './ui';

const GUIDE_BADGE = {
  generating: { text: 'ה-AI קורא…', tone: 'neutral', icon: Loader2 },
  ready: { text: 'פתוח להגשה', tone: 'ok', icon: CircleCheck },
  failed: { text: 'נכשל, לנסות שוב', tone: 'bad', icon: CircleAlert },
} as const;

/**
 * Lecturer: the homework of a course (or of one lesson, when `sessionId` is given). Publishing opens a dialog: a title,
 * an optional due date, the homework PDF and optional instructions, from which the AI builds a hidden rubric.
 */
export default function AssignmentManager({ courseId, sessionId }: { courseId: string; sessionId?: string }) {
  const filter = sessionId ? pb.filter('course = {:c} && session = {:s}', { c: courseId, s: sessionId }) : pb.filter('course = {:c}', { c: courseId });
  const { items, loading, error, retry } = useLiveList<AssignmentRecord>('assignments', filter, '-created_at');
  const [adding, setAdding] = useState(false);
  const sorted = [...items].sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <Section
      title={sessionId ? 'שיעורי הבית של השיעור' : 'שיעורי הבית של הקורס'}
      actions={
        <Button variant="secondary" icon={Plus} onClick={() => setAdding(true)}>
          שיעורי בית חדשים
        </Button>
      }
    >
      <ErrorText onRetry={retry}>{error}</ErrorText>
      {loading ? (
        <Skeleton lines={2} />
      ) : sorted.length === 0 ? (
        <EmptyState icon={BookOpen} title="עוד אין שיעורי בית">
          מעלים את המטלה כ-PDF, וה-AI בונה ממנה מחוון שרק אתם רואים.
        </EmptyState>
      ) : (
        <ul className="-my-2 divide-y divide-zinc-100">
          {sorted.map((a) => {
            const badge = GUIDE_BADGE[a.guide_status];
            return (
              <li key={a.id}>
                <Link to={`/dash/assignment/${a.id}`} className="flex min-h-12 flex-wrap items-center justify-between gap-2 py-3 hover:text-zinc-600">
                  <span className="font-medium">{a.title}</span>
                  <span className="flex items-center gap-2 text-sm text-zinc-600">
                    {a.due_at && `עד ${parseDate(a.due_at).toLocaleDateString('he-IL')}`}
                    <Badge tone={badge.tone} icon={badge.icon}>
                      {badge.text}
                    </Badge>
                    <ChevronLeft aria-hidden className="size-4 shrink-0 text-zinc-500" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <PublishDialog open={adding} onClose={() => setAdding(false)} courseId={courseId} sessionId={sessionId} />
    </Section>
  );
}

function PublishDialog({ open, onClose, courseId, sessionId }: { open: boolean; onClose: () => void; courseId: string; sessionId?: string }) {
  const { run, busy, error, setError } = useAction();
  const close = () => {
    setError('');
    onClose();
  };
  const publish = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const file = f.get('file');
    if (!(file instanceof File) || file.size === 0) return setError('בחרו את קובץ המטלה (PDF)');
    const body = new FormData();
    body.set('title', String(f.get('title') ?? ''));
    const due = String(f.get('dueAt') ?? '');
    if (due) body.set('dueAt', new Date(due).toISOString());
    if (sessionId) body.set('sessionId', sessionId);
    const notes = String(f.get('notes') ?? '').trim();
    if (notes) body.set('notes', notes);
    body.set('file', file);
    run(() => api.upload(`/courses/${courseId}/assignments`, body)).then((done) => done !== undefined && close());
  };

  return (
    <Dialog open={open} onClose={close} title="שיעורי בית חדשים">
      <p className="text-sm text-zinc-600">
        ה-AI בונה מהמטלה מחוון בדיקה (לכל סעיף: דרישות ותשובה מצופה) שרק אתם רואים. כל סטודנט מקבל משוב על הפתרון עד {MAX_CHECKS} פעמים, ואז מגיש; ה-AI בודק את ההגשה לפי המחוון, וההערכה מוצגת רק לכם.
      </p>
      <form onSubmit={publish} className="grid gap-3">
        <Field label="כותרת">
          <input name="title" required maxLength={200} placeholder="למשל: תרגיל 2 · Strategy" className={inputClass} />
        </Field>
        <Field label="קובץ המטלה (PDF, עד 20MB)">
          <input name="file" type="file" accept="application/pdf" required aria-label="קובץ המטלה" className={`${inputClass} file:me-3 file:rounded-lg file:border-0 file:bg-zinc-100 file:px-3 file:py-1 file:text-zinc-950`} />
        </Field>
        <Field label="מועד הגשה (לא חובה)">
          <input name="dueAt" type="datetime-local" className={inputClass} />
        </Field>
        <Field label="הנחיות ל-AI למחוון (לא חובה, לא מוצגות לסטודנטים)">
          <textarea
            name="notes"
            maxLength={3000}
            rows={3}
            placeholder="למשל: בשאלה 2 חובה דיאגרמת מחלקות; להוריד על חוסר בבדיקות יחידה; לא לדרוש קוד מלא בשאלה 3"
            className={inputClass}
          />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={close}>
            ביטול
          </Button>
          <Button type="submit" loading={busy}>
            פרסום
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
