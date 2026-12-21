import type { AttemptPage } from '@quizify/shared';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api, errorMessage } from '../api';
import { Pips } from './Pips';

/** `/history?page=N`: the player's quizzes, newest first. */
export function HistoryPage() {
  const [params] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [data, setData] = useState<AttemptPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api<AttemptPage>(`/api/me/attempts?page=${page}`)
      .then((r) => live && setData(r))
      .catch((e: unknown) => live && setError(errorMessage(e)));
    return () => {
      live = false;
    };
  }, [page]);

  return (
    <section className="card" aria-labelledby="history-heading">
      <h1 id="history-heading">History</h1>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!data && !error && <p>Loading…</p>}
      {data?.attempts.length === 0 && (
        <p>
          No quizzes yet. <Link to="/quiz">Start one</Link>.
        </p>
      )}
      {data && data.attempts.length > 0 && (
        <>
          <ul className="history">
            {data.attempts.map((a) => (
              <li key={a.id}>
                <Link to={`/attempts/${a.id}`}>{a.categoryName}</Link>
                <span className="diff">{a.difficulty ?? 'any'}</span>
                {a.status === 'finished' ? (
                  <Pips
                    label={`${a.correctCount} of ${a.questionCount} correct`}
                    states={Array.from({ length: a.questionCount }, (_, i) =>
                      i < a.correctCount ? 'done' : 'empty',
                    )}
                  />
                ) : (
                  <span className="diff">Not finished</span>
                )}
                <span className="mono tally">
                  {a.status === 'finished'
                    ? `${a.correctCount}/${a.questionCount} · ${a.score} pts`
                    : '—'}
                </span>
                <time className="mono" dateTime={a.startedAt}>
                  {new Date(a.startedAt).toLocaleDateString(undefined, {
                    day: 'numeric',
                    month: 'short',
                  })}
                </time>
              </li>
            ))}
          </ul>
          {data.totalPages > 1 && (
            <nav className="row" aria-label="Pages">
              {page > 1 && <Link to={`/history?page=${page - 1}`}>Newer</Link>}
              <span className="mono muted">
                Page {data.page} of {data.totalPages}
              </span>
              {page < data.totalPages && <Link to={`/history?page=${page + 1}`}>Older</Link>}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
