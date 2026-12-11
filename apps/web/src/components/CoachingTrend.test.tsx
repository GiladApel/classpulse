import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../lib/api', () => ({ api: { get: state.get } }));

const { default: CoachingTrend, spreadLabels } = await import('./CoachingTrend');

const point = (sessionId: string, startedAt: string, clarity: number, pace: number, engagement: number) => ({
  sessionId,
  title: `שיעור ${sessionId}`,
  startedAt,
  scores: { clarity, pace, engagement },
});

const show = () =>
  render(
    <MemoryRouter>
      <CoachingTrend courseId="c1" />
    </MemoryRouter>,
  );

describe('CoachingTrend', () => {
  it('keeps equal scores from printing their labels on top of each other', () => {
    expect(spreadLabels([50, 50, 80], 14)).toEqual([50, 64, 80]);
    expect(spreadLabels([60, 50, 55], 14)).toEqual([78, 50, 64]);
    expect(spreadLabels([10, 40, 90], 14)).toEqual([10, 40, 90]);
  });

  it('shows one lesson as three scores with a link to its report, not as a chart', async () => {
    state.get.mockResolvedValueOnce([point('s1', '2026-12-10 10:00:00.000Z', 4, 4, 3)]);
    show();
    expect(await screen.findByText('ציוני השיעורים לאורך הקורס')).toBeTruthy();
    expect(screen.getAllByText('4/5')).toHaveLength(2);
    expect(screen.getByText('3/5')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'לדוח השיעור' }).getAttribute('href')).toBe('/lesson/s1?tab=materials');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('draws the chart from two lessons on', async () => {
    state.get.mockResolvedValueOnce([point('s1', '2026-12-03 10:00:00.000Z', 3, 2, 3), point('s2', '2026-12-10 10:00:00.000Z', 4, 4, 3)]);
    show();
    expect(await screen.findByRole('img', { name: 'ציוני בהירות, קצב ומעורבות לפי שיעור' })).toBeTruthy();
  });
});
