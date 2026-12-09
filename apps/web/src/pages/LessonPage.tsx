import { CircleCheck, MonitorPlay, TriangleAlert, X } from '../lib/icons';
import type { RecordModel } from 'pocketbase';
import { lazy, type ReactNode, Suspense, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import AppShell from '../components/AppShell';
import ChallengeOverlay from '../components/ChallengeOverlay';
import HomeworkBadge from '../components/HomeworkBadge';
import AttendanceTab from '../components/lesson/AttendanceTab';
import ForumTab from '../components/lesson/ForumTab';
import MaterialsTab from '../components/lesson/MaterialsTab';
import StudentAssignments from '../components/StudentAssignments';
import { Badge, Button, ErrorText, IconButton, LiveDot, PageHeader, Skeleton, type TabItem, TabPanel, Tabs, useConfirm } from '../components/ui';
import { api } from '../lib/api';
import { formatTime, parseDate } from '../lib/device';
import { useLessonHomework } from '../lib/lessonHomework';
import { pb, useUser } from '../lib/pb';
import { useAction } from '../lib/useAction';
import { useLiveRecords } from '../lib/useLiveRecords';
import { useSession } from '../lib/useSession';
import { useTab } from '../lib/useTab';

// Lecturer-only, so students never download it.
const AssignmentManager = lazy(() => import('../components/AssignmentManager'));

const TABS = ['attendance', 'forum', 'materials', 'homework'] as const;
export type LessonTab = (typeof TABS)[number];

/** Passed by the QR check-in page so the lesson opens with a confirmation. */
export interface CheckInBanner {
  already: boolean;
  at: string;
  geoFlag: boolean;
}

export interface MyRecord extends RecordModel {
  method: 'qr' | 'manual';
  status: 'present' | 'flagged' | 'removed';
  checked_in_at: string;
  geo_flag: boolean;
}

/**
 * Everything about one lesson, live or past, for the lecturer and the students, in tabs:
 * attendance, questions and polls, materials and homework.
 */
export default function LessonPage() {
  const { id = '' } = useParams();
  const user = useUser()!;
  const { session, course, live, questionsPaused, error: loadError } = useSession(id);
  const [banner, setBanner] = useState<CheckInBanner | undefined>((useLocation().state as { checkIn?: CheckInBanner } | null)?.checkIn);
  const lecturer = !!course && course.lecturer === user.id;
  const mine = useLiveRecords<MyRecord>('attendance_records', pb.filter('session = {:s} && student = {:u}', { s: id, u: user.id }), '', !lecturer && !!session);
  const record = mine.find((r) => r.status !== 'removed');
  const homework = useLessonHomework(session?.course ?? '', lecturer).get(id);
  const confirm = useConfirm();
  const { run, busy, error } = useAction();

  const fallback: LessonTab = lecturer ? 'attendance' : live ? 'forum' : 'materials';
  const [tab, setTab] = useTab<LessonTab>(TABS, fallback);

  const end = async () => {
    const ok = await confirm({ title: 'לסיים את השיעור?', body: 'אחרי הסיום אי אפשר לסמן נוכחות נוספת.', confirmLabel: 'סיום השיעור', danger: true });
    if (ok) await run(() => api.post(`/sessions/${id}/end`));
  };

  const tabs: TabItem<LessonTab>[] = [
    { id: 'attendance', label: 'נוכחות' },
    { id: 'forum', label: 'שאלות וסקרים', badge: live ? <LiveDot /> : undefined },
    { id: 'materials', label: 'חומרים' },
    { id: 'homework', label: 'שיעורי בית' },
  ];

  const panels: Record<LessonTab, ReactNode> = {
    attendance: course && <AttendanceTab sessionId={id} courseId={course.id} lecturer={lecturer} active={live} record={record} />,
    forum: course && (
      <ForumTab sessionId={id} courseId={course.id} lecturer={lecturer} live={live} paused={questionsPaused} attended={!!record} goToAttendance={() => setTab('attendance')} />
    ),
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
                <button onClick={() => setTab('homework')} aria-label="לשיעורי הבית של השיעור">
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
      {banner && (
        <div role="status" className="flex items-start gap-3 rounded-2xl border border-ok-line bg-ok-soft p-3 text-ok">
          <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0" />
          <div className="flex-1">
            <b>{banner.already ? 'כבר נרשמת' : 'הנוכחות נרשמה'}</b> · <span className="tabular-nums">{formatTime(banner.at)}</span>
            {banner.geoFlag && (
              <p className="mt-1 flex items-center gap-1.5 text-sm text-warn">
                <TriangleAlert aria-hidden className="size-4 shrink-0" />
                לא הצלחנו לאמת שאתם בכיתה לפי המיקום. המרצה יראה סימון ליד השם.
              </p>
            )}
          </div>
          <IconButton icon={X} label="סגירה" onClick={() => setBanner(undefined)} className="-m-2 text-ok hover:bg-ok-line/40" />
        </div>
      )}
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
