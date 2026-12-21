import type { AuthDeps } from '../auth/routes.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import type { QuestionBank } from '../quiz/trivia.js';

export const testSecret = new TextEncoder().encode('test-secret-test-secret-test-secret!');

/** Auth deps for tests that never reach the database: any Prisma call fails the test. */
export function offlineAuth(overrides: Partial<AuthDeps> = {}): AuthDeps {
  const prisma = new Proxy({} as PrismaClient, {
    get: (_t, key) => {
      throw new Error(`unexpected database access: prisma.${String(key)}`);
    },
  });
  return { prisma, jwtSecret: testSecret, secureCookies: false, ...overrides };
}

/** A question bank with two categories and plenty of questions, for tests that need no network. */
export function fakeTrivia(): QuestionBank {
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
