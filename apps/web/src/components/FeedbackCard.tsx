import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { CircleCheck, EyeOff } from '../lib/icons';
import { useAction } from '../lib/useAction';
import ExportMenu from './ExportMenu';
import { Button, Card, ErrorText, inputClass, Section } from './ui';

export const FEEDBACK_LABELS = {
  clear: 'ברור ובקצב טוב',
  too_fast: 'מהיר מדי',
  too_slow: 'איטי מדי',
  unclear: 'החומר לא היה ברור',
} as const;
type Rating = keyof typeof FEEDBACK_LABELS;

/** Student: optional, anonymous feedback once the lecture has ended. Renders nothing when it is not open. */
export default function FeedbackCard({ sessionId, ended }: { sessionId: string; ended: boolean }) {
  const [state, setState] = useState<'hidden' | 'open' | 'sent'>('hidden');
  const [rating, setRating] = useState<Rating | null>(null);
  const { run, busy, error } = useAction();

  useEffect(() => {
    if (!ended) return setState('hidden');
    api.get<{ open: boolean }>(`/sessions/${sessionId}/feedback/status`).then(
      (s) => setState(s.open ? 'open' : 'hidden'),
      () => setState('hidden'),
    );
  }, [sessionId, ended]);

  if (state === 'hidden') return null;
  if (state === 'sent')
    return (
      <Card className="flex items-center justify-center gap-2 text-ok">
        <CircleCheck aria-hidden className="size-5" />
        <p className="font-medium">תודה על המשוב!</p>
      </Card>
    );

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!rating) return;
    const comment = new FormData(e.currentTarget).get('comment') ?? '';
    run(async () => {
      await api.post(`/sessions/${sessionId}/feedback`, { rating, comment });
      setState('sent');
    });
  };

  return (
    <Card className="border-2 border-accent">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-bold">איך היה השיעור?</h2>
          <p className="flex items-start gap-1.5 text-sm text-zinc-600">
            <EyeOff aria-hidden className="mt-0.5 size-4 shrink-0" />
            המשוב אנונימי: המרצה רואה רק סיכום של כל התשובות, בלי שמות. לא חובה למלא.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="איך היה השיעור?">
          {(Object.keys(FEEDBACK_LABELS) as Rating[]).map((r) => (
            <Button key={r} type="button" role="radio" aria-checked={rating === r} variant={rating === r ? 'primary' : 'secondary'} size="lg" onClick={() => setRating(r)}>
              {FEEDBACK_LABELS[r]}
            </Button>
          ))}
        </div>
        {rating && (
          <>
            <textarea name="comment" maxLength={1000} rows={3} placeholder="רוצים לפרט? (לא חובה)" aria-label="פירוט" className={inputClass} />
            <Button type="submit" loading={busy}>
              שליחת משוב
            </Button>
          </>
        )}
        <Button type="button" variant="ghost" onClick={() => setState('hidden')}>
          לא עכשיו
        </Button>
        <ErrorText>{error}</ErrorText>
      </form>
    </Card>
  );
}

interface Summary {
  responses: number;
  visible: boolean;
  counts: Record<Rating, number> | null;
  comments: { rating: Rating; text: string }[];
}

/** Lecturer: the aggregate only, and only from 3 answers, so no single student can be identified. */
export function FeedbackResults({ sessionId }: { sessionId: string }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const { run, busy, error } = useAction();
  const load = useCallback(() => run(() => api.get<Summary>(`/sessions/${sessionId}/feedback`).then(setSummary)), [sessionId, run]);
  useEffect(() => {
    load();
  }, [load]);

  if (!summary) return <ErrorText onRetry={load}>{error}</ErrorText>;
  const max = Math.max(1, ...Object.values(summary.counts ?? {}));
  return (
    <Section
      title={
        <>
          הערות על השיעור <span className="text-sm font-normal text-zinc-600">({summary.responses} תשובות · אנונימי)</span>
        </>
      }
      actions={
        <>
          <Button variant="ghost" size="sm" loading={busy} onClick={load}>
            רענון
          </Button>
          {/* The lecture's questions and the comments (anonymous, from 3 answers) as a spreadsheet. */}
          <ExportMenu path={`/sessions/${sessionId}/comments/export`} label="ייצוא ההערות" />
        </>
      }
    >
      <ErrorText>{error}</ErrorText>
      {!summary.visible ? (
        <p className="text-sm text-zinc-600">התוצאות יוצגו מ-3 תשובות, כדי שאי אפשר יהיה לזהות מי ענה. ההערות פתוחות שבוע מסיום השיעור, לכל הרשומים לקורס.</p>
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {(Object.keys(FEEDBACK_LABELS) as Rating[]).map((r) => (
              <li key={r} className="flex items-center gap-3">
                <span className="w-40 shrink-0 text-sm">{FEEDBACK_LABELS[r]}</span>
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-zinc-100">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${((summary.counts?.[r] ?? 0) / max) * 100}%` }} />
                </div>
                <span className="w-6 text-end tabular-nums">{summary.counts?.[r] ?? 0}</span>
              </li>
            ))}
          </ul>
          {summary.comments.length > 0 && (
            <ul className="mt-4 flex flex-col gap-2 border-t border-zinc-100 pt-3">
              {summary.comments.map((c, i) => (
                <li key={i} className="text-sm">
                  <span className="text-zinc-500">{FEEDBACK_LABELS[c.rating]} · </span>
                  <span className="whitespace-pre-wrap">{c.text}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Section>
  );
}
