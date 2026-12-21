import type { Difficulty } from '@quizify/shared';

export const POINTS: Record<Difficulty, number> = { easy: 1, medium: 2, hard: 3 };

export interface ScoredQuestion {
  correctAnswer: string;
  difficulty: string;
}

/** Marks each answer and totals the points. `answers[i]` belongs to `questions[i]`. */
export function scoreAnswers(
  questions: readonly ScoredQuestion[],
  answers: readonly (string | null)[],
) {
  const marks = questions.map((q, i) => answers[i] === q.correctAnswer);
  const points = questions.reduce(
    (sum, q, i) => sum + (marks[i] ? (POINTS[q.difficulty as Difficulty] ?? 1) : 0),
    0,
  );
  return { marks, points, correctCount: marks.filter(Boolean).length };
}
