import type {
  AttemptResponse,
  CategoriesResponse,
  Category,
  Difficulty,
  FinishAttemptRequest,
  InProgressAttempt,
  QuizQuestion,
  StartAttemptRequest,
} from '@quizify/shared';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { api, errorMessage } from '../api';
import { useAppDispatch, useAppSelector } from '../store';
import { Leaderboard } from './Leaderboard';
import { Pips } from './Pips';
import { answered, cleared, moved, started } from './quizSlice';

const KEYS = ['A', 'B', 'C', 'D'];
export const ANSWER_SECONDS = 30;
export const LOCK_SECONDS = 15;
const POINTS: Record<Difficulty, number> = { easy: 1, medium: 2, hard: 3 };

/** The play page: pick a round next to the leaderboard, or carry on with the quiz in progress. */
export function QuizPage() {
  const attempt = useAppSelector((s) => s.quiz.attempt);
  if (attempt) return <QuizPlayer />;
  return (
    <div className="play-home">
      <QuizSetup />
      <Leaderboard />
    </div>
  );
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
      <div className="setup-intro">
        <h1 id="setup-heading">Pick a round</h1>
        <p className="lede">
          Ten questions, {ANSWER_SECONDS} seconds each. Once you pick an answer it locks in after{' '}
          {LOCK_SECONDS} seconds, so you can still change your mind.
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
  if (!attempt) return null;

  const total = attempt.questions.length;
  const isLast = current === total - 1;
  const answeredCount = answers.filter((a) => a !== null).length;

  async function submit() {
    if (!attempt || pending) return;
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

  // Time ran out, or the player moved on: next question, or submit after the last one.
  function done() {
    if (isLast) void submit();
    else dispatch(moved(current + 1));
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
        label={`Question ${current + 1} of ${total}, ${answeredCount} answered`}
        states={answers.map((a, i) => (i === current ? 'current' : a === null ? 'empty' : 'done'))}
      />
      <QuestionRound
        key={current}
        question={attempt.questions[current]!}
        index={current}
        answer={answers[current] ?? null}
        onAnswer={(choice) => dispatch(answered({ index: current, choice }))}
        onDone={done}
        actionLabel={pending ? 'Submitting…' : isLast ? 'Submit answers' : null}
        busy={pending}
      />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}

interface RoundProps {
  question: QuizQuestion;
  index: number;
  answer: string | null;
  onAnswer: (choice: string) => void;
  onDone: () => void;
  /** Overrides the Next/Skip label, for the last question. */
  actionLabel: string | null;
  busy: boolean;
}

/**
 * One question on its timer. Mounted fresh for every question (keyed by index), so the clock and
 * the entrance animation restart with it. Picking an answer swaps the 30 s clock for a 15 s lock-in.
 */
function QuestionRound({
  question,
  index,
  answer,
  onAnswer,
  onDone,
  actionLabel,
  busy,
}: RoundProps) {
  const [clock, setClock] = useState<{ phase: 'answer' | 'lock'; endsAt: number }>(() => ({
    phase: 'answer',
    endsAt: Date.now() + ANSWER_SECONDS * 1000,
  }));
  const [now, setNow] = useState(() => Date.now());
  const doneRef = useRef(onDone);
  const fired = useRef(false);

  useEffect(() => {
    const tick = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= clock.endsAt && !fired.current) {
        fired.current = true;
        doneRef.current();
      }
    }, 100);
    return () => clearInterval(tick);
  }, [clock.endsAt]);

  function pick(choice: string) {
    onAnswer(choice);
    // Changing your mind does not buy more time: the lock-in clock starts once.
    if (clock.phase === 'answer') {
      setClock({ phase: 'lock', endsAt: Date.now() + LOCK_SECONDS * 1000 });
    }
  }

  function moveOn() {
    if (busy) return;
    fired.current = true;
    onDone();
  }

  // A–D or 1–4 picks a choice, Enter moves on. Typing in a field or pressing a button is left alone.
  const pickRef = useRef(pick);
  const moveOnRef = useRef(moveOn);
  // Timer and key handlers outlive a render, so they call the latest callbacks through refs.
  useEffect(() => {
    doneRef.current = onDone;
    pickRef.current = pick;
    moveOnRef.current = moveOn;
  });
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement;
      if (target.closest('select, textarea, input:not([type=radio])')) return;
      const key = event.key.toUpperCase();
      const i = KEYS.indexOf(key) >= 0 ? KEYS.indexOf(key) : '1234'.indexOf(key);
      if (i >= 0 && i < question.choices.length) {
        event.preventDefault();
        pickRef.current(question.choices[i]!);
      } else if (key === 'ENTER' && !target.closest('button, a')) {
        event.preventDefault();
        moveOnRef.current();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [question]);

  const span = (clock.phase === 'answer' ? ANSWER_SECONDS : LOCK_SECONDS) * 1000;
  const left = Math.max(0, clock.endsAt - now);
  const seconds = Math.ceil(left / 1000);
  const lastKey = KEYS[question.choices.length - 1];

  return (
    <>
      <div className="question-card">
        <div className="round-head">
          <span className="chip">
            {question.difficulty} · {POINTS[question.difficulty]}{' '}
            {POINTS[question.difficulty] === 1 ? 'point' : 'points'}
          </span>
          <div
            className={`timer ${clock.phase}${seconds <= 5 ? ' low' : ''}`}
            role="timer"
            aria-label={clock.phase === 'answer' ? 'Time to answer' : 'Locking in'}
          >
            <span className="timer-track" aria-hidden="true">
              <span className="timer-fill" style={{ transform: `scaleX(${left / span})` }} />
            </span>
            <span className="mono timer-secs">{seconds}s</span>
          </div>
        </div>
        <fieldset>
          <legend id="question-heading">{question.question}</legend>
          <div className="choices">
            {question.choices.map((choice, i) => (
              <label
                key={choice}
                className="choice"
                data-key={KEYS[i]}
                style={{ '--i': i } as CSSProperties}
              >
                <input
                  type="radio"
                  name={`q${index}`}
                  checked={answer === choice}
                  onChange={() => pick(choice)}
                />
                {choice}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="lock-note" aria-live="polite">
          {clock.phase === 'lock'
            ? `Locking in your answer in ${seconds}s. You can still change it.`
            : ' '}
        </p>
      </div>
      <div className="play-actions">
        <p className="keys-hint" aria-hidden="true">
          <kbd>A</kbd>–<kbd>{lastKey}</kbd> to answer, <kbd>Enter</kbd> to move on
        </p>
        <button
          type="button"
          className={answer === null && !actionLabel ? 'secondary' : undefined}
          onClick={moveOn}
          disabled={busy}
        >
          {actionLabel ?? (answer === null ? 'Skip' : 'Next')}
        </button>
      </div>
    </>
  );
}
