import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError } from '../lib/api';
import { parseDate } from '../lib/device';
import { useLessonHomework } from '../lib/lessonHomework';
import { startLesson } from '../lib/lessons';
import { pb } from '../lib/pb';
import type { SessionRecord } from '../lib/timetable';
import { useLiveRecords } from '../lib/useLiveRecords';
import HomeworkBadge from './HomeworkBadge';
import { Badge, Button, Card, ErrorText, LiveDot } from './ui';
import { ChevronLeft } from '../lib/icons';

/** The course's lessons, the running one first, each with its homework status. The lecturer can start a new lesson from here. */
export default function CourseLessons({ courseId, lecturer }: { courseId: string; lecturer: boolean }) {
  const navigate = useNavigate();
  const sessions = useLiveRecords<SessionRecord>('sessions', pb.filter('course = {:c}', { c: courseId }), '-started_at');
  const homework = useLessonHomework(courseId, lecturer);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sorted = [...sessions].sort((a, b) => (a.status === b.status ? b.started_at.localeCompare(a.started_at) : a.status === 'active' ? -1 : 1));
  const running = sorted.find((s) => s.status === 'active');

  const start = async () => {
    setError('');
    setBusy(true);
    try {
      navigate(`/lesson/${(await startLesson(courseId)).id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'שגיאה בפתיחת השיעור');
      setBusy(false);
    }
  };

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">שיעורים</h2>
        {lecturer && !running && (
          <Button onClick={start} disabled={busy}>
            {busy ? 'פותח…' : 'התחלת שיעור עכשיו'}
          </Button>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      {sorted.length === 0 && <p className="text-sm text-zinc-600">עוד אין שיעורים. שיעור נפתח מדף הבית, לפי מערכת השעות.</p>}
      <ul className="divide-y divide-zinc-100">
        {sorted.map((x) => (
          <li key={x.id}>
            <Link to={`/lesson/${x.id}`} className="flex min-h-12 items-center justify-between gap-2 py-3 hover:text-zinc-600">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium">{x.title}</span>
                <span className="text-xs text-zinc-600">{parseDate(x.started_at).toLocaleDateString('he-IL')}</span>
                {homework.get(x.id) && <HomeworkBadge hw={homework.get(x.id)!} lecturer={lecturer} />}
              </span>
              {x.status === 'active' ? (
                <Badge tone="ok">
                  <LiveDot /> עכשיו
                </Badge>
              ) : (
                <ChevronLeft aria-hidden className="size-4 shrink-0 text-zinc-500" />
              )}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
