import type { GuideOutline, HomeworkReport as Report, SubmissionView } from '../lib/content';
import { Bidi } from './ui/Bidi';

const tone = (score: number) => (score >= 85 ? 'text-ok bg-ok-soft' : score >= 60 ? 'text-warn bg-warn-soft' : 'text-bad bg-bad-soft');

/**
 * One review (a practice check or the graded hand-in): the total and, for each section, what meets the requirements,
 * what is missing and where to go. The requirements themselves are shown to the lecturer only.
 */
export default function HomeworkReport({
  report,
  total,
  outline,
  commonMistakes = [],
  lecturer = false,
}: {
  report: Report;
  total: number | null;
  outline: GuideOutline;
  commonMistakes?: SubmissionView['commonMistakes'];
  lecturer?: boolean;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-5xl font-bold tabular-nums text-zinc-900">{total}</span>
        <span className="text-zinc-600">/ 100</span>
      </div>

      {report.marks.some((m) => !m.answered) && (
        <div className="rounded-xl border border-warn-line bg-warn-soft px-3 py-2 text-sm text-warn">
          <b>סעיפים שלא נענו:</b>{' '}
          {outline.questions
            .flatMap((q, qi) => q.sections.map((sec, si) => ({ sec, label: `${qi + 1}${q.sections.length > 1 ? String.fromCharCode(1488 + si) : ''}` })))
            .filter(({ sec }) => !report.marks.find((m) => m.id === sec.id)?.answered)
            .map(({ label }) => `שאלה ${label}`)
            .join(', ')}
        </div>
      )}

      <ol className="flex flex-col gap-4">
        {outline.questions.map((q, qi) => (
          <li key={q.id} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2 border-b border-zinc-200 pb-1">
              <h3 className="font-semibold">
                {qi + 1}. {q.title}
              </h3>
              <span className="tabular-nums font-semibold text-zinc-700">{report.questions.find((x) => x.id === q.id)?.score ?? 0}</span>
            </div>
            {q.sections.map((sec, si) => {
              const m = report.marks.find((x) => x.id === sec.id);
              return (
                <div key={sec.id} className="flex flex-col gap-1 rounded-xl border border-zinc-200 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-zinc-800">
                      {q.sections.length > 1 && <span className="text-zinc-600">{String.fromCharCode(1488 + si)}. </span>}
                      {sec.asked}
                      {lecturer && sec.requirements.length > 0 && <span className="block text-xs font-normal text-zinc-600">דרישות: {sec.requirements.join(' · ')}</span>}
                    </p>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-sm font-bold tabular-nums ${m?.answered ? tone(m.score) : 'bg-zinc-100 text-zinc-600'}`}>{m?.answered ? m.score : 'לא נענה'}</span>
                  </div>
                  {m?.meets && <p className="text-sm text-ok">✓ <Bidi>{m.meets}</Bidi></p>}
                  {m?.missing && <p className="text-sm text-bad">✗ <Bidi>{m.missing}</Bidi></p>}
                  {m?.direction && <p className="text-sm text-zinc-950">→ <Bidi>{m.direction}</Bidi></p>}
                </div>
              );
            })}
          </li>
        ))}
      </ol>

      {commonMistakes.length > 0 && (
        <div className="rounded-xl bg-zinc-50 p-3">
          <h3 className="mb-1 text-sm font-semibold text-zinc-700">טעויות נפוצות בכיתה</h3>
          <ul className="flex flex-col gap-1 text-sm text-zinc-700">
            {commonMistakes.map((c) => (
              <li key={c.title}>
                • <b>{c.title}</b> {c.description && `— ${c.description}`}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
