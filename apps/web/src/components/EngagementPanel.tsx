import type { RecordModel } from 'pocketbase';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Camera, CircleHelp, ImageUp, Lock, LockOpen, Pencil, Plus, X } from '../lib/icons';
import { pb } from '../lib/pb';
import { useAction } from '../lib/useAction';
import { type PollRecord, tally, useLiveRecords } from '../lib/useLiveRecords';
import { FeedBoard } from './Feed';
import PollBars from './PollBars';
import PollTimer from './PollTimer';
import { Badge, Button, Card, ErrorText, Field, FilePicker, IconButton, inputClass, Section } from './ui';

interface Draft {
  question: string;
  options: string[];
  correctIndex: number | null;
}

type Editing = Draft & { source: 'ai' | 'manual' };

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 6;

/** The lecturer's live tab: how lost the class is and the poll on one side, the questions on the other. */
export default function EngagementPanel({ sessionId, active, paused }: { sessionId: string; active: boolean; paused: boolean }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        {active && <ConfusionCard sessionId={sessionId} />}
        <PollManager sessionId={sessionId} active={active} />
      </div>
      <div className="flex flex-col gap-4">
        {active && <QuestionsSwitch sessionId={sessionId} paused={paused} />}
        <FeedBoard scope={{ sessionId }} />
      </div>
    </div>
  );
}

/** Some lecturers want phones down during class: students then ask after it, in the course forum or the lecture comments. */
function QuestionsSwitch({ sessionId, paused }: { sessionId: string; paused: boolean }) {
  const { run, busy, error } = useAction();
  const Icon = paused ? Lock : LockOpen;
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 py-3">
      <p className="flex items-center gap-2 text-sm">
        <Icon aria-hidden className="size-4 text-zinc-500" />
        שאלות בזמן השיעור: <b>{paused ? 'סגורות, הסטודנטים ישאלו אחרי השיעור' : 'פתוחות'}</b>
      </p>
      <Button variant="secondary" size="sm" loading={busy} onClick={() => run(() => api.put(`/sessions/${sessionId}/questions`, { paused: !paused }))}>
        {paused ? 'פתיחת שאלות' : 'שאלות רק אחרי השיעור'}
      </Button>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function ConfusionCard({ sessionId }: { sessionId: string }) {
  const signals = useLiveRecords('lost_signals', pb.filter('session = {:s}', { s: sessionId }));
  const [level, setLevel] = useState({ lost: 0, present: 0, ratio: 0, windowSec: 120 });

  // The server owns the rolling window; refetch on every new signal, and every 10 s so old signals fall out of it.
  useEffect(() => {
    let stopped = false;
    const load = () =>
      api.get<typeof level>(`/sessions/${sessionId}/confusion`).then(
        (l) => !stopped && setLevel(l),
        (e) => console.error('confusion', e),
      );
    load();
    const id = setInterval(load, 10_000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [sessionId, signals.length]);

  const pct = Math.round(level.ratio * 100);
  const high = pct >= 30;
  const raised = pct >= 15;
  return (
    <Card className={high ? 'border-warn-line bg-warn-soft' : ''}>
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          <CircleHelp aria-hidden className="size-5" />
          הלכו לאיבוד
        </h2>
        <span className="text-sm text-zinc-600">2 הדקות האחרונות</span>
      </div>
      <p className="mb-2">
        <span className="text-4xl font-bold tabular-nums">{level.lost}</span> <span className="text-zinc-700">מתוך {level.present} לחצו "הלכתי לאיבוד"</span>
      </p>
      <div className="h-3 overflow-hidden rounded-full bg-zinc-200" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="אחוז שהלכו לאיבוד">
        <div className={`h-full rounded-full transition-all duration-700 ${raised ? 'bg-warn' : 'bg-zinc-500'}`} style={{ width: `${Math.max(pct, 2)}%` }} />
      </div>
      {high && <p className="mt-2 font-semibold text-warn">כדאי לעצור ולהסביר שוב</p>}
    </Card>
  );
}

function PollManager({ sessionId, active }: { sessionId: string; active: boolean }) {
  const polls = useLiveRecords<PollRecord>('polls', pb.filter('session = {:s}', { s: sessionId }));
  // Only the open poll; once closed its results live on the projector and the lecture page.
  const shown = polls.find((p) => p.status === 'open');
  const votes = useLiveRecords<RecordModel & { option_index: number }>('poll_votes', pb.filter('poll = {:p}', { p: shown?.id ?? '' }), '', !!shown);
  // correct_index is hidden from PB reads; remember it from the API response of the poll we launched.
  const [answers, setAnswers] = useState<Record<string, number | null>>({});
  const [drafts, setDrafts] = useState<Draft[]>([]);
  // The lecturer's example was "close it after two minutes"; 0 = close by hand.
  const [durationSec, setDurationSec] = useState(120);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [task, setTask] = useState<'' | 'drafts' | 'launch' | 'close'>('');
  const { run, error } = useAction();
  const busy = task !== '';

  const go = (label: typeof task, fn: () => Promise<unknown>) => {
    setTask(label);
    return run(fn).finally(() => setTask(''));
  };

  const launch = (body: Record<string, unknown>) =>
    go('launch', async () => {
      const p = await api.post<{ id: string; correctIndex: number | null }>(`/sessions/${sessionId}/polls`, { ...body, open: true, ...(durationSec ? { durationSec } : {}) });
      setAnswers((a) => ({ ...a, [p.id]: p.correctIndex }));
      setEditing(null);
      setDrafts([]);
    });

  const fromSlide = (file: File) => {
    const form = new FormData();
    form.set('slide', file);
    return go('drafts', async () => setDrafts((await api.upload<{ drafts: Draft[] }>('/polls/drafts', form)).drafts));
  };

  const close = (id: string) => go('close', () => api.post(`/polls/${id}/close`));

  const removeOption = (e: Editing, i: number) => {
    const c = e.correctIndex;
    setEditing({ ...e, options: e.options.filter((_, j) => j !== i), correctIndex: c === i ? null : c !== null && c > i ? c - 1 : c });
  };

  return (
    <Section title="סקר בכיתה">
      <div className="flex flex-col gap-4">
        {shown && (
          <div className="rounded-xl border border-zinc-200 p-3">
            <div className="mb-3 flex items-start justify-between gap-2">
              <p className="font-medium">{shown.question}</p>
              <Badge tone="dark">
                פתוח · {votes.length} הצבעות <PollTimer closesAt={shown.closes_at} className="ms-1" />
              </Badge>
            </div>
            {/* The lecturer sees the answer marked; students and the projector see it only after close. */}
            <PollBars options={shown.options} counts={tally(shown.options, votes)} correctIndex={answers[shown.id] ?? -1} />
            <Button className="mt-3 w-full" loading={task === 'close'} onClick={() => close(shown.id)}>
              סגירה וחשיפת התשובה
            </Button>
          </div>
        )}

        {active && !editing && (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-zinc-600">צלמו את השקף או העלו תמונה שלו: ה-AI יציע 3 שאלות, תבחרו אחת ותפתחו אותה לסטודנטים.</p>
            {/* Two pickers: "capture" forces the camera on phones, so the gallery or the computer needs its own. */}
            <div className="grid grid-cols-2 gap-2">
              <FilePicker label="צילום שקף" icon={Camera} accept="image/*" capture="environment" onFile={fromSlide} disabled={busy} variant="primary" />
              <FilePicker label="העלאת תמונה" icon={ImageUp} accept="image/*" onFile={fromSlide} disabled={busy} />
            </div>
            <Button variant="ghost" icon={Pencil} onClick={() => setEditing({ question: '', options: ['', ''], correctIndex: null, source: 'manual' })} disabled={busy}>
              כתיבת שאלה ידנית
            </Button>
            {task === 'drafts' && (
              <p role="status" className="text-sm text-zinc-600">
                ה-AI מכין 3 שאלות…
              </p>
            )}
          </div>
        )}

        {drafts.length > 0 && !editing && (
          <ul className="flex flex-col gap-2" aria-label="הצעות לשאלות">
            {drafts.map((d, i) => (
              <li key={i}>
                <button onClick={() => setEditing({ ...structuredClone(d), source: 'ai' })} className="w-full rounded-xl border border-zinc-200 p-3 text-start hover:border-accent hover:bg-zinc-50">
                  <p className="font-medium">{d.question}</p>
                  <p className="mt-1 text-xs text-zinc-600">{d.options.map((o, j) => (j === d.correctIndex ? `✓ ${o}` : o)).join(' · ')}</p>
                </button>
              </li>
            ))}
          </ul>
        )}

        {editing && (
          <div className="flex flex-col gap-3">
            <Field label="השאלה">
              <textarea value={editing.question} onChange={(e) => setEditing({ ...editing, question: e.target.value })} rows={2} maxLength={300} aria-label="שאלה" className={inputClass} />
            </Field>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm text-zinc-600">התשובות. סמנו את הנכונה (לא חובה: בלי סימון זה סקר דעה).</legend>
              {editing.options.map((o, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="correct"
                    checked={editing.correctIndex === i}
                    onChange={() => setEditing({ ...editing, correctIndex: i })}
                    className="size-5 shrink-0 accent-zinc-950"
                    aria-label={`תשובה ${i + 1} נכונה`}
                  />
                  <input
                    value={o}
                    maxLength={120}
                    placeholder={`תשובה ${i + 1}`}
                    aria-label={`תשובה ${i + 1}`}
                    onChange={(e) => setEditing({ ...editing, options: editing.options.map((x, j) => (j === i ? e.target.value : x)) })}
                    className={`${inputClass} flex-1`}
                  />
                  {editing.options.length > MIN_OPTIONS && <IconButton icon={X} label={`הסרת תשובה ${i + 1}`} onClick={() => removeOption(editing, i)} />}
                </div>
              ))}
            </fieldset>
            {editing.options.length < MAX_OPTIONS && (
              <Button variant="ghost" icon={Plus} className="self-start" onClick={() => setEditing({ ...editing, options: [...editing.options, ''] })}>
                הוספת תשובה
              </Button>
            )}
            <Field label="סגירה אוטומטית אחרי">
              <select value={durationSec} onChange={(e) => setDurationSec(Number(e.target.value))} aria-label="סגירה אוטומטית" className={inputClass}>
                <option value={60}>דקה</option>
                <option value={120}>2 דקות</option>
                <option value={300}>5 דקות</option>
                <option value={0}>בלי הגבלה</option>
              </select>
            </Field>
            <div className="flex gap-2">
              <Button className="flex-1" loading={task === 'launch'} disabled={busy} onClick={() => launch({ ...editing })}>
                פתיחת הסקר
              </Button>
              <Button variant="secondary" onClick={() => setEditing(null)}>
                ביטול
              </Button>
            </div>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </Section>
  );
}
