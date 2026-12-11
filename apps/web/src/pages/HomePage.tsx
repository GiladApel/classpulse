import { Link, Navigate } from 'react-router';
import AfterClassChecks from '../components/AfterClassChecks';
import AppShell from '../components/AppShell';
import { LinkStudent } from '../components/guards';
import LiveLessonLink from '../components/LiveLessonLink';
import OpenHomework from '../components/OpenHomework';
import Timetable from '../components/Timetable';
import { EmptyState, PageHeader, Section, Skeleton } from '../components/ui';
import { ChevronLeft, ScanLine } from '../lib/icons';
import { type UserRecord, useUser } from '../lib/pb';
import { DAYS, nextSlot, useMyCourses } from '../lib/timetable';

export default function HomePage() {
  const user = useUser();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'lecturer') return <Navigate to="/dash" replace />;
  if (!user.student_id) return <LinkStudent />;
  return <StudentHome user={user} />;
}

/** Student: the lesson running now (or the next one), the week's timetable and my courses. Everything opens from here. */
function StudentHome({ user }: { user: UserRecord }) {
  const { courses, courseById, slots, live, loaded } = useMyCourses(user);
  const upcoming = live.length === 0 ? nextSlot(slots, new Date()) : undefined;

  return (
    <AppShell wide>
      <PageHeader title={`שלום ${user.name.split(' ')[0]}`} />
      <AfterClassChecks />

      {live.map((s) => (
        <LiveLessonLink key={s.id} to={`/lesson/${s.id}`} label="שיעור פעיל עכשיו" title={`${courseById.get(s.course)?.name ?? ''} · ${s.title}`} action="כניסה לשיעור" />
      ))}
      {upcoming && (
        <p className="rounded-2xl border border-zinc-200 bg-white px-5 py-4">
          <span className="block text-sm text-zinc-600">השיעור הבא</span>
          <span className="font-semibold">{courseById.get(upcoming.course)?.name}</span> · יום {DAYS[upcoming.weekday]}{' '}
          <span className="tabular-nums">{upcoming.starts}</span>
          {upcoming.room && ` · חדר ${upcoming.room}`}
        </p>
      )}

      <OpenHomework courses={courses} />

      {slots.length > 0 && (
        <Section title="מערכת השעות שלי">
          <Timetable slots={slots} courseById={courseById} liveCourses={new Set(live.map((s) => s.course))} linkFor={(id) => `/course/${id}`} />
        </Section>
      )}

      <Section title="הקורסים שלי">
        {!loaded ? (
          <Skeleton lines={2} />
        ) : courses.length === 0 ? (
          <EmptyState icon={ScanLine} title="עוד לא נרשמת לקורס">
            נכנסת עם{' '}
            <bdi dir="ltr" className="font-medium text-zinc-900">
              {user.email}
            </bdi>
            . המרצה מוסיף/ה אותך לפי המייל הזה; אם הוא רשום אצלו/ה אחרת, בקשו לעדכן. אפשר גם לסרוק את הקוד בכיתה.
          </EmptyState>
        ) : (
          <ul className="-my-2 divide-y divide-zinc-100">
            {courses.map((c) => (
              <li key={c.id}>
                <Link to={`/course/${c.id}`} className="flex min-h-12 items-center justify-between gap-3 py-3 hover:text-zinc-600">
                  <span>
                    <b>{c.name}</b> <span className="text-sm text-zinc-500">{c.code}</span>
                  </span>
                  <span className="flex items-center gap-1 text-sm text-zinc-500">
                    שיעורים ומטלות
                    <ChevronLeft aria-hidden className="size-4" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <p className="flex items-center justify-center gap-2 text-sm text-zinc-600">
        <ScanLine aria-hidden className="size-4" />
        בכיתה? סרקו את הקוד שעל הלוח כדי לסמן נוכחות.
      </p>
    </AppShell>
  );
}
