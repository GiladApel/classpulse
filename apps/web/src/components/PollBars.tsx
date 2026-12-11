import { CircleCheck } from '../lib/icons';
import { Bidi } from './ui/Bidi';

/**
 * Horizontal result bars in answer order (they never jump while votes arrive), with the count and percentage at the
 * end of each row. Marks the correct option once it is revealed (correctIndex ≥ 0) with an icon and green, never green alone.
 */
export default function PollBars({
  options,
  counts,
  correctIndex = -1,
  mine = -1,
  size = 'md',
}: {
  options: string[];
  counts: number[];
  correctIndex?: number;
  mine?: number;
  size?: 'md' | 'xl';
}) {
  const total = counts.reduce((a, b) => a + b, 0);
  const big = size === 'xl';
  return (
    <ul className={`flex flex-col ${big ? 'gap-4' : 'gap-2'}`}>
      {options.map((o, i) => {
        const pct = total ? Math.round((counts[i] / total) * 100) : 0;
        const correct = i === correctIndex;
        const revealed = correctIndex >= 0;
        const fill = correct ? 'bg-green-200' : revealed ? 'bg-zinc-200' : 'bg-zinc-300';
        return (
          <li key={i} className={`relative overflow-hidden rounded-xl bg-zinc-100 ${big ? 'px-6 py-4 text-4xl' : 'px-3 py-2.5 text-sm'} ${correct ? 'ring-2 ring-ok' : ''}`}>
            <div className={`absolute inset-y-0 start-0 transition-all duration-500 ${fill}`} style={{ width: `${pct}%` }} />
            <div className="relative flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 font-medium">
                {correct && <CircleCheck aria-label="התשובה הנכונה" className="size-[1.1em] shrink-0 text-ok" />}
                <Bidi>{o}</Bidi>
                {i === mine && <span className={`${big ? 'text-xl' : 'text-xs'} font-normal text-zinc-600`}>(בחרת)</span>}
              </span>
              <span className="shrink-0 tabular-nums">
                {counts[i]} · {pct}%
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
