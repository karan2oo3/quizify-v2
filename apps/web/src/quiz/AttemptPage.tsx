import type { Attempt, AttemptResponse } from '@quizify/shared';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, errorMessage } from '../api';
import { Icon } from '../icons';
import { useAppDispatch } from '../store';
import { Pips } from './Pips';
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

  const total = attempt.questions.length;
  return (
    <>
      <section className="card result" aria-labelledby="result-heading">
        <p className="eyebrow">
          {attempt.categoryName} · {attempt.difficulty ?? 'any difficulty'}
        </p>
        <h1 id="result-heading" className="scoreboard">
          <span aria-hidden="true">
            {attempt.correctCount}
            <span className="out-of">/{total}</span>
          </span>
          <span className="sr-only">
            {attempt.correctCount} of {total} correct
          </span>
        </h1>
        <Pips
          label={`${attempt.correctCount} right, ${total - attempt.correctCount} wrong or skipped`}
          states={attempt.questions.map((q) =>
            q.isCorrect ? 'right' : q.chosenAnswer === null ? 'empty' : 'wrong',
          )}
        />
        <p className="score mono">{attempt.score} points</p>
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
      </section>
    </>
  );
}
