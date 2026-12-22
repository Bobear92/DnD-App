import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useMediaQuery, SM_UP } from './useMediaQuery';

// A controllable matchMedia: `set(true|false)` flips the answer and fires 'change' like a browser resize.
function fakeMatchMedia(initial) {
  let matches = initial;
  const listeners = new Set();
  const list = {
    get matches() { return matches; },
    addEventListener: (_, fn) => listeners.add(fn),
    removeEventListener: (_, fn) => listeners.delete(fn),
  };
  window.matchMedia = vi.fn(() => list);
  return { set: (v) => { matches = v; listeners.forEach(fn => fn()); }, listeners };
}

describe('useMediaQuery', () => {
  const original = window.matchMedia;
  afterEach(() => { window.matchMedia = original; });

  it('answers the fallback where matchMedia does not exist (jsdom)', () => {
    window.matchMedia = undefined;
    expect(renderHook(() => useMediaQuery(SM_UP)).result.current).toBe(true);
    expect(renderHook(() => useMediaQuery(SM_UP, false)).result.current).toBe(false);
  });

  it('follows the query as the window crosses the breakpoint, and stops listening on unmount', () => {
    const mq = fakeMatchMedia(false);
    const { result, unmount } = renderHook(() => useMediaQuery(SM_UP));
    expect(result.current).toBe(false);
    expect(window.matchMedia).toHaveBeenCalledWith('(min-width: 640px)');
    act(() => mq.set(true));
    expect(result.current).toBe(true);
    unmount();
    expect(mq.listeners.size).toBe(0);
  });
});
