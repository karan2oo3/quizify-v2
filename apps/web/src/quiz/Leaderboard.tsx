import type { LeaderboardResponse } from '@quizify/shared';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, errorMessage } from '../api';
import { onLeaderboardUpdate } from '../live';
import { EASE, reducedMotion, useTween } from '../motion';
import { useAppSelector } from '../store';

/** Top players by total points, refreshed whenever the API pushes a change. */
export function Leaderboard() {
  const userId = useAppSelector((s) => s.auth.user?.id);
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      api<LeaderboardResponse>('/api/leaderboard')
        .then((r) => {
          if (!live) return;
          setData(r);
          setError(null);
        })
        .catch((e: unknown) => live && setError(errorMessage(e)));
    void load();
    // The push carries the new top; refetch so the caller's own rank stays right too.
    const off = onLeaderboardUpdate(() => void load());
    return () => {
      live = false;
      off();
    };
  }, []);

  // FLIP: a row whose rank changed slides from where it was instead of jumping.
  const list = useRef<HTMLOListElement>(null);
  const tops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const next = new Map<string, number>();
    for (const row of list.current?.querySelectorAll<HTMLElement>('li[data-id]') ?? []) {
      const id = row.dataset.id ?? '';
      const before = tops.current.get(id);
      next.set(id, row.offsetTop);
      if (before === undefined || before === row.offsetTop || reducedMotion()) continue;
      row.animate?.(
        { translate: [`0 ${before - row.offsetTop}px`, '0 0'] },
        { duration: 300, easing: EASE },
      );
    }
    tops.current = next;
  }, [data]);

  const me = data?.me;
  const outside = me && data && !data.entries.some((e) => e.userId === userId);

  return (
    <section className="card board" aria-labelledby="board-heading">
      <div className="board-head">
        <h2 id="board-heading">Leaderboard</h2>
        <span className="live-tag">
          <span className="dot" aria-hidden="true" />
          Live
        </span>
      </div>
      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data?.entries.length === 0 && (
        <p className="muted">No scores yet. Finish a quiz to be first on the board.</p>
      )}
      {data && data.entries.length > 0 && (
        <ol className="board-list" ref={list}>
          {data.entries.map((e) => (
            <li
              key={e.userId}
              data-id={e.userId}
              className={e.userId === userId ? 'me' : undefined}
            >
              <span className="rank mono">{e.rank}</span>
              <span className="name">
                {e.displayName}
                {e.userId === userId && <span className="you"> · you</span>}
              </span>
              <Points value={e.points} />
            </li>
          ))}
          {outside && (
            <li className="me" data-id={userId}>
              <span className="rank mono">{me.rank}</span>
              <span className="name">You</span>
              <Points value={me.points} />
            </li>
          )}
        </ol>
      )}
      <p className="board-foot muted">Total points from every finished quiz</p>
    </section>
  );
}

/** Rolls from the old total to the new one when a push changes it. */
function Points({ value }: { value: number }) {
  return <span className="pts mono">{useTween(value, value, 600)}</span>;
}
