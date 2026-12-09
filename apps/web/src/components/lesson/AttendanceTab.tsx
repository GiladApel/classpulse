import { lazy } from 'react';
import { formatTime } from '../../lib/device';
import { CircleCheck, MapPin, ScanLine, TriangleAlert, X } from '../../lib/icons';
import type { MyRecord } from '../../pages/LessonPage';
import { Badge, Card, EmptyState } from '../ui';

// Lecturer-only, so students never download it.
const LecturerAttendance = lazy(() => import('./LecturerAttendance'));

interface Props {
  sessionId: string;
  courseId: string;
  lecturer: boolean;
  active: boolean;
  record?: MyRecord;
}

export default function AttendanceTab(p: Props) {
  return p.lecturer ? <LecturerAttendance sessionId={p.sessionId} courseId={p.courseId} active={p.active} /> : <StudentAttendance {...p} />;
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
