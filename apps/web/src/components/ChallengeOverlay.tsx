import { type KeyboardEvent, type MouseEvent, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { CircleCheck, EyeOff, ScanLine, Timer } from '../lib/icons';
import { pb } from '../lib/pb';
import { errorMessage } from '../lib/useAction';
import { isAfterClass, isRunning, until, useCountdown, useLatestChallenge, useProtectedFileUrl } from '../lib/useChallenge';
import { ErrorText } from './ui';

type Point = { x: number; y: number };
type TapState = { kind: 'idle' } | ({ kind: 'sending' } & Point) | { kind: 'done'; x?: number; y?: number } | { kind: 'error'; message: string };

/**
 * A checked-in student's attendance check: full screen while a live check runs in class, or a card on the lesson page
 * for an after-class check, which stays open for a day.
 */
export default function ChallengeOverlay({ sessionId }: { sessionId: string }) {
  const challenge = useLatestChallenge(sessionId);
  const left = useCountdown(challenge?.expires_at);
  const imageUrl = useProtectedFileUrl(challenge?.type === 'visual_ping' ? challenge : null, 'image');
  const [state, setState] = useState<TapState>({ kind: 'idle' });

  // Reset per challenge, and restore "already answered" after a page reload.
  useEffect(() => {
    setState({ kind: 'idle' });
    if (!challenge) return;
    pb.collection('challenge_responses')
      .getList(1, 1, { filter: pb.filter('challenge = {:c} && student = {:u}', { c: challenge.id, u: pb.authStore.record?.id ?? '' }) })
      .then((r) => r.items[0] && setState({ kind: 'done', x: r.items[0].x, y: r.items[0].y }))
      .catch((e) => console.error('challenge_responses', e));
  }, [challenge?.id]);

  if (!isRunning(challenge, left)) return null;

  const tap = async ({ x, y }: Point) => {
    if (state.kind !== 'idle' && state.kind !== 'error') return;
    setState({ kind: 'sending', x, y });
    try {
      await api.post(`/challenges/${challenge.id}/responses`, { tap: { x, y } });
      setState({ kind: 'done', x, y });
    } catch (err) {
      setState({ kind: 'error', message: errorMessage(err) });
    }
  };

  const done = state.kind === 'done';
  const picker = <SeatPicker imageUrl={imageUrl} state={state} onPick={tap} />;
  const blurNote = (
    <p className="flex items-center justify-center gap-1.5 text-xs">
      <EyeOff aria-hidden className="size-3.5" />
      התמונה מטושטשת בכוונה: אף אחד לא מזוהה בה.
    </p>
  );

  if (isAfterClass(challenge)) {
    return (
      <section className="flex flex-col gap-3 rounded-2xl border border-warn-line bg-warn-soft p-4" aria-label="בדיקת נוכחות">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">בדיקת נוכחות לשיעור הזה</h2>
          <span className="text-sm text-warn">פתוחה עד {until(challenge.expires_at)}</span>
        </div>
        <Instruction done={done}>מספר הנוכחים לא התאים לתמונת הכיתה. הקישו על המקום שבו ישבתם.</Instruction>
        {picker}
        <ErrorText>{state.kind === 'error' && state.message}</ErrorText>
        <div className="text-zinc-700">{blurNote}</div>
        <p className="text-xs text-zinc-700">מי שלא יענה יסומן לבדיקה של המרצה.</p>
      </section>
    );
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="check-title" className="fixed inset-0 z-50 flex flex-col bg-zinc-950 p-4 text-white">
      <div className="mb-4 flex items-center justify-between">
        <h2 id="check-title" className="text-xl font-bold">
          בדיקת נוכחות
        </h2>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-lg tabular-nums" aria-label={`נותרו ${left} שניות`}>
          <Timer aria-hidden className="size-4" />
          {left}
        </span>
      </div>

      {challenge.type === 'rollcall' ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <ScanLine aria-hidden className="size-20" strokeWidth={1.5} />
          <p className="text-2xl font-semibold">סרקו עכשיו את הקוד החדש שעל הלוח</p>
          <p className="text-zinc-400">פתחו את מצלמת הטלפון וכוונו אל המסך בכיתה</p>
        </div>
      ) : (
        <>
          <div className="mb-3 text-lg">
            <Instruction done={done}>הקישו על המקום שבו אתם יושבים</Instruction>
          </div>
          {picker}
          {state.kind === 'error' && (
            <p role="alert" className="mt-3 rounded-xl bg-white px-3 py-2 text-bad">
              {state.message}
            </p>
          )}
          <div className="mt-auto pt-4 text-zinc-400">{blurNote}</div>
        </>
      )}
    </div>
  );
}

function Instruction({ done, children }: { done: boolean; children: React.ReactNode }) {
  return done ? (
    <p role="status" className="flex items-center gap-2 font-semibold">
      <CircleCheck aria-hidden className="size-5 text-green-500" />
      התקבל ✓ תודה!
    </p>
  ) : (
    <p>{children}</p>
  );
}

/**
 * The blurred photo to point at your seat. Tap it, or focus it and move the marker with the arrow keys, then press Enter.
 */
function SeatPicker({ imageUrl, state, onPick }: { imageUrl: string; state: TapState; onPick: (p: Point) => void }) {
  const [cursor, setCursor] = useState<Point>({ x: 0.5, y: 0.5 });
  const [usingKeys, setUsingKeys] = useState(false);
  const marked = state.kind === 'sending' || (state.kind === 'done' && state.x !== undefined && state.y !== undefined) ? (state as Point) : null;
  const shown = marked ?? (usingKeys ? cursor : null);

  const click = (e: MouseEvent<HTMLImageElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onPick({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  };

  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    // In RTL the left arrow still moves the marker left on the picture.
    const move: Record<string, Point> = { ArrowLeft: { x: -0.05, y: 0 }, ArrowRight: { x: 0.05, y: 0 }, ArrowUp: { x: 0, y: -0.05 }, ArrowDown: { x: 0, y: 0.05 } };
    if (move[e.key]) {
      e.preventDefault();
      setUsingKeys(true);
      setCursor((c) => ({ x: clamp(c.x + move[e.key].x), y: clamp(c.y + move[e.key].y) }));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onPick(cursor);
    }
  };

  return (
    <div
      tabIndex={0}
      onKeyDown={key}
      aria-label="תמונת הכיתה: הקישו על המקום שלכם, או הזיזו את הסמן בחצים ואשרו ב-Enter"
      className="relative mx-auto w-full max-w-xl rounded-xl"
    >
      {imageUrl ? (
        <img src={imageUrl} alt="תמונת הכיתה (מטושטשת)" onClick={click} className="block w-full cursor-crosshair rounded-xl select-none" draggable={false} />
      ) : (
        <div className="aspect-video animate-pulse rounded-xl bg-zinc-300/40" />
      )}
      {shown && (
        <span
          aria-hidden
          className={`pointer-events-none absolute size-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white shadow-lg ${marked ? 'bg-green-600' : 'bg-zinc-950'}`}
          style={{ left: `${shown.x * 100}%`, top: `${shown.y * 100}%` }}
        />
      )}
    </div>
  );
}
