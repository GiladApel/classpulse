import type { RecordModel } from 'pocketbase';
import { type FormEvent, useState } from 'react';
import { api, type RecordDto, shownStudentId } from '../../lib/api';
import { formatTime } from '../../lib/device';
import { CircleCheck, EllipsisVertical, MapPin, ScanLine, TriangleAlert, UserCheck, UserPlus, X } from '../../lib/icons';
import { pb } from '../../lib/pb';
import { useAction } from '../../lib/useAction';
import { useAttendance } from '../../lib/useAttendance';
import { useLiveRecords } from '../../lib/useLiveRecords';
import ExportMenu from '../ExportMenu';
import { Badge, Button, type Column, DataTable, Dialog, EmptyState, ErrorText, Field, inputClass, Menu, Section, Stat, usePrompt } from '../ui';
import VerificationPanel from '../VerificationPanel';

interface EnrollmentRow extends RecordModel {
  student_number: string;
  name: string;
  email: string;
}

/** Lecturer: how many are here, the checks against fraud, and the list with its actions and export. */
export default function LecturerAttendance({ sessionId, courseId, active }: { sessionId: string; courseId: string; active: boolean }) {
  const { records, present, flagged, loading, error: loadError, retry } = useAttendance(sessionId);
  const roster = useLiveRecords<EnrollmentRow>('enrollments', pb.filter('course = {:c}', { c: courseId }));
  const enrolled = new Set(roster.map((e) => e.student_number));
  // A course without a roster has nobody "off" it.
  const offRoster = new Set(roster.length === 0 ? [] : records.map((r) => r.studentNumber).filter((n) => !enrolled.has(n)));
  const [adding, setAdding] = useState(false);
  const { run, error } = useAction();
  const prompt = usePrompt();

  const confirmRecord = (r: RecordDto) => run(() => api.post(`/attendance/${r.id}/confirm`));
  const enroll = (r: RecordDto) => run(() => api.post(`/courses/${courseId}/enrollments`, { studentNumber: r.studentNumber, name: r.studentName }));
  const remove = async (r: RecordDto) => {
    const reason = await prompt({ title: `הסרת ${r.studentName} מהנוכחות`, label: 'סיבה (תופיע בייצוא)', defaultValue: 'לא נמצא בכיתה', confirmLabel: 'הסרה' });
    if (reason !== null) await run(() => api.del(`/attendance/${r.id}?reason=${encodeURIComponent(reason)}`));
  };

  const columns: Column<RecordDto>[] = [
    {
      header: 'שם',
      cell: (r) => (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{r.studentName}</span>
          {offRoster.has(r.studentNumber) && r.status !== 'removed' && (
            <button onClick={() => enroll(r)} title="הוספה לרשימת הקורס" className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700 hover:bg-zinc-200">
              לא ברשימה · הוספה
            </button>
          )}
        </div>
      ),
    },
    { header: 'מס׳ סטודנט', cell: (r) => <span dir="ltr" className="tabular-nums">{shownStudentId(r.studentNumber)}</span>, wide: true },
    {
      header: 'שעה',
      // QR is the norm; only a hand-added record says how it got in. A far-away check-in shows its distance under status.
      cell: (r) => (
        <span className="flex flex-col">
          <span className="tabular-nums">{formatTime(r.checkedInAt)}</span>
          {r.method === 'manual' && <span className="text-xs text-zinc-600">הוספה ידנית</span>}
        </span>
      ),
    },
    { header: 'סטטוס', cell: (r) => <Status r={r} /> },
    {
      header: 'פעולות',
      className: 'w-12 text-end',
      cell: (r) =>
        r.status !== 'removed' && (
          <Menu
            icon={EllipsisVertical}
            iconLabel={`פעולות עבור ${r.studentName}`}
            variant="ghost"
            items={[
              { label: 'אישור נוכחות', icon: UserCheck, onSelect: () => confirmRecord(r), hidden: r.status !== 'flagged' },
              { label: 'הסרה מהנוכחות', icon: X, onSelect: () => remove(r), danger: true },
            ]}
          />
        ),
    },
  ];

  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat value={present} label="נוכחים" />
        <Stat value={flagged} label="לבדיקה" tone={flagged > 0 ? 'warn' : 'neutral'} />
      </div>

      <VerificationPanel sessionId={sessionId} active={active} presentCount={present} />

      <Section
        title={`רשימת נוכחות (${present})`}
        actions={
          <>
            <Button variant="secondary" icon={UserPlus} onClick={() => setAdding(true)}>
              הוספה ידנית
            </Button>
            <ExportMenu path={`/sessions/${sessionId}/export`} />
          </>
        }
      >
        <ErrorText onRetry={retry}>{loadError}</ErrorText>
        <ErrorText>{error}</ErrorText>
        <DataTable
          caption="רשימת נוכחות"
          columns={columns}
          rows={records}
          rowKey={(r) => r.id}
          loading={loading}
          rowClassName={(r) => (r.status === 'removed' ? 'text-zinc-400 line-through' : r.status === 'flagged' ? 'bg-warn-soft' : '')}
          empty={
            <EmptyState icon={ScanLine} title="עדיין אין נרשמים">
              {active ? 'פתחו את מסך ההקרנה: הסטודנטים סורקים את הקוד ונכנסים לרשימה.' : 'אף אחד לא סימן נוכחות בשיעור הזה.'}
            </EmptyState>
          }
        />
      </Section>

      <ManualDialog
        sessionId={sessionId}
        open={adding}
        onClose={() => setAdding(false)}
        roster={roster}
        here={new Set(records.filter((r) => r.status !== 'removed').map((r) => r.studentNumber))}
      />
    </>
  );
}

function Status({ r }: { r: RecordDto }) {
  if (r.status === 'removed') return <Badge title={r.note}>הוסר</Badge>;
  return (
    <div className="flex flex-col items-start gap-1">
      {r.status === 'flagged' ? (
        <Badge tone="warn" icon={TriangleAlert} title={r.note}>
          לבדיקה
        </Badge>
      ) : (
        <Badge tone="ok" icon={CircleCheck}>
          נוכח
        </Badge>
      )}
      {r.geoFlag && (
        <span className="flex items-center gap-1 text-xs text-warn">
          <MapPin aria-hidden className="size-3.5" />
          {r.distanceM === null ? 'מיקום לא ידוע' : `${r.distanceM} מ׳ מהכיתה`}
        </span>
      )}
      {r.status === 'flagged' && r.note && <span className="text-xs text-zinc-600">{r.note}</span>}
    </div>
  );
}

const OTHER = 'other';

/**
 * A student whose phone failed (no battery, no camera) is added by hand, with a note for the record. Students are picked
 * from the roster: since sign-in is by email, most students' keys are generated and the lecturer cannot know them.
 * Someone not on the roster is typed in.
 */
function ManualDialog({ sessionId, open, onClose, roster, here }: { sessionId: string; open: boolean; onClose: () => void; roster: EnrollmentRow[]; here: Set<string> }) {
  const { run, busy, error, setError } = useAction();
  const candidates = roster.filter((e) => e.student_number && !here.has(e.student_number)).sort((a, b) => (a.name || a.email || a.student_number).localeCompare(b.name || b.email || b.student_number, 'he'));
  const notSignedIn = roster.filter((e) => !e.student_number).length;
  const [pick, setPick] = useState('');
  const typed = candidates.length === 0 || pick === OTHER;
  const close = () => {
    setError('');
    setPick('');
    onClose();
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const row = typed ? null : candidates.find((c) => c.id === pick);
    if (!typed && !row) return setError('בחרו סטודנט מהרשימה');
    run(async () => {
      await api.post(`/sessions/${sessionId}/attendance`, {
        studentNumber: row ? row.student_number : f.get('studentNumber'),
        studentName: row ? row.name || row.email || row.student_number : f.get('studentName'),
        note: f.get('note') || 'אישור ידני',
      });
      close();
    });
  };
  return (
    <Dialog open={open} onClose={close} title="הוספה ידנית לנוכחות">
      <form onSubmit={submit} className="flex flex-col gap-3">
        {candidates.length > 0 && (
          <Field label="סטודנט" hint={notSignedIn > 0 ? `${notSignedIn} ברשימה עוד לא נכנסו לאפליקציה, ולכן אינם כאן.` : undefined}>
            <select value={pick} onChange={(e) => setPick(e.target.value)} className={inputClass}>
              <option value="">בחרו מהרשימה…</option>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || c.email || c.student_number}
                </option>
              ))}
              <option value={OTHER}>מישהו שלא ברשימה…</option>
            </select>
          </Field>
        )}
        {typed && (
          <>
            <Field label="מספר סטודנט">
              <input name="studentNumber" required inputMode="numeric" dir="ltr" maxLength={20} className={inputClass} />
            </Field>
            <Field label="שם">
              <input name="studentName" required maxLength={80} className={inputClass} />
            </Field>
          </>
        )}
        <Field label="הערה" hint="למשל: איחור, טלפון בלי סוללה">
          <input name="note" maxLength={200} className={inputClass} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={close}>
            ביטול
          </Button>
          <Button type="submit" loading={busy}>
            הוספה
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
