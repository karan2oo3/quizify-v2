import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { fakeTrivia, offlineAuth } from './test/auth-deps.js';
import { memoryLeaderboard } from './leaderboard/board.js';

const up = () => Promise.resolve();
const down = () => Promise.reject(new Error('connection refused'));
const hang = () => new Promise<never>(() => {});

describe('GET /health', () => {
  it('returns 200 when Postgres and Redis are up', async () => {
    const app = createApp({
      auth: offlineAuth(),
      trivia: fakeTrivia(),
      leaderboard: memoryLeaderboard(),
      checks: { postgres: up, redis: up },
    });

    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', services: { postgres: 'up', redis: 'up' } });
  });

  it('returns 503 and names the failing service when one is down', async () => {
    const app = createApp({
      auth: offlineAuth(),
      trivia: fakeTrivia(),
      leaderboard: memoryLeaderboard(),
      checks: { postgres: up, redis: down },
    });

    const res = await request(app).get('/health');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'degraded', services: { postgres: 'up', redis: 'down' } });
  });

  it('marks a check that never answers as down after the timeout', async () => {
    const app = createApp({
      auth: offlineAuth(),
      trivia: fakeTrivia(),
      leaderboard: memoryLeaderboard(),
      checks: { postgres: hang, redis: up },
      healthTimeoutMs: 50,
    });

    const res = await request(app).get('/health');

    expect(res.status).toBe(503);
    expect(res.body.services).toEqual({ postgres: 'down', redis: 'up' });
  });

  it('does not expose the Express fingerprint header', async () => {
    const app = createApp({
      auth: offlineAuth(),
      trivia: fakeTrivia(),
      leaderboard: memoryLeaderboard(),
      checks: { postgres: up, redis: up },
    });

    const res = await request(app).get('/health');

    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
