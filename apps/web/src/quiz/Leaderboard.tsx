import type { LeaderboardResponse } from '@quizify/shared';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '../api';
import { onLeaderboardUpdate } from '../live';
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
        <ol className="board-list">
          {data.entries.map((e) => (
            <li key={e.userId} className={e.userId === userId ? 'me' : undefined}>
              <span className="rank mono">{e.rank}</span>
              <span className="name">
                {e.displayName}
                {e.userId === userId && <span className="you"> · you</span>}
              </span>
              <span className="pts mono">{e.points}</span>
            </li>
          ))}
          {outside && (
            <li className="me">
              <span className="rank mono">{me.rank}</span>
              <span className="name">You</span>
              <span className="pts mono">{me.points}</span>
            </li>
          )}
        </ol>
      )}
      <p className="board-foot muted">Total points from every finished quiz</p>
    </section>
  );
}
