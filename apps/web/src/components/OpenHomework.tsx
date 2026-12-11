import type { RecordModel } from 'pocketbase';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { AssignmentRecord } from '../lib/content';
import { parseDate } from '../lib/device';
import { ChevronLeft, ClipboardCheck } from '../lib/icons';
import { pb } from '../lib/pb';
import type { CourseRecord } from '../lib/timetable';
import { useLiveRecords } from '../lib/useLiveRecords';
import { Section } from './ui';

/** Student home: homework in my courses that I have not handed in yet, so a new assignment is seen without opening each course. */
export default function OpenHomework({ courses }: { courses: CourseRecord[] }) {
  const userId = pb.authStore.record?.id ?? '';
  const filter = courses.length ? courses.map((c) => pb.filter('course = {:c}', { c: c.id })).join(' || ') : 'id = ""';
  const assignments = useLiveRecords<AssignmentRecord>('assignments', filter, '', courses.length > 0);
  const [handedIn, setHandedIn] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!userId || assignments.length === 0) return;
    pb.collection('submissions')
      .getFullList<RecordModel>({ filter: pb.filter("student = {:u} && handed_in_at != ''", { u: userId }) })
      .then((list) => setHandedIn(new Set(list.map((s) => s.assignment))), (e) => console.error('submissions', e));
  }, [userId, assignments.length]);

  const courseName = new Map(courses.map((c) => [c.id, c.name]));
  const open = assignments
    .filter((a) => a.guide_status === 'ready' && !handedIn.has(a.id))
    .sort((a, b) => (a.due_at || '9').localeCompare(b.due_at || '9'));
  if (open.length === 0) return null;

  return (
    <Section title="מטלות להגשה">
      <ul className="-my-2 divide-y divide-zinc-100">
        {open.map((a) => (
          <li key={a.id}>
            <Link to={`/a/${a.id}`} className="flex min-h-12 items-center justify-between gap-3 py-3 hover:text-zinc-600">
              <span className="flex items-center gap-2">
                <ClipboardCheck aria-hidden className="size-5 shrink-0 text-zinc-500" />
                <span>
                  <b>{a.title}</b> <span className="text-sm text-zinc-600">· {courseName.get(a.course)}</span>
                  {a.due_at && <span className="block text-sm text-zinc-600">עד {parseDate(a.due_at).toLocaleDateString('he-IL')}</span>}
                </span>
              </span>
              <ChevronLeft aria-hidden className="size-4 shrink-0 text-zinc-500" />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
