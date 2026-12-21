import pg from 'pg';
import { createClient } from 'redis';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { loadDotEnv } from './config.js';
import { fakeTrivia, offlineAuth } from './test/auth-deps.js';
import { memoryLeaderboard } from './leaderboard/board.js';

// Runs against the real services from `docker compose up -d` (or CI service containers).
loadDotEnv();
const { DATABASE_URL, REDIS_URL } = process.env;

describe.skipIf(!DATABASE_URL || !REDIS_URL)('GET /health against real services', () => {
  const pool = new pg.Pool({ connectionString: DATABASE_URL });
  const redis = createClient({ url: REDIS_URL! });

  beforeAll(async () => {
    await redis.connect();
  });

  afterAll(async () => {
    await Promise.all([pool.end(), redis.close()]);
  });

  it('reports Postgres and Redis as up', async () => {
    const app = createApp({
      auth: offlineAuth(),
      trivia: fakeTrivia(),
      leaderboard: memoryLeaderboard(),
      checks: {
        postgres: () => pool.query('SELECT 1'),
        redis: () => redis.ping(),
      },
    });

    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', services: { postgres: 'up', redis: 'up' } });
  });
});
