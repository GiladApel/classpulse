import { act, renderHook } from '@testing-library/react';
import { ClientResponseError } from 'pocketbase';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './api';
import { errorMessage, useAction } from './useAction';

describe('errorMessage', () => {
  it('shows the API message for a rule the server enforced', () => {
    expect(errorMessage(new ApiError(409, 'POLL_OPEN', 'כבר יש סקר פתוח'))).toBe('כבר יש סקר פתוח');
  });

  it('hides server internals behind a generic message', () => {
    expect(errorMessage(new ApiError(500, 'INTERNAL', 'stack trace'))).toBe('תקלה בשרת. נסו שוב בעוד רגע.');
  });

  it('says the network is down when nothing reached the server', () => {
    expect(errorMessage(new TypeError('Failed to fetch'))).toMatch('אין חיבור');
    expect(errorMessage(new ClientResponseError({ status: 0 }))).toMatch('אין חיבור');
  });
});

describe('useAction', () => {
  it('is busy while the action runs and returns its result', async () => {
    const { result } = renderHook(() => useAction());
    let finish!: (v: number) => void;
    let out: Promise<number | undefined>;
    act(() => {
      out = result.current.run(() => new Promise<number>((r) => (finish = r)));
    });
    expect(result.current.busy).toBe(true);
    await act(async () => finish(7));
    expect(await out!).toBe(7);
    expect(result.current.busy).toBe(false);
    expect(result.current.error).toBe('');
  });

  it('keeps the failure as a message instead of throwing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { result } = renderHook(() => useAction());
    let out: unknown;
    await act(async () => {
      out = await result.current.run(() => Promise.reject(new ApiError(400, 'BAD', 'השדה חסר')));
    });
    expect(out).toBeUndefined();
    expect(result.current.error).toBe('השדה חסר');
  });

  it('clears the previous error when the next action starts', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { result } = renderHook(() => useAction());
    await act(async () => void (await result.current.run(() => Promise.reject(new Error('x')))));
    expect(result.current.error).not.toBe('');
    await act(async () => void (await result.current.run(async () => 1)));
    expect(result.current.error).toBe('');
  });
});
