import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { fakeTrivia, offlineAuth } from '../test/auth-deps.js';
import { memoryLeaderboard } from '../leaderboard/board.js';
import { signAccessToken } from './tokens.js';

const up = () => Promise.resolve();
const app = (auth = offlineAuth()) =>
  createApp({
    auth,
    trivia: fakeTrivia(),
    leaderboard: memoryLeaderboard(),
    checks: { postgres: up, redis: up },
  });

describe('auth routes without a database', () => {
  it.each([
    [{ email: 'nope', password: 'longenough', displayName: 'A' }, 'valid email'],
    [{ email: 'a@b.co', password: 'short', displayName: 'A' }, '8 to 128'],
    [{ email: 'a@b.co', password: 'longenough', displayName: '   ' }, 'Display name'],
  ])('rejects invalid registration %j', async (body, message) => {
    const res = await request(app()).post('/api/auth/register').send(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toContain(message);
  });

  it('rejects a POST that is not JSON (CSRF guard)', async () => {
    const res = await request(app())
      .post('/api/auth/login')
      .type('form')
      .send('email=a@b.co&password=x');

    expect(res.status).toBe(415);
  });

  it('returns 400 for malformed JSON without leaking details', async () => {
    const res = await request(app())
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid request body.' });
  });

  it('rate-limits repeated attempts from one client', async () => {
    const limited = app(offlineAuth({ rateLimit: { max: 2, windowMs: 60_000 } }));
    const bad = { email: 'nope', password: 'x', displayName: '' };

    await request(limited).post('/api/auth/register').send(bad).expect(400);
    await request(limited).post('/api/auth/register').send(bad).expect(400);
    const res = await request(limited).post('/api/auth/register').send(bad);

    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
  });

  it('GET /api/me needs a valid access token', async () => {
    const forged = await signAccessToken(
      'user-1',
      new TextEncoder().encode('not-the-server-secret-not-the-server'),
    );

    await request(app()).get('/api/me').expect(401);
    await request(app()).get('/api/me').set('Cookie', `qz_access=${forged}`).expect(401);
  });

  it('returns JSON 404 for unknown API routes', async () => {
    const res = await request(app()).get('/api/nope');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found.' });
  });
});
