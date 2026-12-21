import type {
  Attempt,
  AttemptPage,
  AttemptResponse,
  CategoriesResponse,
  Difficulty,
} from '@quizify/shared';
import { Router, type Response } from 'express';
import { requireAuth } from '../auth/routes.js';
import { rateLimit } from '../auth/rate-limit.js';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { scoreAnswers } from './score.js';
import { TriviaError, shuffle, type QuestionBank } from './trivia.js';

export interface QuizDeps {
  prisma: PrismaClient;
  jwtSecret: Uint8Array;
  trivia: QuestionBank;
  /** Runs after a quiz is scored and before the response, so the result page sees the new rank. */
  onFinish?: (userId: string) => Promise<void>;
}

export const QUESTIONS_PER_QUIZ = 10;
export const ATTEMPTS_PER_PAGE = 10;
const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type AttemptWithQuestions = Prisma.AttemptGetPayload<{ include: { questions: true } }>;

/** Shapes a stored attempt for the client; correct answers only appear once it is finished. */
export function toAttempt(a: AttemptWithQuestions): Attempt {
  const base = {
    id: a.id,
    categoryName: a.categoryName,
    difficulty: a.difficulty as Difficulty | null,
    startedAt: a.startedAt.toISOString(),
  };
  const questions = a.questions.toSorted((x, y) => x.position - y.position);
  if (a.status === 'in_progress' || !a.finishedAt) {
    return {
      ...base,
      status: 'in_progress',
      questions: questions.map((q) => ({
        position: q.position,
        question: q.questionText,
        choices: q.choices,
        difficulty: q.difficulty as Difficulty,
      })),
    };
  }
  return {
    ...base,
    status: 'finished',
    finishedAt: a.finishedAt.toISOString(),
    score: a.score,
    correctCount: a.correctCount,
    questions: questions.map((q) => ({
      position: q.position,
      question: q.questionText,
      choices: q.choices,
      difficulty: q.difficulty as Difficulty,
      correctAnswer: q.correctAnswer,
      chosenAnswer: q.chosenAnswer,
      isCorrect: q.isCorrect ?? false,
    })),
  };
}

const TRIVIA_ERRORS: Record<TriviaError['reason'], [number, string]> = {
  'not-enough': [422, 'Not enough questions for that category and difficulty. Try another.'],
  busy: [503, 'The question service is busy. Try again in a few seconds.'],
  unavailable: [502, 'The question service is not responding. Try again soon.'],
};

export function quizRouter({ prisma, jwtSecret, trivia, onFinish }: QuizDeps): Router {
  const router = Router();
  const auth = requireAuth(jwtSecret);
  const userId = (res: Response) => res.locals.userId as string;

  function triviaFailed(res: Response, error: unknown): boolean {
    if (!(error instanceof TriviaError)) return false;
    const [status, message] = TRIVIA_ERRORS[error.reason];
    if (error.reason === 'busy') res.setHeader('Retry-After', 5);
    res.status(status).json({ error: message });
    return true;
  }

  /** The caller's own attempt, or null. Another user's attempt looks the same as a missing one. */
  function findOwn(id: string, owner: string) {
    if (!UUID.test(id)) return Promise.resolve(null);
    return prisma.attempt.findFirst({ where: { id, userId: owner }, include: { questions: true } });
  }

  router.get('/categories', async (_req, res) => {
    try {
      res.json({ categories: await trivia.categories() } satisfies CategoriesResponse);
    } catch (error) {
      if (!triviaFailed(res, error)) throw error;
    }
  });

  router.post(
    '/attempts',
    auth,
    rateLimit({ max: 30, windowMs: 10 * 60_000 }),
    async (req, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const categoryId = body.categoryId ?? null;
      const difficulty = body.difficulty ?? null;
      if (categoryId !== null && !(Number.isInteger(categoryId) && (categoryId as number) > 0)) {
        res.status(400).json({ error: 'categoryId must be a category id or null.' });
        return;
      }
      if (difficulty !== null && !DIFFICULTIES.includes(difficulty as Difficulty)) {
        res.status(400).json({ error: 'difficulty must be easy, medium, hard or null.' });
        return;
      }
      try {
        const categories = await trivia.categories();
        const category = categoryId === null ? null : categories.find((c) => c.id === categoryId);
        if (category === undefined) {
          res.status(400).json({ error: 'Unknown category.' });
          return;
        }
        const picked = await trivia.questions(
          category?.id ?? null,
          difficulty as Difficulty | null,
          QUESTIONS_PER_QUIZ,
        );
        const attempt = await prisma.attempt.create({
          data: {
            userId: userId(res),
            categoryId: category?.id ?? null,
            categoryName: category?.name ?? 'Any category',
            difficulty: difficulty as Difficulty | null,
            questions: {
              create: picked.map((q, position) => ({
                position,
                questionText: q.question,
                choices: shuffle([q.correctAnswer, ...q.incorrectAnswers]),
                correctAnswer: q.correctAnswer,
                difficulty: q.difficulty,
              })),
            },
          },
          include: { questions: true },
        });
        res.status(201).json({ attempt: toAttempt(attempt) } satisfies AttemptResponse);
      } catch (error) {
        if (!triviaFailed(res, error)) throw error;
      }
    },
  );

  router.get('/attempts/:id', auth, async (req, res) => {
    const attempt = await findOwn(req.params.id, userId(res));
    if (!attempt) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }
    res.json({ attempt: toAttempt(attempt) } satisfies AttemptResponse);
  });

  router.post('/attempts/:id/finish', auth, async (req, res) => {
    const attempt = await findOwn(req.params.id, userId(res));
    if (!attempt) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }
    if (attempt.status === 'finished') {
      res.status(409).json({ error: 'This quiz has already been submitted.' });
      return;
    }
    const questions = attempt.questions.toSorted((a, b) => a.position - b.position);
    const answers = (req.body as { answers?: unknown } | undefined)?.answers;
    const valid =
      Array.isArray(answers) &&
      answers.length === questions.length &&
      answers.every((a, i) => a === null || questions[i]!.choices.includes(a as string));
    if (!valid) {
      res
        .status(400)
        .json({ error: 'Send one answer from the given choices (or null) per question.' });
      return;
    }
    const chosen = answers as (string | null)[];
    const { marks, points, correctCount } = scoreAnswers(questions, chosen);

    const finished = await prisma.$transaction(async (tx) => {
      // Only the first submission wins, even if two arrive at once.
      const { count } = await tx.attempt.updateMany({
        where: { id: attempt.id, status: 'in_progress' },
        data: { status: 'finished', finishedAt: new Date(), score: points, correctCount },
      });
      if (count === 0) return null;
      for (const [i, q] of questions.entries()) {
        await tx.attemptQuestion.update({
          where: { attemptId_position: { attemptId: attempt.id, position: q.position } },
          data: { chosenAnswer: chosen[i] ?? null, isCorrect: marks[i] ?? false },
        });
      }
      return tx.attempt.findUniqueOrThrow({
        where: { id: attempt.id },
        include: { questions: true },
      });
    });
    if (!finished) {
      res.status(409).json({ error: 'This quiz has already been submitted.' });
      return;
    }
    await onFinish?.(userId(res));
    res.json({ attempt: toAttempt(finished) } satisfies AttemptResponse);
  });

  router.get('/me/attempts', auth, async (req, res) => {
    const requested = Number(req.query.page ?? 1);
    const page = Number.isInteger(requested) && requested > 0 ? requested : 1;
    const where = { userId: userId(res) };
    const [total, rows] = await Promise.all([
      prisma.attempt.count({ where }),
      prisma.attempt.findMany({
        where,
        orderBy: { startedAt: 'desc' },
        skip: (page - 1) * ATTEMPTS_PER_PAGE,
        take: ATTEMPTS_PER_PAGE,
        include: { _count: { select: { questions: true } } },
      }),
    ]);
    res.json({
      page,
      totalPages: Math.max(1, Math.ceil(total / ATTEMPTS_PER_PAGE)),
      attempts: rows.map((a) => ({
        id: a.id,
        categoryName: a.categoryName,
        difficulty: a.difficulty as Difficulty | null,
        status: a.status,
        score: a.score,
        correctCount: a.correctCount,
        questionCount: a._count.questions,
        startedAt: a.startedAt.toISOString(),
        finishedAt: a.finishedAt?.toISOString() ?? null,
      })),
    } satisfies AttemptPage);
  });

  return router;
}
