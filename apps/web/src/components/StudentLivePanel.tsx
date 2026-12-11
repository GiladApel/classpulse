import { type FormEvent, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { rememberMyPost } from '../lib/myPosts';
import { CircleCheck, CircleHelp, EyeOff } from '../lib/icons';
import { pb } from '../lib/pb';
import { useAction } from '../lib/useAction';
import { useCountdown } from '../lib/useChallenge';
import { currentPoll, type PollRecord, useLiveRecords, useTick } from '../lib/useLiveRecords';
import { Feed } from './Feed';
import FeedbackCard from './FeedbackCard';
import PollBars from './PollBars';
import PollTimer from './PollTimer';
import { Badge, Button, Card, ErrorText, inputClass } from './ui';
import { Bidi } from './ui/Bidi';

/**
 * The student's phone during a lesson: an open poll first, then "I'm lost", then the questions. Nothing is hidden while
 * a poll is open: a student who does not want to vote can still say they are lost. Nothing is fixed to the bottom
 * either (a fixed button covered the poll's answers).
 */
export default function StudentLivePanel({ sessionId, active, paused }: { sessionId: string; active: boolean; paused: boolean }) {
  const poll = useStudentPoll(sessionId);
  return (
    <div className="flex w-full flex-col gap-4 text-start">
      <FeedbackCard sessionId={sessionId} ended={!active} />
      <PollCard {...poll} />
      {active && <LostButton sessionId={sessionId} />}
      <Feed scope={{ sessionId }} canPost={!paused} pausedNote={paused} />
    </div>
  );
}

function LostButton({ sessionId }: { sessionId: string }) {
  const [until, setUntil] = useState<string>();
  // false: the server had already counted a tap from this student within the cooldown (e.g. after a reload).
  const [accepted, setAccepted] = useState(true);
  const [note, setNote] = useState<'open' | 'sent' | 'closed'>('closed');
  const left = useCountdown(until);
  const { run, busy, error } = useAction();

  const signal = () =>
    run(async () => {
      const r = await api.post<{ accepted: boolean; retryInSec: number }>(`/sessions/${sessionId}/lost`);
      setUntil(new Date(Date.now() + r.retryInSec * 1000).toISOString());
      setAccepted(r.accepted);
      if (r.accepted) setNote('open');
    });

  // The tap says *when* students got lost; this optional note says *what*, as an anonymous post in the questions feed.
  const sendNote = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get('text') ?? '').trim();
    if (text)
      run(async () => {
        rememberMyPost((await api.post<{ id: string }>(`/sessions/${sessionId}/posts`, { text, anonymous: true })).id);
        setNote('sent');
      });
  };

  return (
    <div className="flex flex-col gap-2">
      <button
        onClick={signal}
        disabled={left > 0 || busy}
        className="flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl bg-accent px-4 text-xl font-bold text-white transition active:scale-[0.98] disabled:bg-zinc-200 disabled:text-zinc-700"
      >
        {left > 0 ? (
          <>
            <CircleCheck aria-hidden className="size-6" />
            {accepted ? 'המרצה קיבל/ה את זה' : 'הלחיצה הקודמת שלך כבר נספרה'} <span className="text-base font-normal tabular-nums">· שוב בעוד {left}</span>
          </>
        ) : (
          <>
            <CircleHelp aria-hidden className="size-6" />
            הלכתי לאיבוד
          </>
        )}
      </button>
      <p className="flex items-center justify-center gap-1.5 text-xs text-zinc-600">
        <EyeOff aria-hidden className="size-3.5" />
        אנונימי לגמרי: המרצה רואה רק כמה סטודנטים לחצו.
      </p>
      {note === 'open' && (
        <Card>
          <form onSubmit={sendNote} className="flex flex-col gap-2">
            <label className="text-sm font-medium" htmlFor="lost-note">
              רוצים לכתוב מה לא ברור? (לא חובה)
            </label>
            <textarea id="lost-note" name="text" maxLength={500} rows={2} autoFocus placeholder="למשל: לא הבנתי את הדוגמה האחרונה" className={inputClass} />
            <div className="flex items-center justify-between gap-2">
              <Button type="button" variant="ghost" onClick={() => setNote('closed')}>
                לא תודה
              </Button>
              <Button type="submit" loading={busy}>
                שליחה כשאלה אנונימית
              </Button>
            </div>
          </form>
        </Card>
      )}
      {note === 'sent' && (
        <p role="status" className="self-center text-sm text-ok">
          נוסף לשאלות ✓ חברים לכיתה יכולים להצביע עליה
        </p>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** The poll a student should see now (open, or closed in the last 2 minutes) and their vote in it. */
function useStudentPoll(sessionId: string) {
  useTick(5000);
  const userId = pb.authStore.record?.id ?? '';
  const polls = useLiveRecords<PollRecord>('polls', pb.filter('session = {:s}', { s: sessionId }));
  const poll = currentPoll(polls, 120);
  const myVotes = useLiveRecords<PollRecord & { option_index: number }>('poll_votes', pb.filter('poll = {:p} && student = {:u}', { p: poll?.id ?? '', u: userId }), '', !!poll);
  const [pending, setPending] = useState(-1);
  const { run, error, setError } = useAction();

  useEffect(() => {
    setPending(-1);
    setError('');
  }, [poll?.id, setError]);

  const vote = (i: number) => {
    if (!poll) return;
    setPending(i);
    run(() => api.post(`/polls/${poll.id}/votes`, { optionIndex: i })).then((ok) => ok === undefined && setPending(-1));
  };

  return { poll, mine: myVotes[0]?.option_index ?? pending, vote, error };
}

function PollCard({ poll, mine, vote, error }: ReturnType<typeof useStudentPoll>) {
  const ref = useRef<HTMLDivElement>(null);
  const open = poll?.status === 'open';

  // FR-PL-03: the phone "switches" to a newly opened poll.
  useEffect(() => {
    if (!open) return;
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    navigator.vibrate?.(150);
  }, [poll?.id, open]);

  if (!poll) return null;
  return (
    <div ref={ref} className="scroll-mt-20">
      <Card className={open ? 'border-2 border-accent' : ''}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <Badge tone={open ? 'dark' : 'neutral'}>{open ? 'סקר פתוח' : 'תוצאות הסקר'}</Badge>
          {open && <PollTimer closesAt={poll.closes_at} className="text-sm text-zinc-700" />}
        </div>
        <h2 className="mb-4 text-xl font-bold"><Bidi>{poll.question}</Bidi></h2>
        {open ? (
          <div className="flex flex-col gap-2">
            {poll.options.map((o, i) => (
              <Button key={i} variant={mine === i ? 'primary' : 'secondary'} size="lg" disabled={mine >= 0} onClick={() => vote(i)} className="justify-start text-start">
                <Bidi>{o}</Bidi>
              </Button>
            ))}
            {mine >= 0 && (
              <p role="status" className="flex items-center gap-1.5 text-sm text-ok">
                <CircleCheck aria-hidden className="size-4" />
                ההצבעה נקלטה. התוצאות יוצגו כשהסקר ייסגר.
              </p>
            )}
          </div>
        ) : (
          <PollBars options={poll.options} counts={poll.results?.counts ?? poll.options.map(() => 0)} correctIndex={poll.answer_index} mine={mine} />
        )}
        <ErrorText>{error}</ErrorText>
      </Card>
    </div>
  );
}

