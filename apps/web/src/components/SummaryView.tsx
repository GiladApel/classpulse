import { formatSec, type LectureSummary, type Timeline } from '../lib/content';
import { TriangleAlert } from '../lib/icons';
import { Bidi } from './ui/Bidi';

/** Lecture summary; with a timeline (lecturer only), "I'm lost" spikes are drawn over the chapters. */
export default function SummaryView({ summary, timeline }: { summary: LectureSummary; timeline?: Timeline | null }) {
  const lastChapter = summary.chapters[summary.chapters.length - 1]?.startSec ?? 0;
  const end = Math.max(lastChapter + 300, ...(timeline?.buckets.filter((b) => b.count > 0).map((b) => b.t + timeline.bucketSec) ?? [0]));
  const pos = (t: number) => `${Math.min(100, Math.max(0, (t / end) * 100))}%`;
  const peak = Math.max(1, ...(timeline?.buckets.map((b) => b.count) ?? [1]));

  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-xl bg-zinc-100 p-3 leading-relaxed text-zinc-950">{summary.tldr}</p>

      {timeline && (
        <div>
          <h3 className="mb-2 font-semibold">ציר זמן: פרקים ו"הלכתי לאיבוד"</h3>
          <div className="relative h-16 overflow-hidden rounded-lg bg-zinc-100" dir="ltr">
            {timeline.buckets.map((b) =>
              b.count > 0 ? (
                <div
                  key={b.t}
                  className={`absolute bottom-0 ${timeline.spikes.some((s) => s.t === b.t) ? 'bg-red-500' : 'bg-amber-300'}`}
                  style={{ left: pos(b.t), width: `max(3px, ${(timeline.bucketSec / end) * 100}%)`, height: `${(b.count / peak) * 100}%` }}
                  title={`${formatSec(b.t)} · ${b.count} לחצו`}
                />
              ) : null,
            )}
            {summary.chapters.map((c) => (
              <div key={c.startSec} className="absolute inset-y-0 border-s border-zinc-950" style={{ left: pos(c.startSec) }} title={c.title} />
            ))}
          </div>
          {timeline.spikes.length > 0 ? (
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {timeline.spikes.map((s) => (
                <li key={s.t} className="flex items-start gap-1.5 text-warn">
                  <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  <span>
                    <bdi dir="ltr" className="tabular-nums">{formatSec(s.t)}</bdi> · {s.count} סטודנטים הלכו לאיבוד{s.chapter && <> בפרק "{s.chapter}"</>}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-zinc-600">
              {timeline.buckets.some((b) => b.count > 0) ? 'היו לחיצות בודדות, בלי רגע שבו כמה סטודנטים הלכו לאיבוד יחד.' : 'אף אחד לא לחץ "הלכתי לאיבוד" בשיעור.'}
            </p>
          )}
        </div>
      )}

      <section>
        <h3 className="mb-2 font-semibold">פרקים</h3>
        <ol className="flex flex-col gap-2">
          {summary.chapters.map((c) => (
            <li key={c.startSec} className="flex gap-3">
              <span className="w-14 shrink-0 text-sm tabular-nums text-zinc-950" dir="ltr">
                {formatSec(c.startSec)}
              </span>
              <span>
                <span className="font-medium"><Bidi>{c.title}</Bidi></span>
                {c.summary && <span className="text-zinc-600"> — <Bidi>{c.summary}</Bidi></span>}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {summary.concepts.length > 0 && (
        <section>
          <h3 className="mb-2 font-semibold">מושגי מפתח</h3>
          <dl className="grid gap-2 sm:grid-cols-2">
            {summary.concepts.map((c) => (
              <div key={c.term} className="rounded-lg border border-zinc-200 p-2">
                <dt className="font-medium"><Bidi>{c.term}</Bidi></dt>
                <dd className="text-sm text-zinc-600"><Bidi>{c.explanation}</Bidi></dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {summary.questions.length > 0 && (
        <section>
          <h3 className="mb-2 font-semibold">שאלות לחזרה</h3>
          <ol className="flex flex-col gap-2">
            {summary.questions.map((q, i) => (
              <li key={i}>
                <details className="rounded-lg border border-zinc-200 p-2">
                  <summary className="cursor-pointer font-medium">
                    {i + 1}. <Bidi>{q.question}</Bidi>
                  </summary>
                  <p className="mt-1 text-sm text-zinc-700"><Bidi>{q.answer}</Bidi></p>
                </details>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
