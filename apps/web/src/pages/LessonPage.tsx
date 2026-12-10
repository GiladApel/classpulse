import { MonitorPlay } from '../lib/icons';
import type { RecordModel } from 'pocketbase';
import { lazy, type ReactNode, Suspense } from 'react';
import { Link, useParams } from 'react-router';
import AppShell from '../components/AppShell';
import ChallengeOverlay from '../components/ChallengeOverlay';
import HomeworkBadge from '../components/HomeworkBadge';
import ForumTab from '../components/lesson/ForumTab';
import MaterialsTab from '../components/lesson/MaterialsTab';
import StudentAssignments from '../components/StudentAssignments';
import { Badge, Button, ErrorText, LiveDot, PageHeader, Skeleton, type TabItem, TabPanel, Tabs, useConfirm } from '../components/ui';
import { api } from '../lib/api';
import { parseDate } from '../lib/device';
import { useLessonHomework } from '../lib/lessonHomework';
import { pb, useUser } from '../lib/pb';
import { useAction } from '../lib/useAction';
import { useLiveRecords } from '../lib/useLiveRecords';
import { useSession } from '../lib/useSession';
import { useTab } from '../lib/useTab';

// Lecturer-only, so students never download them.
const AssignmentManager = lazy(() => import('../components/AssignmentManager'));
const LecturerAttendance = lazy(() => import('../components/lesson/LecturerAttendance'));

// The student's attendance is a line on top of the "lesson" tab, so a phone shows three tabs that fit.
const LECTURER_TABS = ['attendance', 'forum', 'materials', 'homework'] as const;
const STUDENT_TABS = ['lesson', 'materials', 'homework'] as const;
export type LessonTab = (typeof LECTURER_TABS)[number] | (typeof STUDENT_TABS)[number];

export interface MyRecord extends RecordModel {
  method: 'qr' | 'manual';
  status: 'present' | 'flagged' | 'removed';
  checked_in_at: string;
  geo_flag: boolean;
}

/**
 * Everything about one lesson, live or past, in tabs. Lecturer: attendance, questions and polls, materials, homework.
 * Student: the lesson (attendance, poll, "I'm lost", questions), materials, homework.
 */
export default function LessonPage() {
  const { id = '' } = useParams();
  const user = useUser()!;
  const { session, course, live, questionsPaused, error: loadError } = useSession(id);
  const lecturer = !!course && course.lecturer === user.id;
  const mine = useLiveRecords<MyRecord>('attendance_records', pb.filter('session = {:s} && student = {:u}', { s: id, u: user.id }), '', !lecturer && !!session);
  const record = mine.find((r) => r.status !== 'removed');
  const homework = useLessonHomework(session?.course ?? '', lecturer).get(id);
  const confirm = useConfirm();
  const { run, busy, error } = useAction();

  const fallback: LessonTab = lecturer ? 'attendance' : live ? 'lesson' : 'materials';
  const [tab, setTab] = useTab<LessonTab>(lecturer ? LECTURER_TABS : STUDENT_TABS, fallback);

  const end = async () => {
    const ok = await confirm({ title: 'לסיים את השיעור?', body: 'אחרי הסיום אי אפשר לסמן נוכחות נוספת.', confirmLabel: 'סיום השיעור', danger: true });
    if (ok) await run(() => api.post(`/sessions/${id}/end`));
  };

  const liveDot = live ? <LiveDot /> : undefined;
  const tabs: TabItem<LessonTab>[] = [
    ...(lecturer
      ? [
          { id: 'attendance' as const, label: 'נוכחות' },
          { id: 'forum' as const, label: 'שאלות וסקרים', badge: liveDot },
        ]
      : [{ id: 'lesson' as const, label: 'שיעור', badge: liveDot }]),
    { id: 'materials', label: 'חומרים' },
    { id: 'homework', label: 'שיעורי בית' },
  ];

  const forum = course && <ForumTab sessionId={id} courseId={course.id} lecturer={lecturer} live={live} paused={questionsPaused} record={record} />;
  const panels: Record<LessonTab, ReactNode> = {
    attendance: course && <LecturerAttendance sessionId={id} courseId={course.id} active={live} />,
    forum,
    lesson: forum,
    materials: <MaterialsTab sessionId={id} lecturer={lecturer} />,
    homework: course && (lecturer ? <AssignmentManager courseId={course.id} sessionId={id} /> : <StudentAssignments courseId={course.id} sessionId={id} />),
  };

  return (
    <AppShell back={course ? `/course/${course.id}` : '/'} wide={lecturer}>
      {session ? (
        <PageHeader
          eyebrow={
            course && (
              <Link to={`/course/${course.id}`} className="underline-offset-2 hover:underline">
                {course.code} · {course.name}
              </Link>
            )
          }
          title={session.title}
          status={
            <>
              {live ? (
                <Badge tone="ok">
                  <LiveDot /> עכשיו
                </Badge>
              ) : (
                <Badge>הסתיים</Badge>
              )}
              {homework && (
                <button onClick={() => setTab('homework')} aria-label="לשיעורי הבית של השיעור" className="inline-flex min-h-11 items-center">
                  <HomeworkBadge hw={homework} lecturer={lecturer} />
                </button>
              )}
            </>
          }
          meta={parseDate(session.started_at).toLocaleDateString('he-IL', { dateStyle: 'full' })}
          actions={
            lecturer &&
            live && (
              <>
                <Button icon={MonitorPlay} onClick={() => window.open(`/projector/${id}`, '_blank')}>
                  מסך הקרנה
                </Button>
                <Button variant="secondary" loading={busy} onClick={end}>
                  סיום שיעור
                </Button>
              </>
            )
          }
        />
      ) : (
        !loadError && <Skeleton lines={2} className="py-2" />
      )}
      <ErrorText>{loadError || error}</ErrorText>
      {/* A live check pops up over any tab; an after-class check is a card at the top of the lesson. */}
      {!lecturer && record && <ChallengeOverlay sessionId={id} />}
      {session && (
        <>
          <Tabs tabs={tabs} value={tab} onChange={setTab} label="חלקי השיעור" />
          <TabPanel id={tab} className="flex flex-col gap-4">
            <Suspense fallback={<Skeleton className="py-4" />}>{panels[tab]}</Suspense>
          </TabPanel>
        </>
      )}
    </AppShell>
  );
}
