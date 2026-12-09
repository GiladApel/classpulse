import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import AppShell from '../components/AppShell';
import LiveLessonLink from '../components/LiveLessonLink';
import Timetable from '../components/Timetable';
import { Button, Card, EmptyState, ErrorText, Field, inputClass, PageHeader, Section, Skeleton } from '../components/ui';
import { api, type SessionDto } from '../lib/api';
import { getLocation } from '../lib/device';
import { ChevronLeft, Plus } from '../lib/icons';
import { startLesson } from '../lib/lessons';
import { useUser } from '../lib/pb';
import { DAYS, nextSlot, slotNow, useMyCourses } from '../lib/timetable';
import { useAction } from '../lib/useAction';

/** Lecturer: one tap to start the lesson the timetable says is now; the week; the courses; a lesson with custom settings. */
export default function LecturerHomePage() {
  const user = useUser()!;
  const navigate = useNavigate();
  const { courses, courseById, slots, live, loaded, reload } = useMyCourses(user);
  const lesson = useAction();
  const course = useAction();

  const now = new Date();
  const current = slotNow(slots, now);
  const upcoming = current ? undefined : nextSlot(slots, now);
  const running = live[0];

  const open = (fn: () => Promise<SessionDto>) => lesson.run(fn).then((s) => s && navigate(`/lesson/${s.id}`));

  const startWithOptions = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    return open(async () => {
      const location = f.get('useLocation') ? await getLocation(8000) : undefined;
      return api.post<SessionDto>('/sessions', {
        courseId: f.get('courseId'),
        title: f.get('title'),
        location,
        geofenceMode: f.get('geofenceMode'),
        geofenceRadiusM: Number(f.get('radius')),
      });
    });
  };

  const addCourse = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    course
      .run(() => api.post<{ id: string }>('/courses', { code: f.get('code'), name: f.get('name') }))
      .then((created) => {
        if (!created) return;
        form.reset();
        reload();
        navigate(`/course/${created.id}?tab=students`);
      });
  };

  return (
    <AppShell wide>
      <PageHeader title={`שלום ${user.name.split(' ')[0]}`} />

      {running ? (
        <LiveLessonLink to={`/lesson/${running.id}`} label="שיעור פעיל" title={`${courseById.get(running.course)?.code} · ${running.title}`} action="חזרה לשיעור" />
      ) : current ? (
        <Card className="flex flex-wrap items-center justify-between gap-4 border-2 border-accent">
          <span>
            <span className="text-sm text-zinc-600">
              עכשיו לפי המערכת · <span className="tabular-nums">{current.starts}–{current.ends}</span>
              {current.room && ` · חדר ${current.room}`}
            </span>
            <span className="block text-xl font-semibold">
              {courseById.get(current.course)?.code} · {courseById.get(current.course)?.name}
            </span>
          </span>
          <Button size="lg" loading={lesson.busy} onClick={() => open(() => startLesson(current.course))}>
            התחלת השיעור עכשיו
          </Button>
        </Card>
      ) : (
        upcoming && (
          <p className="text-zinc-600">
            השיעור הבא: <b>{courseById.get(upcoming.course)?.code}</b> ביום {DAYS[upcoming.weekday]} ב-<span className="tabular-nums">{upcoming.starts}</span>
          </p>
        )
      )}
      <ErrorText>{lesson.error}</ErrorText>

      <Section title="מערכת השעות שלי">
        <Timetable slots={slots} courseById={courseById} liveCourses={new Set(live.map((s) => s.course))} linkFor={(id) => `/course/${id}`} />
      </Section>

      <div className="grid items-start gap-4 md:grid-cols-2">
        <Section title="הקורסים שלי">
          {!loaded ? (
            <Skeleton lines={2} />
          ) : courses.length === 0 ? (
            <EmptyState title="עוד אין לך קורסים">צרו את הראשון כאן למטה, ואז הוסיפו את רשימת הסטודנטים ומערכת השעות.</EmptyState>
          ) : (
            <ul className="-my-2 divide-y divide-zinc-100">
              {courses.map((c) => (
                <li key={c.id}>
                  <Link to={`/course/${c.id}`} className="flex min-h-12 items-center justify-between gap-3 py-3 hover:text-zinc-600">
                    <span>
                      <b>{c.code}</b> · {c.name}
                    </span>
                    <ChevronLeft aria-hidden className="size-4 shrink-0 text-zinc-500" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={addCourse} className="mt-4 flex flex-wrap gap-2 border-t border-zinc-100 pt-4">
            <input name="code" required maxLength={20} placeholder="קוד (למשל I2SE)" dir="ltr" aria-label="קוד קורס" className={`${inputClass} w-36`} />
            <input name="name" required maxLength={120} placeholder="שם הקורס" aria-label="שם הקורס" className={`${inputClass} min-w-0 flex-1`} />
            <Button type="submit" variant="secondary" icon={Plus} loading={course.busy}>
              קורס חדש
            </Button>
          </form>
          <div className="mt-2">
            <ErrorText>{course.error}</ErrorText>
          </div>
        </Section>

        {courses.length > 0 && (
          <Section title="פתיחת שיעור עם הגדרות">
            <form onSubmit={startWithOptions} className="grid gap-3">
              <Field label="קורס">
                <select name="courseId" defaultValue={current?.course} className={inputClass}>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} · {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="כותרת">
                <input name="title" maxLength={120} placeholder="ריק = הרצאה N" className={inputClass} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="בדיקת מיקום">
                  <select name="geofenceMode" defaultValue="lenient" className={inputClass}>
                    <option value="lenient">מקלה: מסמנת חריגה</option>
                    <option value="strict">מחמירה: חוסמת</option>
                  </select>
                </Field>
                <Field label="רדיוס (מטרים)">
                  <input name="radius" type="number" min={10} max={2000} defaultValue={50} className={inputClass} />
                </Field>
              </div>
              <label className="flex min-h-11 items-center gap-2 text-sm text-zinc-700">
                <input name="useLocation" type="checkbox" defaultChecked className="size-5 accent-zinc-950" />
                להשתמש במיקום הנוכחי שלי כמרכז הכיתה
              </label>
              <Button type="submit" variant="secondary" loading={lesson.busy}>
                התחלת שיעור
              </Button>
            </form>
          </Section>
        )}
      </div>
    </AppShell>
  );
}
