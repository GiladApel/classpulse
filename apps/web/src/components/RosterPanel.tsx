import type { RecordModel } from 'pocketbase';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { api, shownStudentId } from '../lib/api';
import { CircleCheck, FileSpreadsheet, Pencil, Trash2, TriangleAlert, Users } from '../lib/icons';
import { pb } from '../lib/pb';
import { useAction } from '../lib/useAction';
import { useLiveList } from '../lib/useLiveRecords';
import { Badge, Button, type Column, DataTable, EmptyState, ErrorText, FilePicker, IconButton, inputClass, Section, useConfirm } from './ui';

interface EnrollmentRecord extends RecordModel {
  email: string;
  student_number: string;
  name: string;
}

interface ImportResult {
  added: number;
  updated: number;
  skipped: { line: number; text: string; reason: 'NO_EMAIL_OR_ID' | 'BAD_EMAIL' | 'DUPLICATE' }[];
}

const SKIP_REASON = { NO_EMAIL_OR_ID: 'אין מייל או מספר סטודנט', BAD_EMAIL: 'כתובת מייל לא תקינה', DUPLICATE: 'מופיעה פעמיים' };

/** An email row that no signed-in user has claimed yet. */
const waiting = (e: EnrollmentRecord) => !!e.email && !e.student_number;

/** Lecturer: who is enrolled. Upload Excel/CSV or paste a list; fix an email; add those who checked in without being on it. */
export default function RosterPanel({ courseId }: { courseId: string }) {
  const { items: roster, loading, error: loadError, retry } = useLiveList<EnrollmentRecord>('enrollments', pb.filter('course = {:c}', { c: courseId }), 'name');
  const [signedUp, setSignedUp] = useState<Map<string, string>>(new Map());
  const [walkIns, setWalkIns] = useState<Map<string, string>>(new Map());
  const [result, setResult] = useState<ImportResult | null>(null);
  const [task, setTask] = useState('');
  const [paste, setPaste] = useState('');
  const [editing, setEditing] = useState<{ id: string; email: string } | null>(null);
  const { run, error } = useAction();
  const confirm = useConfirm();
  const busy = task !== '';

  const numbers = useMemo(() => roster.map((e) => e.student_number).filter(Boolean).sort(), [roster]);
  const onRoster = useMemo(() => new Set(numbers), [numbers]);
  const pending = roster.filter(waiting).length;

  // The Google name next to the roster name, so a student who typed someone else's ID stands out.
  useEffect(() => {
    if (numbers.length === 0) return setSignedUp(new Map());
    const chunks = Array.from({ length: Math.ceil(numbers.length / 40) }, (_, i) => numbers.slice(i * 40, i * 40 + 40));
    Promise.all(
      chunks.map((c) => pb.collection('users').getFullList({ filter: c.map((n) => pb.filter('student_id = {:n}', { n })).join(' || '), fields: 'student_id,name' })),
    ).then(
      (lists) => setSignedUp(new Map(lists.flat().map((u) => [u.student_id as string, u.name as string]))),
      (e) => console.error('signed-up users', e),
    );
  }, [numbers]);

  useEffect(() => {
    pb.collection('attendance_records')
      .getFullList({ filter: pb.filter("session.course = {:c} && status != 'removed'", { c: courseId }), fields: 'student_number,student_name' })
      .then(
        (list) => setWalkIns(new Map(list.map((r) => [r.student_number as string, r.student_name as string]))),
        (e) => console.error('walk-ins', e),
      );
  }, [courseId, roster.length]);

  const notOnRoster = [...walkIns].filter(([n]) => !onRoster.has(n));

  const go = (label: string, fn: () => Promise<unknown>) => {
    setTask(label);
    return run(fn).finally(() => setTask(''));
  };

  const upload = (file: File) => {
    const form = new FormData();
    form.set('file', file);
    return go('file', async () => setResult(await api.upload<ImportResult>(`/courses/${courseId}/roster`, form)));
  };

  const addPasted = (e: FormEvent) => {
    e.preventDefault();
    return go('paste', async () => {
      setResult(await api.post<ImportResult>(`/courses/${courseId}/roster`, { text: paste }));
      setPaste('');
    });
  };

  const addOne = (studentNumber: string, name: string) => go(`add-${studentNumber}`, () => api.post(`/courses/${courseId}/enrollments`, { studentNumber, name }));

  const remove = async (e: EnrollmentRecord) => {
    const who = e.name || e.email || e.student_number;
    if (await confirm({ title: `להסיר את ${who} מהקורס?`, body: 'הנוכחות שכבר נרשמה לא נמחקת.', confirmLabel: 'הסרה', danger: true }))
      await go(`remove-${e.id}`, () => api.del(`/courses/${courseId}/enrollments/${e.id}`));
  };

  const saveEmail = (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    return go(`email-${editing.id}`, async () => {
      await api.put(`/courses/${courseId}/enrollments/${editing.id}`, { email: editing.email });
      setEditing(null);
    });
  };

  const columns: Column<EnrollmentRecord>[] = [
    { header: 'שם ברשימה', cell: (e) => <span className="font-medium">{e.name || '—'}</span> },
    {
      header: 'מייל',
      cell: (e) =>
        editing?.id === e.id ? (
          <form onSubmit={saveEmail} className="flex items-center gap-2" dir="ltr">
            <input type="email" value={editing.email} onChange={(ev) => setEditing({ id: e.id, email: ev.target.value })} aria-label="מייל מתוקן" autoFocus className={inputClass} />
            <Button type="submit" size="sm" loading={task === `email-${e.id}`}>
              שמירה
            </Button>
          </form>
        ) : (
          <span className="inline-flex items-center gap-1">
            <bdi dir="ltr">{e.email || '—'}</bdi>
            <IconButton icon={Pencil} label={`תיקון המייל של ${e.name || e.email}`} onClick={() => setEditing({ id: e.id, email: e.email })} className="-my-2" />
          </span>
        ),
    },
    { header: 'מס׳ סטודנט', wide: true, cell: (e) => <span dir="ltr" className="tabular-nums">{shownStudentId(e.student_number)}</span> },
    {
      header: 'נכנס/ה לאפליקציה',
      cell: (e) => {
        const google = signedUp.get(e.student_number);
        if (google)
          return (
            <Badge tone="ok" icon={CircleCheck} title="נכנס/ה לאפליקציה">
              {google}
            </Badge>
          );
        return waiting(e) ? (
          <Badge tone="warn" icon={TriangleAlert}>
            עוד לא: בדקו את המייל
          </Badge>
        ) : (
          <span className="text-zinc-600">עוד לא</span>
        );
      },
    },
    { header: 'פעולות', className: 'w-12 text-end', cell: (e) => <IconButton icon={Trash2} label={`הסרת ${e.name || e.email} מהקורס`} onClick={() => remove(e)} className="text-bad" /> },
  ];

  return (
    <>
      <Section title="רשימת הסטודנטים">
        <div className="flex flex-col gap-3">
          <p className="text-sm text-zinc-600">
            שורה לכל סטודנט/ית: מייל ושם (מספר סטודנט לא חובה). מי שברשימה רואה את הקורס מיד כשנכנס/ת לאפליקציה עם אותו מייל. העלאה חוזרת מוסיפה ומעדכנת,
            ולא מוחקת.
          </p>
          <FilePicker
            label="העלאת קובץ Excel או CSV"
            icon={FileSpreadsheet}
            accept=".xlsx,.xls,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onFile={upload}
            busy={task === 'file'}
            disabled={busy}
            variant="primary"
          />
          <form onSubmit={addPasted} className="flex flex-col gap-2">
            <textarea
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              rows={3}
              dir="auto"
              placeholder={'או הדביקו רשימה, שורה לכל סטודנט:\ndana@post.ariel.ac.il דנה כהן'}
              aria-label="רשימה להדבקה"
              className={inputClass}
            />
            <Button type="submit" variant="secondary" loading={task === 'paste'} disabled={busy || !paste.trim()}>
              הוספת הרשימה
            </Button>
          </form>
          {result && (
            <div className="rounded-xl border border-ok-line bg-ok-soft px-3 py-2 text-sm" role="status">
              <span className="flex items-center gap-1.5 text-ok">
                <CircleCheck aria-hidden className="size-4" />
                נוספו {result.added}, עודכנו {result.updated}
              </span>
              {result.skipped.length > 0 && (
                <ul className="mt-1 list-disc ps-5 text-warn">
                  {result.skipped.map((s) => (
                    <li key={s.line}>
                      שורה {s.line}: {SKIP_REASON[s.reason]}: {s.text}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <ErrorText>{error}</ErrorText>
        </div>
      </Section>

      {notOnRoster.length > 0 && (
        <Section title={`סימנו נוכחות אבל לא ברשימה (${notOnRoster.length})`}>
          <p className="mb-2 text-sm text-zinc-600">למשל סטודנט/ית שנרשמו מאוחר. הוספה נותנת להם גישה לקורס.</p>
          <ul className="divide-y divide-zinc-100">
            {notOnRoster.map(([n, name]) => (
              <li key={n} className="flex items-center justify-between gap-2 py-2">
                <span>
                  {name}{' '}
                  <span className="text-sm tabular-nums text-zinc-600" dir="ltr">
                    {shownStudentId(n)}
                  </span>
                </span>
                <Button variant="secondary" size="sm" loading={task === `add-${n}`} disabled={busy} onClick={() => addOne(n, name)}>
                  הוספה לקורס
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {pending > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-warn-line bg-warn-soft px-3 py-2 text-sm text-warn" role="status">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            {pending} ברשימה עוד לא נכנסו לאפליקציה. אם מישהו/י אומר/ת שנכנס/ה ולא רואה את הקורס, כנראה המייל ברשימה שונה מזה שאיתו נכנסו: לחצו על העיפרון
            ליד המייל ותקנו.
          </span>
        </p>
      )}

      <Section title={`${roster.length} סטודנטים`}>
        <ErrorText onRetry={retry}>{loadError}</ErrorText>
        <DataTable
          caption="רשימת הסטודנטים בקורס"
          columns={columns}
          rows={roster}
          rowKey={(e) => e.id}
          loading={loading}
          empty={
            <EmptyState icon={Users} title="הרשימה ריקה">
              העלו קובץ או הדביקו רשימה.
            </EmptyState>
          }
        />
      </Section>
    </>
  );
}
