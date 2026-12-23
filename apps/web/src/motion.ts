import { useEffect, useRef, useState } from 'react';

// Same curve as --ease in index.css.
export const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

/** True when the user asked for less motion, or the environment can't tell (tests). */
export function reducedMotion(): boolean {
  return (
    typeof window.matchMedia !== 'function' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Rolls a number towards `to`, starting at `start` on mount and from the shown value after. */
export function useTween(to: number, start = to, ms = 900): number {
  const still = reducedMotion();
  const [value, setValue] = useState(start);
  const shown = useRef(start);
  useEffect(() => {
    if (still) return;
    const from = shown.current;
    if (from === to) return;
    const begin = performance.now();
    let frame = requestAnimationFrame(function step() {
      // Not the rAF timestamp: it can predate `begin` and runs on another clock in some engines.
      const p = Math.min(1, (performance.now() - begin) / ms);
      shown.current = Math.round(from + (to - from) * (1 - (1 - p) ** 3));
      setValue(shown.current);
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [to, ms, still]);
  return still ? to : value;
}
