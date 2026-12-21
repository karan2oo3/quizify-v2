import type { FinishedAttempt, InProgressAttempt } from '@quizify/shared';
import { screen } from '@testing-library/react';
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
  { position: 0, question: 'Q one?', choices: ['A', 'B'] },
  { position: 1, question: 'Q two?', choices: ['C', 'D'] },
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
    expect(screen.getByText('2 points')).toBeInTheDocument();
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

  it('asks before submitting with unanswered questions', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const fetch = mockApi({
      'GET /api/me': me,
      'GET /api/categories': () => [200, { categories: [] }],
      'POST /api/attempts': () => [201, { attempt: inProgress }],
    });
    await renderApp('/quiz');

    await userEvent.click(await screen.findByRole('button', { name: 'Start quiz' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit answers' }));

    expect(confirm).toHaveBeenCalledWith('2 unanswered. Submit anyway?');
    expect(fetch).not.toHaveBeenCalledWith('/api/attempts/a1/finish', expect.anything());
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
