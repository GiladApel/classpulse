import { useState } from 'react';
import { Link } from 'react-router';
import { parseDate } from '../lib/device';
import { useLessonHomework } from '../lib/lessonHomework';
import { pb } from '../lib/pb';
import type { SessionRecord } from '../lib/timetable';
import { useLiveRecords } from '../lib/useLiveRecords';
import HomeworkBadge from './HomeworkBadge';
import StartLessonDialog, { type LessonCourse } from './StartLessonDialog';
import { Badge, Button, Card, LiveDot } from './ui';
import { ChevronLeft } from '../lib/icons';

/** The course's lessons, the running one first, each with its homework status. The lecturer can start a new lesson from here. */
export default function CourseLessons({ course, lecturer }: { course: LessonCourse; lecturer: boolean }) {
  const courseId = course.id;
  const sessions = useLiveRecords<SessionRecord>('sessions', pb.filter('course = {:c}', { c: courseId }), '-started_at');
  const homework = useLessonHomework(courseId, lecturer);
  const [starting, setStarting] = useState(false);
  const sorted = [...sessions].sort((a, b) => (a.status === b.status ? b.started_at.localeCompare(a.started_at) : a.status === 'active' ? -1 : 1));
  const running = sorted.find((s) => s.status === 'active');

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">שיעורים</h2>
        {lecturer && !running && (
          <Button onClick={() => setStarting(true)}>התחלת שיעור עכשיו</Button>
        )}
      </div>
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
      {lecturer && <StartLessonDialog course={starting ? course : undefined} onClose={() => setStarting(false)} />}
    </Card>
  );
}
