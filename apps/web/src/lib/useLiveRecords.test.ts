import { act, renderHook, waitFor } from '@testing-library/react';
import { ClientResponseError, type RecordModel } from 'pocketbase';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (e: { action: string; record: RecordModel }) => void;
const state = vi.hoisted(() => ({ handler: null as Handler | null, list: vi.fn(), unsubscribe: vi.fn() }));

vi.mock('./pb', () => ({
  pb: {
    collection: () => ({
      subscribe: (_topic: string, h: Handler) => {
        state.handler = h;
        return Promise.resolve(state.unsubscribe);
      },
      getFullList: state.list,
    }),
  },
}));

const { useLiveList } = await import('./useLiveRecords');
const rec = (id: string, text = id) => ({ id, text }) as unknown as RecordModel;

beforeEach(() => {
  state.list.mockReset();
  state.unsubscribe.mockReset();
});

describe('useLiveList', () => {
  it('is loading until the first list arrives, so the screen never shows a false "empty"', async () => {
    let resolve!: (v: RecordModel[]) => void;
    state.list.mockReturnValue(new Promise((r) => (resolve = r)));
    const { result } = renderHook(() => useLiveList('posts', ''));
    expect(result.current.loading).toBe(true);
    expect(result.current.items).toEqual([]);
    await act(async () => resolve([rec('a')]));
    expect(result.current.loading).toBe(false);
    expect(result.current.items.map((r) => r.id)).toEqual(['a']);
  });

  it('keeps a live event that arrived while the list was loading', async () => {
    let resolve!: (v: RecordModel[]) => void;
    state.list.mockReturnValue(new Promise((r) => (resolve = r)));
    const { result } = renderHook(() => useLiveList('posts', ''));
    act(() => state.handler!({ action: 'create', record: rec('b') }));
    await act(async () => resolve([rec('a'), rec('b', 'old copy')]));
    expect(result.current.items.map((r) => r.id).sort()).toEqual(['a', 'b']);
    expect(result.current.items.find((r) => r.id === 'b')).toMatchObject({ text: 'b' });
  });

  it('applies updates and deletes from realtime', async () => {
    state.list.mockResolvedValue([rec('a'), rec('b')]);
    const { result } = renderHook(() => useLiveList('posts', ''));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => state.handler!({ action: 'update', record: rec('a', 'edited') }));
    act(() => state.handler!({ action: 'delete', record: rec('b') }));
    expect(result.current.items).toEqual([rec('a', 'edited')]);
  });

  it('reports a failed load and loads again on retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    state.list.mockRejectedValueOnce(new ClientResponseError({ status: 0 })).mockResolvedValueOnce([rec('a')]);
    const { result } = renderHook(() => useLiveList('posts', ''));
    await waitFor(() => expect(result.current.error).toMatch('אין חיבור'));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.error).toBe('');
  });

  it('does not treat a request cancelled by a newer one as an error', async () => {
    state.list.mockRejectedValue(new ClientResponseError({ isAbort: true }));
    const { result } = renderHook(() => useLiveList('posts', ''));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('');
  });

  it('loads nothing while disabled and unsubscribes on unmount', async () => {
    state.list.mockResolvedValue([]);
    const off = renderHook(() => useLiveList('posts', '', '', false));
    expect(off.result.current.loading).toBe(false);
    expect(state.list).not.toHaveBeenCalled();
    const on = renderHook(() => useLiveList('posts', ''));
    await waitFor(() => expect(on.result.current.loading).toBe(false));
    on.unmount();
    await waitFor(() => expect(state.unsubscribe).toHaveBeenCalled());
  });
});
