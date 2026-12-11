import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import AppShell from '../components/AppShell';
import LiveLessonLink from '../components/LiveLessonLink';
import Timetable from '../components/Timetable';
import { Button, Card, Dialog, EmptyState, ErrorText, Field, inputClass, LiveDot, Menu, PageHeader, Section, Skeleton } from '../components/ui';
import { api, type SessionDto } from '../lib/api';
import { getLocation } from '../lib/device';
import { EllipsisVertical, Plus } from '../lib/icons';
import { startLesson } from '../lib/lessons';
import { useUser } from '../lib/pb';
import { type CourseRecord, DAYS, nextSlot, slotNow, useMyCourses } from '../lib/timetable';
import { useAction } from '../lib/useAction';

/**
 * Lecturer: one tap to start the lesson the timetable says is now; the week (when there is one); the courses, each with
 * "start a lesson" and, under its menu, a lesson with custom settings.
 */
export default function LecturerHomePage() {
  const user = useUser()!;
  const navigate = useNavigate();
  const { courses, courseById, slots, live, loaded, reload } = useMyCourses(user);
  const lesson = useAction();
  const [settingsFor, setSettingsFor] = useState<CourseRecord>();
  const [addingCourse, setAddingCourse] = useState(false);

  const now = new Date();
  const current = slotNow(slots, now);
  const upcoming = current ? undefined : nextSlot(slots, now);
  const running = live[0];
  const liveIn = new Map(live.map((s) => [s.course, s]));

  const open = (fn: () => Promise<SessionDto>) => lesson.run(fn).then((s) => s && navigate(`/lesson/${s.id}`));

  return (
    <AppShell wide>
      <PageHeader title={`שלום ${user.name.split(' ')[0]}`} />

      {running ? (
        <LiveLessonLink to={`/lesson/${running.id}`} label="שיעור פעיל" title={`${courseById.get(running.course)?.name ?? ''} · ${running.title}`} action="חזרה לשיעור" />
      ) : current ? (
        <Card className="flex flex-wrap items-center justify-between gap-4 border-2 border-accent">
          <span>
            <span className="text-sm text-zinc-600">
              עכשיו לפי המערכת · <span className="tabular-nums">{current.starts}–{current.ends}</span>
              {current.room && ` · חדר ${current.room}`}
            </span>
            <span className="block text-xl font-semibold">
              {courseById.get(current.course)?.name}
            </span>
          </span>
          <Button size="lg" loading={lesson.busy} onClick={() => open(() => startLesson(current.course))}>
            התחלת השיעור עכשיו
          </Button>
        </Card>
      ) : (
        upcoming && (
          <p className="text-zinc-600">
            השיעור הבא: <b>{courseById.get(upcoming.course)?.name}</b> ביום {DAYS[upcoming.weekday]} ב-<span className="tabular-nums">{upcoming.starts}</span>
          </p>
        )
      )}
      <ErrorText>{lesson.error}</ErrorText>

      <Section
        title="הקורסים שלי"
        actions={
          <Button variant="secondary" icon={Plus} onClick={() => setAddingCourse(true)}>
            קורס חדש
          </Button>
        }
      >
        {!loaded ? (
          <Skeleton lines={2} />
        ) : courses.length === 0 ? (
          <EmptyState title="עוד אין לך קורסים">צרו את הראשון ב"קורס חדש", ואז הוסיפו את רשימת הסטודנטים ומערכת השעות.</EmptyState>
        ) : (
          <ul className="-my-2 divide-y divide-zinc-100">
            {courses.map((c) => {
              const session = liveIn.get(c.id);
              return (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3">
                  <Link to={`/course/${c.id}`} className="min-h-11 content-center underline-offset-2 hover:underline">
                    <b>{c.name}</b> <span className="text-sm text-zinc-500">{c.code}</span>
                  </Link>
                  <span className="flex items-center gap-1">
                    {session ? (
                      <span className="flex min-h-11 items-center gap-1.5 px-3 text-sm font-medium">
                        <LiveDot />
                        שיעור פעיל
                      </span>
                    ) : (
                      <Button variant="secondary" disabled={lesson.busy} onClick={() => open(() => startLesson(c.id))}>
                        התחלת שיעור
                      </Button>
                    )}
                    <Menu icon={EllipsisVertical} iconLabel={`עוד עבור ${c.code}`} variant="ghost" items={[
                        { label: 'התחלה עם הגדרות…', onSelect: () => setSettingsFor(c) },
                        { label: 'ניהול הקורס', onSelect: () => navigate(`/course/${c.id}?tab=manage`) },
                      ]} />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {slots.length > 0 && (
        <Section title="מערכת השעות שלי">
          <Timetable slots={slots} courseById={courseById} liveCourses={new Set(live.map((s) => s.course))} linkFor={(id) => `/course/${id}`} />
        </Section>
      )}

      <StartDialog course={settingsFor} onClose={() => setSettingsFor(undefined)} onStart={(body) => open(() => api.post<SessionDto>('/sessions', body))} busy={lesson.busy} error={lesson.error} />
      <NewCourseDialog
        open={addingCourse}
        onClose={() => setAddingCourse(false)}
        onCreated={(id) => {
          reload();
          navigate(`/course/${id}?tab=manage`);
        }}
      />
    </AppShell>
  );
}

/** A lesson with its own title and location rule (the one-tap start uses the lenient rule, 50 m, here). */
function StartDialog(p: { course?: CourseRecord; onClose: () => void; onStart: (body: object) => Promise<unknown>; busy: boolean; error: string }) {
  const { course, onClose, onStart, busy, error } = p;
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const location = f.get('useLocation') ? await getLocation(8000) : undefined;
    await onStart({ courseId: course!.id, title: f.get('title'), location, geofenceMode: f.get('geofenceMode'), geofenceRadiusM: Number(f.get('radius')) });
  };
  return (
    <Dialog open={!!course} onClose={onClose} title={`שיעור חדש ב-${course?.code ?? ''}`}>
      <form onSubmit={submit} className="grid gap-3">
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
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            ביטול
          </Button>
          <Button type="submit" loading={busy}>
            התחלת שיעור
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function NewCourseDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { run, busy, error, setError } = useAction();
  const close = () => {
    setError('');
    onClose();
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    run(() => api.post<{ id: string }>('/courses', { code: f.get('code'), name: f.get('name') })).then((created) => {
      if (!created) return;
      close();
      onCreated(created.id);
    });
  };
  return (
    <Dialog open={open} onClose={close} title="קורס חדש">
      <form onSubmit={submit} className="grid gap-3">
        <Field label="קוד קורס" hint="למשל I2SE">
          <input name="code" required maxLength={20} dir="ltr" className={inputClass} />
        </Field>
        <Field label="שם הקורס">
          <input name="name" required maxLength={120} className={inputClass} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={close}>
            ביטול
          </Button>
          <Button type="submit" loading={busy}>
            יצירה
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
