import type { FinishedAttempt, InProgressAttempt } from '@quizify/shared';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { mockApi, renderApp } from '../test/render';

const ada = { id: 'u1', email: 'ada@example.com', displayName: 'Ada' };
const me = () => [200, { user: ada }] as const;
const base = {
  id: 'a1',
  categoryName: 'Science: Computers',
  difficulty: null,
  startedAt: '2026-12-21T10:00:00.000Z',
};
const questions = [
  { position: 0, question: 'Q one?', choices: ['A', 'B'], difficulty: 'easy' as const },
  { position: 1, question: 'Q two?', choices: ['C', 'D'], difficulty: 'easy' as const },
];
const inProgress: InProgressAttempt = { ...base, status: 'in_progress', questions };
const finished: FinishedAttempt = {
  ...base,
  status: 'finished',
  finishedAt: '2026-12-21T10:05:00.000Z',
  score: 2,
  correctCount: 1,
  questions: [
    { ...questions[0]!, correctAnswer: 'A', chosenAnswer: 'A', isCorrect: true },
    { ...questions[1]!, correctAnswer: 'C', chosenAnswer: 'D', isCorrect: false },
  ],
};

describe('quiz screens', () => {
  it('plays a quiz: picks a category, answers, submits, and shows the review', async () => {
    let started: unknown;
    let submitted: unknown;
    mockApi({
      'GET /api/me': me,
      'GET /api/categories': () => [200, { categories: [{ id: 18, name: 'Science: Computers' }] }],
      'POST /api/attempts': (body) => {
        started = body;
        return [201, { attempt: inProgress }];
      },
      'POST /api/attempts/a1/finish': (body) => {
        submitted = body;
        return [200, { attempt: finished }];
      },
      'GET /api/attempts/a1': () => [200, { attempt: finished }],
    });
    await renderApp('/quiz');

    await userEvent.selectOptions(await screen.findByLabelText('Category'), 'Science: Computers');
    await userEvent.selectOptions(screen.getByLabelText('Difficulty'), 'hard');
    await userEvent.click(screen.getByRole('button', { name: 'Start quiz' }));

    await userEvent.click(await screen.findByLabelText('A'));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByLabelText('D'));
    await userEvent.click(screen.getByRole('button', { name: 'Submit answers' }));

    expect(await screen.findByRole('heading', { name: '1 of 2 correct' })).toBeInTheDocument();
    expect(
      await within(screen.getByRole('group', { name: 'Points' })).findByText('2'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Correct: C/)).toBeInTheDocument();
    expect(started).toEqual({ categoryId: 18, difficulty: 'hard' });
    expect(submitted).toEqual({ answers: ['A', 'D'] });
  });

  it('answers with letter and number keys and moves on with Enter', async () => {
    let submitted: unknown;
    mockApi({
      'GET /api/me': me,
      'GET /api/categories': () => [200, { categories: [] }],
      'POST /api/attempts': () => [201, { attempt: inProgress }],
      'POST /api/attempts/a1/finish': (body) => {
        submitted = body;
        return [200, { attempt: finished }];
      },
      'GET /api/attempts/a1': () => [200, { attempt: finished }],
    });
    await renderApp('/quiz');

    await userEvent.click(await screen.findByRole('button', { name: 'Start quiz' }));
    await screen.findByRole('group', { name: 'Q one?' });
    await userEvent.keyboard('b');
    expect(screen.getByLabelText('B')).toBeChecked();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('group', { name: 'Q two?' })).toBeInTheDocument();
    await userEvent.keyboard('1');
    expect(screen.getByLabelText('C')).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Submit answers' }));

    await screen.findByRole('heading', { name: '1 of 2 correct' });
    expect(submitted).toEqual({ answers: ['B', 'C'] });
  });

  it('locks an answer in after 15 seconds and skips an unanswered question after 30', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let submitted: unknown;
      mockApi({
        'GET /api/me': me,
        'GET /api/categories': () => [200, { categories: [] }],
        'POST /api/attempts': () => [201, { attempt: inProgress }],
        'POST /api/attempts/a1/finish': (body) => {
          submitted = body;
          return [200, { attempt: finished }];
        },
        'GET /api/attempts/a1': () => [200, { attempt: finished }],
      });
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await renderApp('/quiz');

      await user.click(await screen.findByRole('button', { name: 'Start quiz' }));
      await user.click(await screen.findByLabelText('A'));
      await act(() => vi.advanceTimersByTimeAsync(14_000));
      expect(screen.getByRole('group', { name: 'Q one?' })).toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(1_200));
      expect(screen.getByRole('group', { name: 'Q two?' })).toBeInTheDocument();

      await act(() => vi.advanceTimersByTimeAsync(30_200));
      await screen.findByRole('heading', { name: '1 of 2 correct' });
      expect(submitted).toEqual({ answers: ['A', null] });
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the leaderboard on the play page, with the player outside the top ten', async () => {
    mockApi({
      'GET /api/me': me,
      'GET /api/categories': () => [200, { categories: [] }],
      'GET /api/leaderboard': () => [
        200,
        {
          entries: [{ rank: 1, userId: 'u2', displayName: 'Grace', points: 40 }],
          me: { rank: 14, points: 6 },
        },
      ],
    });
    await renderApp('/');

    const board = await screen.findByRole('region', { name: 'Leaderboard' });
    expect(await within(board).findByText('Grace')).toBeInTheDocument();
    expect(within(board).getByText('You').closest('li')).toHaveTextContent('14You6');
  });

  it('shows the API error when there are too few questions', async () => {
    mockApi({
      'GET /api/me': me,
      'GET /api/categories': () => [200, { categories: [] }],
      'POST /api/attempts': () => [
        422,
        { error: 'Not enough questions for that category and difficulty. Try another.' },
      ],
    });
    await renderApp('/quiz');

    await userEvent.click(await screen.findByRole('button', { name: 'Start quiz' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Not enough questions');
  });

  it('lists history and resumes an unfinished quiz', async () => {
    mockApi({
      'GET /api/me': me,
      'GET /api/me/attempts?page=1': () => [
        200,
        {
          page: 1,
          totalPages: 1,
          attempts: [
            {
              ...base,
              status: 'in_progress',
              score: 0,
              correctCount: 0,
              questionCount: 2,
              finishedAt: null,
            },
          ],
        },
      ],
      'GET /api/attempts/a1': () => [200, { attempt: inProgress }],
    });
    await renderApp('/history');

    expect(await screen.findByText('Not finished')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Science: Computers' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Resume quiz' }));

    expect(await screen.findByRole('group', { name: 'Q one?' })).toBeInTheDocument();
  });
});
