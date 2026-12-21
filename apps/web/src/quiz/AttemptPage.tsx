import type {
  Attempt,
  AttemptResponse,
  Difficulty,
  FinishedAttempt,
  LeaderboardResponse,
} from '@quizify/shared';
import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, errorMessage } from '../api';
import { Icon } from '../icons';
import { useAppDispatch } from '../store';
import { started } from './quizSlice';

const POINTS: Record<Difficulty, number> = { easy: 1, medium: 2, hard: 3 };
const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];

/** `/attempts/:id`: the result and answer review, or a way back into an unfinished quiz. */
export function AttemptPage() {
  const { id } = useParams();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api<AttemptResponse>(`/api/attempts/${id}`)
      .then((r) => live && setAttempt(r.attempt))
      .catch((e: unknown) => live && setError(errorMessage(e)));
    return () => {
      live = false;
    };
  }, [id]);

  if (error)
    return (
      <section className="card narrow">
        <p role="alert" className="error">
          {error}
        </p>
        <Link to="/history">Back to history</Link>
      </section>
    );
  if (!attempt) return <p>Loading…</p>;

  if (attempt.status === 'in_progress') {
    return (
      <section className="card narrow">
        <h1>Quiz not finished</h1>
        <p>
          {attempt.categoryName} · {attempt.questions.length} questions
        </p>
        <button
          type="button"
          onClick={() => {
            dispatch(started(attempt));
            void navigate('/quiz');
          }}
        >
          Resume quiz
        </button>
      </section>
    );
  }

  return <Result attempt={attempt} />;
}

/** Counts from 0 up to `to` once, unless the visitor prefers less motion. */
function useCountUp(to: number, ms = 900): number {
  const still =
    typeof window.matchMedia !== 'function' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [value, setValue] = useState(still ? to : 0);
  useEffect(() => {
    if (still) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function step() {
      // Not the rAF timestamp: it can predate `start` and runs on another clock in some engines.
      const p = Math.min(1, (performance.now() - start) / ms);
      setValue(Math.round(to * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [to, ms, still]);
  return value;
}

function Result({ attempt }: { attempt: FinishedAttempt }) {
  const total = attempt.questions.length;
  const possible = attempt.questions.reduce((sum, q) => sum + POINTS[q.difficulty], 0);
  const accuracy = total ? Math.round((attempt.correctCount / total) * 100) : 0;
  let streak = 0;
  let run = 0;
  for (const q of attempt.questions) {
    run = q.isCorrect ? run + 1 : 0;
    streak = Math.max(streak, run);
  }
  const byDifficulty = DIFFICULTIES.map((d) => {
    const qs = attempt.questions.filter((q) => q.difficulty === d);
    return { d, total: qs.length, right: qs.filter((q) => q.isCorrect).length };
  }).filter((row) => row.total > 0);

  const correct = useCountUp(attempt.correctCount);
  const points = useCountUp(attempt.score);
  const [rank, setRank] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    api<LeaderboardResponse>('/api/leaderboard')
      .then((r) => live && setRank(r.me?.rank ?? null))
      .catch(() => live && setRank(null));
    return () => {
      live = false;
    };
  }, []);

  // The ring draws from empty to the accuracy on mount.
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const circumference = 2 * Math.PI * 52;

  return (
    <>
      <section className="card result" aria-labelledby="result-heading">
        <div className="result-main">
          <p className="eyebrow">
            {attempt.categoryName} · {attempt.difficulty ?? 'any difficulty'}
          </p>
          <h1 id="result-heading" className="scoreboard">
            <span aria-hidden="true">
              {correct}
              <span className="out-of">/{total}</span>
            </span>
            <span className="sr-only">
              {attempt.correctCount} of {total} correct
            </span>
          </h1>
          <ol className="answer-strip" aria-label="Right and wrong answers">
            {attempt.questions.map((q, i) => {
              const state = q.isCorrect ? 'right' : q.chosenAnswer === null ? 'skipped' : 'wrong';
              return (
                <li
                  key={q.position}
                  className={state}
                  style={{ '--i': i } as CSSProperties}
                  aria-label={`Question ${i + 1}: ${state}`}
                >
                  <span className="mono">{i + 1}</span>
                  <Icon name={q.isCorrect ? 'check' : q.chosenAnswer === null ? 'minus' : 'x'} />
                </li>
              );
            })}
          </ol>
          <div className="row">
            <Link to="/" className="button">
              Play again
            </Link>
            <Link to="/history">History</Link>
          </div>
        </div>
        <svg className="ring" viewBox="0 0 120 120" role="img" aria-label={`${accuracy}% accuracy`}>
          <circle className="ring-track" cx="60" cy="60" r="52" />
          <circle
            className="ring-fill"
            cx="60"
            cy="60"
            r="52"
            strokeDasharray={circumference}
            strokeDashoffset={drawn ? circumference * (1 - accuracy / 100) : circumference}
          />
          <text x="60" y="58" className="ring-value">
            {accuracy}%
          </text>
          <text x="60" y="78" className="ring-label">
            accuracy
          </text>
        </svg>
      </section>

      <section className="stats" aria-label="Round stats">
        <div className="card stat" role="group" aria-label="Points">
          <p className="stat-label">Points</p>
          <p className="stat-value mono">{points}</p>
          <p className="stat-note">of {possible} possible</p>
        </div>
        <div className="card stat" role="group" aria-label="Leaderboard rank">
          <p className="stat-label">Leaderboard</p>
          <p className="stat-value mono">{rank ? `#${rank}` : '—'}</p>
          <p className="stat-note">{rank ? 'by total points' : 'rank unavailable'}</p>
        </div>
        <div className="card stat" role="group" aria-label="Best streak">
          <p className="stat-label">Best streak</p>
          <p className="stat-value mono">{streak}</p>
          <p className="stat-note">right in a row</p>
        </div>
        <div className="card stat breakdown" role="group" aria-label="By difficulty">
          <p className="stat-label">By difficulty</p>
          {byDifficulty.map((row) => (
            <div key={row.d} className="bar-row">
              <span>{row.d}</span>
              <span className="bar" aria-hidden="true">
                <span style={{ transform: `scaleX(${row.right / row.total})` }} />
              </span>
              <span className="mono">
                {row.right}/{row.total}
              </span>
            </div>
          ))}
        </div>
      </section>

      <details className="card check">
        <summary>
          <span>Check your answers</span>
          <span className="muted">
            {attempt.correctCount} right · {total - attempt.correctCount} missed
          </span>
        </summary>
        <ol className="review">
          {attempt.questions.map((q, i) => (
            <li
              key={q.position}
              className={q.isCorrect ? 'right' : q.chosenAnswer === null ? 'skipped' : 'wrong'}
            >
              <span className="num mono" aria-hidden="true">
                {String(i + 1).padStart(2, '0')}
              </span>
              <div>
                <p>{q.question}</p>
                <p className="verdict">
                  <Icon name={q.isCorrect ? 'check' : q.chosenAnswer === null ? 'minus' : 'x'} />
                  <span>
                    Your answer: {q.chosenAnswer ?? 'skipped'}
                    {!q.isCorrect && <> · Correct: {q.correctAnswer}</>}
                  </span>
                </p>
              </div>
            </li>
          ))}
        </ol>
      </details>
    </>
  );
}
