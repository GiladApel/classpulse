import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { rememberMyPost, useMyPosts } from './myPosts';

beforeEach(() => localStorage.clear());

describe('myPosts', () => {
  it('remembers the questions this device sent and updates a page that is already open', () => {
    const { result } = renderHook(() => useMyPosts());
    expect(result.current.size).toBe(0);
    act(() => rememberMyPost('p1'));
    act(() => rememberMyPost('p2'));
    act(() => rememberMyPost('p1'));
    expect([...result.current].sort()).toEqual(['p1', 'p2']);
  });

  it('survives a broken stored value', () => {
    localStorage.setItem('classpulse.myPosts', '{not json');
    const { result } = renderHook(() => useMyPosts());
    expect(result.current.size).toBe(0);
    act(() => rememberMyPost('p3'));
    expect(result.current.has('p3')).toBe(true);
  });
});
