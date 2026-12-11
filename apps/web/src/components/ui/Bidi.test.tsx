import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Bidi, ltrRuns } from './Bidi';

const runs = (t: string) => ltrRuns(t).map(([s, e]) => t.slice(s, e));

describe('Bidi', () => {
  it('finds the formulas and code in a Hebrew sentence, without its punctuation', () => {
    expect(runs('למה O(n^2)?')).toEqual(['O(n^2)']);
    expect(runs('לפי T(n) = 2T(n/2) + n, איזה מקרה?')).toEqual(['T(n) = 2T(n/2) + n']);
    expect(runs('ההבדל בין Strategy ל-State.')).toEqual(['Strategy', 'State']);
    expect(runs('סיבוכיות (n log n) במקרה הממוצע')).toEqual(['(n log n)']);
    expect(runs('Θ(n²) או Θ(n)?')).toEqual(['Θ(n²) או Θ(n)'.split(' או ')[0], 'Θ(n)']);
  });

  it('isolates each run so the page direction does not flip its brackets', () => {
    const { container } = render(<p>{<Bidi>{'למה O(n^2)?'}</Bidi>}</p>);
    expect(container.querySelector('bdi[dir="ltr"]')?.textContent).toBe('O(n^2)');
    expect(container.textContent).toBe('למה O(n^2)?');
  });

  it('leaves text with no Hebrew, or no runs, as it is', () => {
    expect(render(<p>{<Bidi>{'plain English (fine)'}</Bidi>}</p>).container.querySelector('bdi')).toBeNull();
    expect(render(<p>{<Bidi>{'רק עברית'}</Bidi>}</p>).container.textContent).toBe('רק עברית');
  });
});
