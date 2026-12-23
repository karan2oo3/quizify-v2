import type { LeaderboardResponse } from '@quizify/shared';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTween } from './motion';
import { Leaderboard } from './quiz/Leaderboard';
import { makeStore } from './store';
import { mockApi } from './test/render';
import { ThemePicker } from './ThemePicker';

let push: () => void = () => {};
vi.mock('./live', () => ({
  onLeaderboardUpdate: (cb: () => void) => {
    push = cb;
    return () => {};
  },
}));

function motion(reduce: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query.includes('reduced-motion') ? reduce : false,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

describe('useTween', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('rolls from the shown value to the new one', () => {
    motion(false);
    const { result, rerender } = renderHook(({ to }) => useTween(to, to, 600), {
      initialProps: { to: 3 },
    });
    expect(result.current).toBe(3);

    rerender({ to: 17 });
    const frames: number[] = [];
    for (let t = 0; t < 700; t += 16) {
      act(() => void vi.advanceTimersByTime(16));
      frames.push(result.current);
    }
    // Climbs from 3, never restarting from 0, and lands on 17.
    expect(frames.some((v) => v > 3 && v < 17)).toBe(true);
    expect(frames.every((v, i) => v >= 3 && v >= (frames[i - 1] ?? 3))).toBe(true);
    expect(frames.at(-1)).toBe(17);
  });

  it('jumps straight to the value when the user prefers less motion', () => {
    motion(true);
    const { result, rerender } = renderHook(({ to }) => useTween(to, 0), {
      initialProps: { to: 10 },
    });
    expect(result.current).toBe(10);
    rerender({ to: 25 });
    expect(result.current).toBe(25);
  });
});

describe('leaderboard reorder', () => {
  const row = (userId: string, rank: number, points: number) => ({
    userId,
    rank,
    points,
    displayName: userId,
  });
  let board: LeaderboardResponse;
  let animate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // jsdom has no layout: place each row 40px below the one before it.
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return [...(this.parentElement?.children ?? [])].indexOf(this) * 40;
    });
    animate = vi.fn();
    Element.prototype.animate = animate as unknown as Element['animate'];
    board = { entries: [row('a', 1, 10), row('b', 2, 3)], me: null };
    mockApi({ 'GET /api/leaderboard': () => [200, board] });
  });

  async function swap() {
    render(
      <Provider store={makeStore()}>
        <Leaderboard />
      </Provider>,
    );
    await screen.findByText('a');
    board = { entries: [row('b', 1, 17), row('a', 2, 10)], me: null };
    act(() => push());
    await screen.findByText('17');
  }

  it('slides rows that changed rank from where they were', async () => {
    motion(false);
    await swap();
    const moves = animate.mock.contexts.map((el, i) => [
      (el as HTMLElement).dataset.id,
      (animate.mock.calls[i]?.[0] as { translate: string[] }).translate[0],
    ]);
    expect(moves).toEqual([
      ['b', '0 40px'],
      ['a', '0 -40px'],
    ]);
  });

  it('does not slide when the user prefers less motion', async () => {
    motion(true);
    await swap();
    expect(animate).not.toHaveBeenCalled();
  });
});

describe('theme wipe', () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    // @ts-expect-error jsdom has no view transitions; remove the stub.
    delete document.startViewTransition;
  });

  it('switches the theme inside a view transition and clips the new snapshot', async () => {
    motion(false);
    let change: () => void = () => {};
    const ready = Promise.resolve();
    document.startViewTransition = vi.fn((cb: () => void) => {
      change = cb;
      return { ready };
    }) as unknown as Document['startViewTransition'];
    const animate = vi.fn();
    document.documentElement.animate = animate;
    render(<ThemePicker />);

    fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'midnight' } });
    // The old screen must be captured before the theme changes.
    expect(document.documentElement.dataset.theme).toBe('dark');

    act(() => change());
    await act(() => ready);
    expect(document.documentElement.dataset.theme).toBe('midnight');
    expect(screen.getByLabelText('Theme')).toHaveValue('midnight');
    const [frames, options] = animate.mock.calls[0] as [
      { clipPath: string[] },
      KeyframeAnimationOptions,
    ];
    expect(frames.clipPath[0]).toMatch(/^circle\(0 at /);
    expect(options.pseudoElement).toBe('::view-transition-new(root)');
  });

  it('switches instantly without view transition support', () => {
    motion(false);
    render(<ThemePicker />);
    fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'contrast' } });
    expect(document.documentElement.dataset.theme).toBe('contrast');
  });
});
