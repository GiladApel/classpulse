import { type FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../lib/api';
import { Check, Trash2 } from '../lib/icons';
import { pb } from '../lib/pb';
import type { CourseRecord } from '../lib/timetable';
import { useAction } from '../lib/useAction';
import { Button, Dialog, ErrorText, Field, inputClass, Section, useToast } from './ui';

/** Lecturer: the course's code and name. "שמירה" shows only once something changed. */
export default function CourseDetails({ course, onSaved }: { course: CourseRecord; onSaved: (c: CourseRecord) => void }) {
  const [code, setCode] = useState(course.code);
  const [name, setName] = useState(course.name);
  const { run, busy, error } = useAction();
  const changed = code.trim() !== course.code || name.trim() !== course.name;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const saved = await run(() => api.put<{ code: string; name: string }>(`/courses/${course.id}`, { code: code.trim(), name: name.trim() }));
    if (saved) onSaved({ ...course, ...saved });
  };

  return (
    <Section title="פרטי הקורס">
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
        <Field label="קוד קורס">
          <input value={code} onChange={(e) => setCode(e.target.value)} required maxLength={20} dir="ltr" className={inputClass} />
        </Field>
        <Field label="שם הקורס">
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} className={inputClass} />
        </Field>
        {changed && (
          <Button type="submit" icon={Check} loading={busy}>
            שמירה
          </Button>
        )}
      </form>
      <ErrorText>{error}</ErrorText>
    </Section>
  );
}

const many = (n: number, one: string, more: string) => (n === 1 ? one : `${n} ${more}`);
const count = (collection: string, filter: string) => pb.collection(collection).getList(1, 1, { filter, skipTotal: false }).then((r) => r.totalItems);

/** Lecturer: deletes the course for good. The dialog says what goes with it and asks for the course code. */
export function DeleteCourse({ course }: { course: CourseRecord }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [summary, setSummary] = useState<string | null>(null);
  const { run, busy, error, setError } = useAction();
  const navigate = useNavigate();
  const toast = useToast();

  useEffect(() => {
    if (!open) return;
    const c = pb.filter('course = {:c}', { c: course.id });
    Promise.all([
      count('sessions', c),
      count('enrollments', c),
      count('assignments', c),
      count('submissions', pb.filter('assignment.course = {:c}', { c: course.id })),
    ]).then(
      ([lessons, students, homework, handIns]) =>
        setSummary(
          [
            lessons && `${many(lessons, 'שיעור אחד', 'שיעורים')} עם הנוכחות והשאלות`,
            students && `${many(students, 'סטודנט אחד', 'סטודנטים')} ברשימה`,
            homework && many(homework, 'מטלה אחת', 'מטלות'),
            handIns && many(handIns, 'הגשה אחת', 'הגשות'),
          ]
            .filter(Boolean)
            .join(', '),
        ),
      (e) => console.error('course summary', e),
    );
  }, [open, course.id]);

  const close = () => {
    setOpen(false);
    setTyped('');
    setError('');
  };
  const remove = async (e: FormEvent) => {
    e.preventDefault();
    if ((await run(() => api.del(`/courses/${course.id}`))) === undefined) return;
    toast.ok(`הקורס ${course.code} נמחק`);
    navigate('/dash', { replace: true });
  };

  return (
    <div className="flex justify-start">
      <Button variant="danger" size="sm" icon={Trash2} onClick={() => setOpen(true)}>
        מחיקת הקורס
      </Button>
      <Dialog open={open} onClose={close} title={`למחוק את ${course.code}?`}>
        <form onSubmit={remove} className="flex flex-col gap-4">
          <p className="text-zinc-700">
            {summary === ''
              ? 'אין בקורס עדיין שיעורים, סטודנטים או מטלות.'
              : `המחיקה סופית. יימחקו גם ${summary ?? 'כל השיעורים, הנוכחות, השאלות, המטלות וההגשות של הקורס'}.`}
          </p>
          <Field label={`כדי לאשר, הקלידו את קוד הקורס: ${course.code}`}>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} dir="ltr" autoComplete="off" className={inputClass} />
          </Field>
          <ErrorText>{error}</ErrorText>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" onClick={close}>
              ביטול
            </Button>
            <Button type="submit" variant="danger" loading={busy} disabled={typed.trim() !== course.code}>
              מחיקה לצמיתות
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
