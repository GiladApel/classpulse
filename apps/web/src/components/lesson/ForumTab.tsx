import { ArrowLeft, ScanLine } from '../../lib/icons';
import { Link } from 'react-router';
import { pb } from '../../lib/pb';
import { type PollRecord, useLiveRecords } from '../../lib/useLiveRecords';
import { lazy } from 'react';
import FeedbackCard from '../FeedbackCard';
import PollBars from '../PollBars';
import { Feed } from '../Feed';
import StudentLivePanel from '../StudentLivePanel';
import { Button, Card, FLIP } from '../ui';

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
  /** The student has a (not removed) attendance record for this lesson. */
  attended: boolean;
  goToAttendance: () => void;
}

/**
 * The class conversation, open to everyone in the course, in the room or at home: questions, polls and "I'm lost" while
 * live; afterwards the questions with their answers, poll results and feedback, read-only: new questions go to the
 * course forum. Attendance alone still needs the QR in the room.
 */
export default function ForumTab({ sessionId, courseId, lecturer, live, paused, attended, goToAttendance }: Props) {
  if (lecturer)
    return (
      <>
        {!live && <FeedbackResults sessionId={sessionId} />}
        <EngagementPanel sessionId={sessionId} active={live} paused={paused} />
      </>
    );

  if (live)
    return (
      <>
        {!attended && (
          <Card className="flex flex-wrap items-center justify-between gap-3 py-3">
            <p className="flex items-center gap-2 text-sm">
              <ScanLine aria-hidden className="size-5 shrink-0 text-zinc-500" />
              אפשר לשאול ולהצביע גם מהבית. בכיתה? סמנו נוכחות בסריקת הקוד שעל הלוח.
            </p>
            <Button variant="secondary" size="sm" onClick={goToAttendance}>
              לנוכחות
            </Button>
          </Card>
        )}
        <StudentLivePanel sessionId={sessionId} active paused={paused} />
      </>
    );

  return (
    <>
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
