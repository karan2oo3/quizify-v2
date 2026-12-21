import type { Attempt, AttemptResponse } from '@quizify/shared';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, errorMessage } from '../api';
import { useAppDispatch } from '../store';
import { started } from './quizSlice';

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
      <section className="card">
        <p role="alert" className="error">
          {error}
        </p>
        <Link to="/history">Back to history</Link>
      </section>
    );
  if (!attempt) return <p>Loading…</p>;

  if (attempt.status === 'in_progress') {
    return (
      <section className="card">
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

  return (
    <>
      <section className="card" aria-labelledby="result-heading">
        <h1 id="result-heading">
          {attempt.correctCount} of {attempt.questions.length} correct
        </h1>
        <p className="score">{attempt.score} points</p>
        <p className="hint-top">
          {attempt.categoryName} · {attempt.difficulty ?? 'any difficulty'}
        </p>
        <div className="row">
          <Link to="/quiz" className="button">
            Play again
          </Link>
          <Link to="/history">History</Link>
        </div>
      </section>
      <section className="card" aria-labelledby="review-heading">
        <h2 id="review-heading">Answers</h2>
        <ol className="review">
          {attempt.questions.map((q) => (
            <li key={q.position} className={q.isCorrect ? 'right' : 'wrong'}>
              <p>{q.question}</p>
              <p>
                {q.isCorrect ? '✓ ' : '✗ '}
                Your answer: {q.chosenAnswer ?? 'skipped'}
                {!q.isCorrect && <> · Correct: {q.correctAnswer}</>}
              </p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
