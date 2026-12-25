import type { AuthDeps } from '../auth/routes.js';
import type { PrismaClient } from '../generated/prisma/client.js';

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

export { fixedTriviaBank as fakeTrivia } from '../quiz/trivia.js';
