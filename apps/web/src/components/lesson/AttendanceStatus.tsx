import { formatTime } from '../../lib/device';
import { CircleCheck, MapPin, ScanLine, TriangleAlert } from '../../lib/icons';
import type { MyRecord } from '../../pages/LessonPage';
import { Badge } from '../ui';

/** Student: one line at the top of the lesson tab, "marked at 12:30" or how to mark it (scan the code in the room). */
export default function AttendanceStatus({ live, record }: { live: boolean; record?: MyRecord }) {
  if (record) {
    return (
      <div role="status" className="flex flex-col gap-1.5 rounded-2xl border border-ok-line bg-ok-soft px-4 py-3 text-ok">
        <p className="flex flex-wrap items-center gap-2">
          <CircleCheck aria-hidden className="size-5 shrink-0" />
          <b>הנוכחות נרשמה</b>
          <span className="tabular-nums">· {formatTime(record.checked_in_at)}</span>
          {record.status === 'flagged' && (
            <Badge tone="warn" icon={TriangleAlert}>
              המרצה יבדוק את הנוכחות שלך
            </Badge>
          )}
        </p>
        {record.geo_flag && (
          <p className="flex items-center gap-1.5 text-sm text-warn">
            <MapPin aria-hidden className="size-4 shrink-0" />
            לא הצלחנו לאמת שאתם בכיתה לפי המיקום. המרצה יראה סימון ליד השם.
          </p>
        )}
      </div>
    );
  }

  if (!live) return <p className="text-sm text-zinc-600">לא נרשמה לך נוכחות בשיעור הזה.</p>;

  return (
    <p className="flex items-start gap-2 rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm">
      <ScanLine aria-hidden className="size-5 shrink-0 text-zinc-500" />
      <span>
        <b>בכיתה?</b> סרקו את הקוד שעל הלוח כדי לסמן נוכחות. אפשר לשאול ולהצביע גם מהבית.
      </span>
    </p>
  );
}
