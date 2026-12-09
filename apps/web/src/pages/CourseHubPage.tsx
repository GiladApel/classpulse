import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import AppShell from '../components/AppShell';
import AssignmentManager from '../components/AssignmentManager';
import CoachingTrend from '../components/CoachingTrend';
import CourseLessons from '../components/CourseLessons';
import { Feed, FeedBoard } from '../components/Feed';
import RosterPanel from '../components/RosterPanel';
import StudentAssignments from '../components/StudentAssignments';
import TimetableEditor from '../components/TimetableEditor';
import { ErrorText, PageHeader, Skeleton, type TabItem, TabPanel, Tabs } from '../components/ui';
import { pb, useUser } from '../lib/pb';
import type { CourseRecord } from '../lib/timetable';
import { errorMessage } from '../lib/useAction';
import { useTab } from '../lib/useTab';

const TABS = ['lessons', 'forum', 'homework', 'students', 'timetable'] as const;
type Tab = (typeof TABS)[number];

/** One page per course, for the lecturer and the students: its lessons, the course forum and homework; the lecturer also manages the roster and the timetable. */
export default function CourseHubPage() {
  const { id = '' } = useParams();
  const user = useUser()!;
  const [course, setCourse] = useState<CourseRecord | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useTab<Tab>(TABS, 'lessons');
  const lecturer = !!course && course.lecturer === user.id;

  useEffect(() => {
    pb.collection('courses')
      .getOne<CourseRecord>(id)
      .then(setCourse, (e) => setError(e?.status === 404 ? 'הקורס לא נמצא' : errorMessage(e)));
  }, [id]);

  const tabs: TabItem<Tab>[] = [
    { id: 'lessons', label: 'שיעורים' },
    { id: 'forum', label: 'פורום הקורס' },
    { id: 'homework', label: 'שיעורי בית' },
    ...(lecturer ? [{ id: 'students' as const, label: 'סטודנטים' }, { id: 'timetable' as const, label: 'מערכת שעות' }] : []),
  ];

  return (
    <AppShell back="/">
      {course ? <PageHeader eyebrow={course.code} title={course.name} /> : !error && <Skeleton lines={2} className="py-2" />}
      <ErrorText>{error}</ErrorText>
      {course && (
        <>
          <Tabs tabs={tabs} value={tab} onChange={setTab} label="חלקי הקורס" />
          <TabPanel id={tab} className="flex flex-col gap-4">
            {tab === 'lessons' && <CourseLessons courseId={id} lecturer={lecturer} />}
            {tab === 'lessons' && lecturer && <CoachingTrend courseId={id} />}
            {tab === 'forum' && (lecturer ? <FeedBoard scope={{ courseId: id }} /> : <Feed scope={{ courseId: id }} canPost />)}
            {tab === 'homework' && (lecturer ? <AssignmentManager courseId={id} /> : <StudentAssignments courseId={id} />)}
            {tab === 'students' && lecturer && <RosterPanel courseId={id} />}
            {tab === 'timetable' && lecturer && <TimetableEditor course={course} />}
          </TabPanel>
        </>
      )}
    </AppShell>
  );
}
