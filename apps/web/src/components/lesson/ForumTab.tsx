import { ArrowLeft } from '../../lib/icons';
import type { MyRecord } from '../../pages/LessonPage';
import { Link } from 'react-router';
import { pb } from '../../lib/pb';
import { type PollRecord, useLiveRecords } from '../../lib/useLiveRecords';
import { lazy } from 'react';
import FeedbackCard from '../FeedbackCard';
import PollBars from '../PollBars';
import { Feed } from '../Feed';
import StudentLivePanel from '../StudentLivePanel';
import { Card, FLIP } from '../ui';
import AttendanceStatus from './AttendanceStatus';

// Lecturer-only, so students never download them.
const EngagementPanel = lazy(() => import('../EngagementPanel'));
const FeedbackResults = lazy(() => import('../FeedbackCard').then((m) => ({ default: m.FeedbackResults })));

interface Props {
  sessionId: string;
  courseId: string;
  lecturer: boolean;
  live: boolean;
  /** The lecturer asked students to hold their questions until after class. */
  paused: boolean;
  /** The student's (not removed) attendance record for this lesson. */
  record?: MyRecord;
}

/**
 * Lecturer: the "questions and polls" tab. Student: the "lesson" tab, with their attendance on top, then the class
 * conversation, open to everyone in the course, in the room or at home: questions, polls and "I'm lost" while live;
 * afterwards the questions with their answers, poll results and feedback, read-only: new questions go to the course
 * forum. Attendance alone still needs the QR in the room.
 */
export default function ForumTab({ sessionId, courseId, lecturer, live, paused, record }: Props) {
  if (lecturer)
    return (
      <>
        {!live && <FeedbackResults sessionId={sessionId} />}
        <EngagementPanel sessionId={sessionId} active={live} paused={paused} />
        <ClosedPolls sessionId={sessionId} />
      </>
    );

  if (live)
    return (
      <>
        <AttendanceStatus live record={record} />
        <StudentLivePanel sessionId={sessionId} active paused={paused} />
      </>
    );

  return (
    <>
      <AttendanceStatus live={false} record={record} />
      <FeedbackCard sessionId={sessionId} ended />
      <Card className="flex flex-wrap items-center justify-between gap-3 py-3">
        <p className="text-sm">השיעור הסתיים. יש שאלה? שאלו בפורום של הקורס. הערה על השיעור עצמו אפשר להשאיר כאן עד שבוע אחריו.</p>
        <Link to={`/course/${courseId}?tab=forum`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 font-medium text-white hover:bg-accent-hover">
          לפורום הקורס
          <ArrowLeft aria-hidden className={`size-4 ${FLIP}`} />
        </Link>
      </Card>
      <ClosedPolls sessionId={sessionId} />
      <Feed scope={{ sessionId }} canPost={false} />
    </>
  );
}

function ClosedPolls({ sessionId }: { sessionId: string }) {
  const polls = useLiveRecords<PollRecord>('polls', pb.filter('session = {:s} && status = "closed"', { s: sessionId }), 'closed_at');
  if (polls.length === 0) return null;
  return (
    <Card>
      <h2 className="mb-3 font-semibold">סקרים מהשיעור</h2>
      <div className="flex flex-col gap-4">
        {polls.map((p) => (
          <div key={p.id}>
            <p className="mb-2 font-medium">{p.question}</p>
            <PollBars options={p.options} counts={p.results?.counts ?? p.options.map(() => 0)} correctIndex={p.answer_index} />
          </div>
        ))}
      </div>
    </Card>
  );
}
