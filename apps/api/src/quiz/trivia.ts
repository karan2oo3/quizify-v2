import type { Category, Difficulty } from '@quizify/shared';

export interface TriviaQuestion {
  question: string;
  correctAnswer: string;
  incorrectAnswers: string[];
  difficulty: Difficulty;
}

/** Where questions come from. The app gets the Open Trivia DB one; tests pass a fake. */
export interface QuestionBank {
  categories(): Promise<Category[]>;
  /** `count` random questions, or throws TriviaError. */
  questions(
    categoryId: number | null,
    difficulty: Difficulty | null,
    count: number,
  ): Promise<TriviaQuestion[]>;
}

export class TriviaError extends Error {
  constructor(readonly reason: 'not-enough' | 'busy' | 'unavailable') {
    super(`Open Trivia DB: ${reason}`);
  }
}

const BASE = 'https://opentdb.com';
const POOL_SIZE = 50; // the most Open Trivia DB returns in one request
const DAY_MS = 24 * 60 * 60 * 1000;

type Fetch = typeof fetch;

interface RawQuestion {
  difficulty: string;
  question: string;
  correct_answer: string;
  incorrect_answers: string[];
}

/**
 * Open Trivia DB allows one request every 5 seconds per IP, so each category and difficulty is
 * fetched once as a pool of up to 50 questions and every quiz draws from that pool.
 */
// shortcut: the pools live in this process's memory, so each API instance fetches its own; move to Redis when running more than one.
export function openTriviaBank(fetchFn: Fetch = fetch, ttlMs = DAY_MS): QuestionBank {
  const cache = new Map<string, { expires: number; value: Promise<unknown> }>();

  function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.value as Promise<T>;
    const value = load();
    cache.set(key, { expires: Date.now() + ttlMs, value });
    // A failed load is not cached, so the next request tries again.
    value.catch(() => cache.delete(key));
    return value;
  }

  async function getJson(path: string): Promise<Record<string, unknown>> {
    let res: Response;
    try {
      res = await fetchFn(`${BASE}${path}`, { signal: AbortSignal.timeout(5000) });
    } catch {
      throw new TriviaError('unavailable');
    }
    if (res.status === 429) throw new TriviaError('busy');
    if (!res.ok) throw new TriviaError('unavailable');
    return (await res.json()) as Record<string, unknown>;
  }

  /** How many questions exist for a category and difficulty (both question types). */
  async function available(categoryId: number, difficulty: Difficulty | null): Promise<number> {
    const body = await getJson(`/api_count.php?category=${categoryId}`);
    const counts = body.category_question_count as Record<string, number> | undefined;
    const key = difficulty ? `total_${difficulty}_question_count` : 'total_question_count';
    return counts?.[key] ?? 0;
  }

  async function loadPool(categoryId: number | null, difficulty: Difficulty | null) {
    const amount =
      categoryId === null
        ? POOL_SIZE
        : Math.min(POOL_SIZE, await available(categoryId, difficulty));
    if (amount === 0) return [];
    const params = new URLSearchParams({ amount: String(amount), encode: 'url3986' });
    if (categoryId !== null) params.set('category', String(categoryId));
    if (difficulty) params.set('difficulty', difficulty);
    const body = await getJson(`/api.php?${params.toString()}`);
    if (body.response_code === 5) throw new TriviaError('busy');
    if (body.response_code === 1) return [];
    if (body.response_code !== 0) throw new TriviaError('unavailable');
    // url3986 encoding avoids HTML entities; every text field is percent-encoded.
    return (body.results as RawQuestion[]).map((q): TriviaQuestion => ({
      question: decodeURIComponent(q.question),
      correctAnswer: decodeURIComponent(q.correct_answer),
      incorrectAnswers: q.incorrect_answers.map(decodeURIComponent),
      difficulty: decodeURIComponent(q.difficulty) as Difficulty,
    }));
  }

  return {
    async categories() {
      return cached('categories', async () => {
        const body = await getJson('/api_category.php');
        return (body.trivia_categories as Category[]).toSorted((a, b) =>
          a.name.localeCompare(b.name),
        );
      });
    },

    async questions(categoryId, difficulty, count) {
      const pool = await cached(`pool:${categoryId ?? 'any'}:${difficulty ?? 'any'}`, () =>
        loadPool(categoryId, difficulty),
      );
      if (pool.length < count) throw new TriviaError('not-enough');
      return shuffle(pool).slice(0, count);
    },
  };
}

/** Fisher–Yates; returns a shuffled copy. */
export function shuffle<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** A question bank with two categories and plenty of questions, for tests and CI runs that need no network. */
export function fixedTriviaBank(): QuestionBank {
  const questions = Array.from({ length: 12 }, (_, i) => ({
    question: `Question ${i + 1}?`,
    correctAnswer: `right ${i + 1}`,
    incorrectAnswers: [`wrong ${i + 1}a`, `wrong ${i + 1}b`, `wrong ${i + 1}c`],
    difficulty: (['easy', 'medium', 'hard'] as const)[i % 3]!,
  }));
  return {
    categories: () =>
      Promise.resolve([
        { id: 9, name: 'General Knowledge' },
        { id: 18, name: 'Science: Computers' },
      ]),
    questions: (_category, _difficulty, count) => Promise.resolve(questions.slice(0, count)),
  };
}
