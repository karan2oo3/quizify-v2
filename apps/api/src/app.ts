import type { ApiError } from '@quizify/shared';
import cookieParser from 'cookie-parser';
import express, { type ErrorRequestHandler, type Express } from 'express';
import { authRouter, type AuthDeps } from './auth/routes.js';
import { checkHealth, type HealthChecks } from './health.js';
import { quizRouter } from './quiz/routes.js';
import type { QuestionBank } from './quiz/trivia.js';

export interface AppDeps {
  checks: HealthChecks;
  auth: AuthDeps;
  trivia: QuestionBank;
  healthTimeoutMs?: number;
}

export function createApp({ checks, auth, trivia, healthTimeoutMs = 2000 }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());

  // 200 when every dependency answers, 503 otherwise, so a host's health probe can act on it.
  app.get('/health', async (_req, res) => {
    const health = await checkHealth(checks, healthTimeoutMs);
    res.status(health.status === 'ok' ? 200 : 503).json(health);
  });

  // CSRF defence alongside SameSite=Lax cookies: a cross-site HTML form cannot send
  // application/json, and a cross-site fetch that does needs a CORS preflight this API never allows.
  app.use('/api', (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && !req.is('application/json')) {
      res.status(415).json({ error: 'Send requests as application/json.' } satisfies ApiError);
      return;
    }
    next();
  });
  app.use('/api', authRouter(auth));
  app.use('/api', quizRouter({ prisma: auth.prisma, jwtSecret: auth.jwtSecret, trivia }));
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found.' } satisfies ApiError);
  });

  const onError: ErrorRequestHandler = (
    error: { status?: number; type?: string },
    _req,
    res,
    next,
  ) => {
    if (res.headersSent) return next(error);
    // Malformed or oversized JSON bodies come from express.json() with a 4xx status.
    if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
      res.status(error.status ?? 400).json({ error: 'Invalid request body.' } satisfies ApiError);
      return;
    }
    console.error(error);
    res.status(500).json({ error: 'Something went wrong.' } satisfies ApiError);
  };
  app.use(onError);

  return app;
}
