import express, { type Express } from 'express';
import { checkHealth, type HealthChecks } from './health.js';

export interface AppDeps {
  checks: HealthChecks;
  healthTimeoutMs?: number;
}

export function createApp({ checks, healthTimeoutMs = 2000 }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  // 200 when every dependency answers, 503 otherwise, so a host's health probe can act on it.
  app.get('/health', async (_req, res) => {
    const health = await checkHealth(checks, healthTimeoutMs);
    res.status(health.status === 'ok' ? 200 : 503).json(health);
  });

  return app;
}
