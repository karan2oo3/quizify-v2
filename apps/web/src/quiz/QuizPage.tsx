import type {
  AttemptResponse,
  CategoriesResponse,
  Category,
  Difficulty,
  FinishAttemptRequest,
  InProgressAttempt,
  StartAttemptRequest,
} from '@quizify/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { api, errorMessage } from '../api';
import { useAppDispatch, useAppSelector } from '../store';
import { answered, cleared, moved, started } from './quizSlice';

/** `/quiz`: choose a category and difficulty, or carry on with the quiz in progress. */
export function QuizPage() {
  const attempt = useAppSelector((s) => s.quiz.attempt);
  return attempt ? <QuizPlayer /> : <QuizSetup />;
}

function QuizSetup() {
  const dispatch = useAppDispatch();
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let live = true;
    api<CategoriesResponse>('/api/categories')
      .then((r) => live && setCategories(r.categories))
      .catch((e: unknown) => live && setError(errorMessage(e)));
    return () => {
      live = false;
    };
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const category = form.get('category');
    const difficulty = form.get('difficulty');
    const body: StartAttemptRequest = {
      categoryId: category ? Number(category) : null,
      difficulty: difficulty ? (difficulty as Difficulty) : null,
    };
    setPending(true);
    setError(null);
    try {
      const { attempt } = await api<AttemptResponse>('/api/attempts', body);
      // A newly started attempt is always in progress.
      dispatch(started(attempt as InProgressAttempt));
    } catch (e) {
      setError(errorMessage(e));
      setPending(false);
    }
  }

  return (
    <section className="card" aria-labelledby="setup-heading">
      <h1 id="setup-heading">Start a quiz</h1>
      <p className="hint-top">10 questions. Easy answers score 1 point, medium 2 and hard 3.</p>
      <form onSubmit={(e) => void onSubmit(e)}>
        <label>
          Category
          <select name="category" defaultValue="" disabled={!categories}>
            <option value="">Any category</option>
            {categories?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Difficulty
          <select name="difficulty" defaultValue="">
            <option value="">Any difficulty</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button type="submit" disabled={pending}>
          {pending ? 'Getting questions…' : 'Start quiz'}
        </button>
      </form>
    </section>
  );
}

function QuizPlayer() {
  const { attempt, answers, current } = useAppSelector((s) => s.quiz);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  if (!attempt) return null;

  const question = attempt.questions[current]!;
  const total = attempt.questions.length;
  const isLast = current === total - 1;
  const unanswered = answers.filter((a) => a === null).length;

  async function submit() {
    if (!attempt) return;
    if (unanswered > 0 && !window.confirm(`${unanswered} unanswered. Submit anyway?`)) return;
    setPending(true);
    setError(null);
    try {
      const body: FinishAttemptRequest = { answers };
      await api<AttemptResponse>(`/api/attempts/${attempt.id}/finish`, body);
      dispatch(cleared());
      void navigate(`/attempts/${attempt.id}`);
    } catch (e) {
      setError(errorMessage(e));
      setPending(false);
    }
  }

  return (
    <section className="card" aria-labelledby="question-heading">
      <p className="hint-top">
        {attempt.categoryName} · Question {current + 1} of {total}
      </p>
      <progress value={current + 1} max={total} aria-label="Progress" />
      <fieldset>
        <legend id="question-heading">{question.question}</legend>
        {question.choices.map((choice) => (
          <label key={choice} className="choice">
            <input
              type="radio"
              name={`q${current}`}
              checked={answers[current] === choice}
              onChange={() => dispatch(answered({ index: current, choice }))}
            />
            {choice}
          </label>
        ))}
      </fieldset>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="row">
        <button
          type="button"
          className="secondary"
          onClick={() => dispatch(moved(current - 1))}
          disabled={current === 0}
        >
          Back
        </button>
        {isLast ? (
          <button type="button" onClick={() => void submit()} disabled={pending}>
            {pending ? 'Submitting…' : 'Submit answers'}
          </button>
        ) : (
          <button type="button" onClick={() => dispatch(moved(current + 1))}>
            Next
          </button>
        )}
      </div>
    </section>
  );
}
