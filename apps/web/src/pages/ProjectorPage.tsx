import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import PollBars from '../components/PollBars';
import PollTimer from '../components/PollTimer';
import { api, ApiError } from '../lib/api';
import { Maximize, Smartphone } from '../lib/icons';
import { pb } from '../lib/pb';
import { useAttendance } from '../lib/useAttendance';
import { isRunning, useCountdown, useLatestChallenge } from '../lib/useChallenge';
import { currentPoll, type PollRecord, tally, useLiveRecords, useTick } from '../lib/useLiveRecords';

interface QrTicket {
  token: string;
  refreshInMs: number;
}

const QR_OPTIONS = { width: 720, margin: 1, errorCorrectionLevel: 'M' } as const;

/** True for a few seconds after the mouse moves, so the projected screen shows no controls while the lecturer talks. */
function useMouseActive(ms = 2500) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setActive(true);
      clearTimeout(timer);
      timer = setTimeout(() => setActive(false), ms);
    };
    window.addEventListener('mousemove', wake);
    return () => {
      window.removeEventListener('mousemove', wake);
      clearTimeout(timer);
    };
  }, [ms]);
  return active;
}

/**
 * The projected screen, readable from the back row: light background (projectors wash out dark ones), a large rotating
 * QR with the live count, a poll's results or a seat check when one runs. The QR switches to the roll-call code while one runs.
 */
export default function ProjectorPage() {
  const { id = '' } = useParams();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ended, setEnded] = useState(false);
  const [offline, setOffline] = useState(false);
  const [cycle, setCycle] = useState({ key: 0, ms: 10_000 });
  const [url, setUrl] = useState('');
  const { present } = useAttendance(id);
  const challenge = useLatestChallenge(id);
  const left = useCountdown(challenge?.expires_at);
  const running = isRunning(challenge, left);
  const rollcallId = running && challenge.type === 'rollcall' ? challenge.id : '';
  const visualPing = running && challenge.type === 'visual_ping';
  const controls = useMouseActive();
  useTick(5000);
  const polls = useLiveRecords<PollRecord>('polls', pb.filter('session = {:s}', { s: id }));
  // A challenge outranks a poll; a closed poll's results stay up for 60 s.
  const poll = running ? null : currentPoll(polls, 60);
  const votes = useLiveRecords<PollRecord & { option_index: number }>('poll_votes', pb.filter('poll = {:p}', { p: poll?.id ?? '' }), '', !!poll);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const path = rollcallId ? `/challenges/${rollcallId}/qr` : `/sessions/${id}/qr`;
    const prefix = rollcallId ? '/r/' : '/c/';

    const tick = async () => {
      try {
        const { token, refreshInMs } = await api.get<QrTicket>(path);
        if (stopped) return;
        setOffline(false);
        const target = `${location.origin}${prefix}${token}`;
        setUrl(target);
        if (canvas.current) await QRCode.toCanvas(canvas.current, target, QR_OPTIONS);
        setCycle((c) => ({ key: c.key + 1, ms: refreshInMs }));
        timer = setTimeout(tick, refreshInMs + 50);
      } catch (e) {
        if (stopped) return;
        if (e instanceof ApiError && e.code === 'SESSION_ENDED') return setEnded(true);
        // A roll-call that just expired answers 409 until the countdown flips us back to the session QR.
        if (!(e instanceof ApiError && e.status === 409)) setOffline(true);
        timer = setTimeout(tick, 2000);
      }
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [id, rollcallId]);

  // The canvas unmounts while a poll or visual check is shown; redraw the last QR as soon as it is back.
  const showingQr = !ended && !poll && !visualPing;
  useEffect(() => {
    if (showingQr && url && canvas.current) QRCode.toCanvas(canvas.current, url, QR_OPTIONS).catch((e) => console.error('qr', e));
  }, [showingQr, url]);

  const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined);

  // A roll-call inverts the screen, so the room sees at once that the code changed.
  const dark = !!rollcallId;
  return (
    <main className={`relative flex min-h-dvh flex-col items-center justify-center gap-8 p-6 transition-colors ${dark ? 'bg-zinc-950 text-white' : 'bg-white text-zinc-950'}`}>
      {ended ? (
        <div className="text-center">
          <h1 className="text-6xl font-bold">השיעור הסתיים</h1>
          <p className="mt-6 text-5xl">
            <b className="tabular-nums">{present}</b> נוכחים
          </p>
        </div>
      ) : poll ? (
        <div className="flex w-full max-w-6xl flex-col gap-10">
          <h1 className="text-center text-6xl leading-tight font-bold">{poll.question}</h1>
          <PollBars
            size="xl"
            options={poll.options}
            counts={poll.status === 'closed' && poll.results ? poll.results.counts : tally(poll.options, votes)}
            correctIndex={poll.status === 'closed' ? poll.answer_index : -1}
          />
          <p className="flex items-center justify-center gap-6 text-3xl text-zinc-700">
            <span>{poll.status === 'open' ? 'הצביעו בטלפון' : 'הסקר נסגר'}</span>
            <span aria-hidden>·</span>
            <span>
              <b className="tabular-nums text-zinc-950">{poll.status === 'open' ? votes.length : (poll.results?.total ?? 0)}</b> הצבעות
            </span>
            {poll.status === 'open' && <PollTimer closesAt={poll.closes_at} className="font-semibold text-zinc-950" />}
          </p>
        </div>
      ) : visualPing ? (
        <div className="flex flex-col items-center gap-8 text-center">
          <Smartphone aria-hidden className="size-28" strokeWidth={1.5} />
          <h1 className="text-6xl font-bold">בדיקת נוכחות</h1>
          <p className="text-4xl text-zinc-700">הקישו בטלפון על המקום שבו אתם יושבים</p>
          <p className="text-9xl font-bold tabular-nums">{left}</p>
        </div>
      ) : (
        <div className="flex w-full max-w-7xl flex-col items-center justify-center gap-10 lg:flex-row lg:gap-16">
          <div className="flex flex-col items-center gap-6 text-center lg:w-[26rem] lg:shrink-0 lg:items-start lg:text-start">
            <h1 className="text-[clamp(2rem,5vh,3.75rem)] leading-tight font-bold">{rollcallId ? 'בדיקת נוכחות: סרקו שוב' : 'סרקו עם מצלמת הטלפון'}</h1>
            {rollcallId ? (
              <p className="text-9xl font-bold tabular-nums">{left}</p>
            ) : (
              <p className="text-4xl text-zinc-700">
                <span className="text-[clamp(3.5rem,11vh,6rem)] font-bold tabular-nums text-zinc-950">{present}</span> נרשמו
              </p>
            )}
            {offline && <p className="text-3xl font-semibold text-warn">אין חיבור לשרת. מנסה שוב…</p>}
          </div>
          <div className="rounded-3xl bg-white p-6 ring-4 ring-zinc-950">
            {/* qrcode writes an inline 720px size; the ! keeps the code inside the window on a laptop as well as on a projector. */}
            <canvas ref={canvas} aria-label="קוד QR לסימון נוכחות" className="block size-[min(45dvh,80vw,720px)]! lg:size-[min(62dvh,42vw,720px)]!" />
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-zinc-200">
              <div key={cycle.key} className="h-full bg-zinc-950" style={{ animation: `shrink ${cycle.ms}ms linear forwards` }} />
            </div>
          </div>
        </div>
      )}
      {/* Dev only: lets you test check-in on the same laptop (right-click → open in incognito). */}
      {import.meta.env.DEV && url && showingQr && (
        <a href={url} target="_blank" rel="noreferrer" className="absolute bottom-3 text-xs text-zinc-500 underline" dir="ltr">
          {url}
        </a>
      )}
      <button
        onClick={fullscreen}
        aria-label="מסך מלא"
        title="מסך מלא"
        className={`absolute top-4 end-4 inline-flex size-12 items-center justify-center rounded-xl bg-zinc-100 text-zinc-900 transition-opacity hover:bg-zinc-200 focus:opacity-100 ${controls ? 'opacity-100' : 'opacity-0'}`}
      >
        <Maximize aria-hidden className="size-6" />
      </button>
      <style>{'@keyframes shrink { from { width: 100% } to { width: 0% } }'}</style>
    </main>
  );
}
