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
import { Pips } from './Pips';
import { answered, cleared, moved, started } from './quizSlice';

const KEYS = ['A', 'B', 'C', 'D'];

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
    <section className="card setup" aria-labelledby="setup-heading">
      <div>
        <h1 id="setup-heading">Pick a round</h1>
        <p className="lede">
          Ten questions from Open Trivia DB. Leave either choice open for a mix.
        </p>
        <dl className="points-key">
          <dt>Easy</dt>
          <dd>1 point</dd>
          <dt>Medium</dt>
          <dd>2 points</dd>
          <dt>Hard</dt>
          <dd>3 points</dd>
        </dl>
      </div>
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
  const choices = attempt?.questions[current]?.choices;
  const isLast = attempt ? current === attempt.questions.length - 1 : false;

  // A–D or 1–4 picks a choice, Enter moves on. Typing in a field or pressing a button is left alone.
  useEffect(() => {
    if (!choices) return;
    const options = choices;
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement;
      if (target.closest('select, textarea, input:not([type=radio])')) return;
      const key = event.key.toUpperCase();
      const index = KEYS.indexOf(key) >= 0 ? KEYS.indexOf(key) : '1234'.indexOf(key);
      if (index >= 0 && index < options.length) {
        event.preventDefault();
        dispatch(answered({ index: current, choice: options[index]! }));
      } else if (key === 'ENTER' && !isLast && !target.closest('button, a')) {
        event.preventDefault();
        dispatch(moved(current + 1));
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [choices, current, isLast, dispatch]);

  if (!attempt) return null;

  const question = attempt.questions[current]!;
  const total = attempt.questions.length;
  const unanswered = answers.filter((a) => a === null).length;
  const lastKey = KEYS[question.choices.length - 1];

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
    <section className="play" aria-labelledby="question-heading">
      <div className="play-meta">
        <span>{attempt.categoryName}</span>
        <span className="mono">
          {String(current + 1).padStart(2, '0')} / {total}
        </span>
      </div>
      <Pips
        label={`Question ${current + 1} of ${total}, ${total - unanswered} answered`}
        states={answers.map((a, i) => (i === current ? 'current' : a === null ? 'empty' : 'done'))}
      />
      <div className="question-card" key={current}>
        <fieldset>
          <legend id="question-heading">{question.question}</legend>
          <div className="choices">
            {question.choices.map((choice, i) => (
              <label key={choice} className="choice" data-key={KEYS[i]}>
                <input
                  type="radio"
                  name={`q${current}`}
                  checked={answers[current] === choice}
                  onChange={() => dispatch(answered({ index: current, choice }))}
                />
                {choice}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="play-actions">
        <button
          type="button"
          className="secondary"
          onClick={() => dispatch(moved(current - 1))}
          disabled={current === 0}
        >
          Back
        </button>
        <p className="keys-hint" aria-hidden="true">
          <kbd>A</kbd>–<kbd>{lastKey}</kbd> to answer
          {!isLast && (
            <>
              , <kbd>Enter</kbd> for next
            </>
          )}
        </p>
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
