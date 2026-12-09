import type { RecordModel } from 'pocketbase';
import { type FormEvent, useState } from 'react';
import { api, type RecordDto, shownStudentId } from '../../lib/api';
import { formatTime } from '../../lib/device';
import { CircleCheck, EllipsisVertical, MapPin, ScanLine, TriangleAlert, UserCheck, UserPlus, X } from '../../lib/icons';
import { pb } from '../../lib/pb';
import { useAction } from '../../lib/useAction';
import { useAttendance } from '../../lib/useAttendance';
import { useLiveRecords } from '../../lib/useLiveRecords';
import type { MyRecord } from '../../pages/LessonPage';
import ExportMenu from '../ExportMenu';
import { Badge, Button, Card, type Column, DataTable, Dialog, EmptyState, ErrorText, Field, inputClass, Menu, Section, Stat, usePrompt } from '../ui';
import VerificationPanel from '../VerificationPanel';

const METHOD_LABEL = { qr: 'QR', manual: 'ידני' } as const;

interface EnrollmentRow extends RecordModel {
  student_number: string;
}

interface Props {
  sessionId: string;
  courseId: string;
  lecturer: boolean;
  active: boolean;
  record?: MyRecord;
}

export default function AttendanceTab(p: Props) {
  return p.lecturer ? <LecturerAttendance {...p} /> : <StudentAttendance {...p} />;
}

/** Student: my attendance for this lesson, or how to mark it (scan the code in the room). */
function StudentAttendance({ active, record }: Props) {
  if (record) {
    return (
      <Card className="flex flex-col items-center gap-2 py-8 text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-ok-soft text-ok">
          <CircleCheck aria-hidden className="size-9" />
        </span>
        <h2 className="text-xl font-bold">הנוכחות נרשמה</h2>
        <p className="text-zinc-600 tabular-nums">{formatTime(record.checked_in_at)}</p>
        {record.status === 'flagged' && <Badge tone="warn" icon={TriangleAlert}>המרצה יבדוק את הנוכחות שלך</Badge>}
        {record.geo_flag && (
          <p className="flex items-center gap-1.5 text-sm text-warn">
            <MapPin aria-hidden className="size-4 shrink-0" />
            לא הצלחנו לאמת שאתם בכיתה לפי המיקום. המרצה יראה סימון ליד השם.
          </p>
        )}
      </Card>
    );
  }

  if (!active) return <EmptyState icon={X} title="לא נרשמה לך נוכחות בשיעור הזה" />;

  return (
    <Card>
      <EmptyState icon={ScanLine} title="סימון נוכחות">
        סרקו עם מצלמת הטלפון את הקוד שמוקרן על הלוח בכיתה.
      </EmptyState>
    </Card>
  );
}

/** Lecturer: how many are here, the checks against fraud, and the list with its actions and export. */
function LecturerAttendance({ sessionId, courseId, active }: Props) {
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
    { header: '#', cell: (_, i) => <span className="text-zinc-500 tabular-nums">{i + 1}</span>, wide: true },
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
    { header: 'שעה', cell: (r) => <span className="tabular-nums">{formatTime(r.checkedInAt)}</span> },
    {
      header: 'אופן',
      wide: true,
      cell: (r) => (
        <span className="text-zinc-600">
          {METHOD_LABEL[r.method]}
          {r.distanceM !== null && <span className="tabular-nums"> · {r.distanceM} מ׳</span>}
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

      <ManualDialog sessionId={sessionId} open={adding} onClose={() => setAdding(false)} />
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

/** A student whose phone failed (no battery, no camera) is added by hand, with a note for the record. */
function ManualDialog({ sessionId, open, onClose }: { sessionId: string; open: boolean; onClose: () => void }) {
  const { run, busy, error, setError } = useAction();
  const close = () => {
    setError('');
    onClose();
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    run(async () => {
      await api.post(`/sessions/${sessionId}/attendance`, {
        studentNumber: f.get('studentNumber'),
        studentName: f.get('studentName'),
        note: f.get('note') || 'אישור ידני',
      });
      close();
    });
  };
  return (
    <Dialog open={open} onClose={close} title="הוספה ידנית לנוכחות">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="מספר סטודנט">
          <input name="studentNumber" required inputMode="numeric" dir="ltr" maxLength={20} className={inputClass} />
        </Field>
        <Field label="שם">
          <input name="studentName" required maxLength={80} className={inputClass} />
        </Field>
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
