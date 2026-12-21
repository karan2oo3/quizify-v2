import { describe, expect, it, vi } from 'vitest';
import { TriviaError, openTriviaBank, shuffle } from './trivia.js';

const enc = encodeURIComponent;
const raw = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    type: 'multiple',
    difficulty: 'easy',
    category: enc('Science: Computers'),
    question: enc(`What's "Q${i}" & why?`),
    correct_answer: enc('Yes'),
    incorrect_answers: [enc('No'), enc('Maybe'), enc('<b>Never</b>')],
  }));

/** Fake fetch answering by URL path; records every URL it was called with. */
function fakeFetch(routes: Record<string, () => unknown>) {
  const calls: string[] = [];
  const fn = vi.fn((url: string | URL | Request) => {
    const href = url as string;
    calls.push(href);
    const path = new URL(href).pathname;
    const body = routes[path];
    if (!body) return Promise.resolve(new Response('missing', { status: 404 }));
    return Promise.resolve(Response.json(body()));
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

describe('openTriviaBank', () => {
  it('decodes text and fetches a pool once for many quizzes', async () => {
    const { fn, calls } = fakeFetch({ '/api.php': () => ({ response_code: 0, results: raw(50) }) });
    const bank = openTriviaBank(fn);

    const first = await bank.questions(null, null, 10);
    await bank.questions(null, null, 10);

    expect(first).toHaveLength(10);
    expect(first[0]!.question).toMatch(/^What's "Q\d+" & why\?$/);
    expect(first[0]!.incorrectAnswers).toContain('<b>Never</b>');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('amount=50');
  });

  it('asks only for as many questions as a category has', async () => {
    const { fn, calls } = fakeFetch({
      '/api_count.php': () => ({
        category_question_count: { total_question_count: 40, total_hard_question_count: 12 },
      }),
      '/api.php': () => ({ response_code: 0, results: raw(12) }),
    });

    await openTriviaBank(fn).questions(30, 'hard', 10);

    expect(calls[1]).toContain('amount=12');
    expect(calls[1]).toContain('category=30');
    expect(calls[1]).toContain('difficulty=hard');
  });

  it('reports a category with fewer than 10 questions as not enough', async () => {
    const { fn } = fakeFetch({
      '/api_count.php': () => ({ category_question_count: { total_hard_question_count: 6 } }),
      '/api.php': () => ({ response_code: 0, results: raw(6) }),
    });

    await expect(openTriviaBank(fn).questions(30, 'hard', 10)).rejects.toEqual(
      new TriviaError('not-enough'),
    );
  });

  it('reports the upstream rate limit as busy, and retries on the next request', async () => {
    let busy = true;
    const { fn } = fakeFetch({
      '/api.php': () =>
        busy ? { response_code: 5, results: [] } : { response_code: 0, results: raw(50) },
    });
    const bank = openTriviaBank(fn);

    await expect(bank.questions(null, null, 10)).rejects.toEqual(new TriviaError('busy'));
    busy = false;
    await expect(bank.questions(null, null, 10)).resolves.toHaveLength(10);
  });

  it('reports a network failure as unavailable', async () => {
    const fn = vi.fn(() =>
      Promise.reject(new TypeError('fetch failed')),
    ) as unknown as typeof fetch;

    await expect(openTriviaBank(fn).categories()).rejects.toEqual(new TriviaError('unavailable'));
  });
});

describe('shuffle', () => {
  it('keeps every item', () => {
    expect(shuffle([1, 2, 3, 4, 5]).toSorted()).toEqual([1, 2, 3, 4, 5]);
  });
});
