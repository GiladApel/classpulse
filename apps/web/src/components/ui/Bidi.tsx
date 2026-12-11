import { Fragment, type ReactNode } from 'react';

const HEBREW = /[\u0590-\u05FF\n]/;
/** Where a left-to-right run starts: a Latin or Greek letter, a digit or a math sign, with an opening bracket before it. */
const RUN_START = /\(?[A-Za-z0-9\u0370-\u03FF√∑∞]/g;
/** A run ends on one of these, so the Hebrew sentence's own punctuation ("?", ",", ".") stays outside it. */
const RUN_END = /[A-Za-z0-9\u0370-\u03FF)\]}²³∞'√]/;

/** The runs of `text` that must be shown left to right, as [start, end) offsets: each non-Hebrew stretch, trimmed. */
export function ltrRuns(text: string): [number, number][] {
  const runs: [number, number][] = [];
  for (const m of text.matchAll(RUN_START)) {
    if (runs.length && m.index < runs[runs.length - 1][1]) continue;
    let end = m.index;
    while (end < text.length && !HEBREW.test(text[end])) end++;
    while (end > m.index && !RUN_END.test(text[end - 1])) end--;
    if (end > m.index) runs.push([m.index, end]);
  }
  return runs;
}

/**
 * Text that may mix Hebrew with formulas or code ("למה O(n^2)?"): each left-to-right run is isolated, so the browser's
 * right-to-left layout does not flip its brackets ("(2^n)O?").
 */
export function Bidi({ children }: { children: string | null | undefined }): ReactNode {
  const text = children ?? '';
  const runs = ltrRuns(text);
  if (runs.length === 0 || !/[֐-׿]/.test(text)) return text;
  const parts: ReactNode[] = [];
  let at = 0;
  runs.forEach(([s, e], i) => {
    if (s > at) parts.push(text.slice(at, s));
    parts.push(
      <bdi key={i} dir="ltr">
        {text.slice(s, e)}
      </bdi>,
    );
    at = e;
  });
  if (at < text.length) parts.push(text.slice(at));
  return <Fragment>{parts}</Fragment>;
}
