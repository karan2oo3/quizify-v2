import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadDotEnv } from '../config.js';
import { createPrisma } from '../db.js';
import { fakeTrivia, testSecret } from '../test/auth-deps.js';
import { memoryLeaderboard } from '../leaderboard/board.js';

// Runs against the real PostgreSQL from `docker compose up -d` (or CI), migrated with `npm run db:deploy`.
loadDotEnv();
const { DATABASE_URL } = process.env;

describe.skipIf(!DATABASE_URL)('auth against PostgreSQL', () => {
  const prisma = createPrisma(DATABASE_URL!);
  const app = createApp({
    auth: { prisma, jwtSecret: testSecret, secureCookies: false },
    trivia: fakeTrivia(),
    leaderboard: memoryLeaderboard(),
    checks: { postgres: () => Promise.resolve(), redis: () => Promise.resolve() },
  });
  // Unique per test, so runs never collide and existing dev data is never wiped.
  const newEmail = () => `Player-${randomUUID()}@Example.com`;
  const password = 'correct horse battery';

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: '@example.com' } } });
    await prisma.$disconnect();
  });

  /** Cookie name → `name=value` from a response's Set-Cookie headers. */
  function cookies(res: request.Response): Record<string, string> {
    const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
    return Object.fromEntries(
      (raw ?? []).map((c) => {
        const pair = c.split(';')[0]!;
        return [pair.split('=')[0]!, pair];
      }),
    );
  }

  async function register(email = newEmail()) {
    return request(app)
      .post('/api/auth/register')
      .send({ email, password, displayName: '  Ada  ' });
  }

  it('registers, sets httpOnly cookies and never returns the password hash', async () => {
    const email = newEmail();
    const res = await register(email);

    expect(res.status).toBe(201);
    expect(Object.keys(res.body.user as object).sort()).toEqual(['displayName', 'email', 'id']);
    expect(res.body.user).toMatchObject({ email: email.toLowerCase(), displayName: 'Ada' });
    expect(JSON.stringify(res.body)).not.toContain('argon2');
    const setCookie = (res.headers['set-cookie'] as unknown as string[]).join('\n');
    expect(setCookie).toMatch(/qz_access=[^;]+;.*Path=\/;.*HttpOnly;.*SameSite=Lax/);
    expect(setCookie).toMatch(/qz_refresh=[^;]+;.*Path=\/api\/auth;.*HttpOnly/);
  });

  it('rejects a second account with the same email in any letter case', async () => {
    const email = newEmail();
    await register(email);

    const res = await register(email.toUpperCase());

    expect(res.status).toBe(409);
  });

  it('logs in and reads the account from GET /api/me', async () => {
    const email = newEmail();
    await register(email);

    const login = await request(app).post('/api/auth/login').send({ email, password });
    expect(login.status).toBe(200);

    const me = await request(app).get('/api/me').set('Cookie', cookies(login).qz_access!);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(email.toLowerCase());
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const email = newEmail();
    await register(email);

    const wrong = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'wrong password' });
    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ email: newEmail(), password });

    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('rotates the refresh token, and reusing an old one ends every session', async () => {
    const first = cookies(await register()).qz_refresh!;

    const rotated = await request(app).post('/api/auth/refresh').set('Cookie', first).send({});
    expect(rotated.status).toBe(200);
    const second = cookies(rotated).qz_refresh!;
    expect(second).not.toBe(first);

    // The old token is replayed, as an attacker holding a stolen copy would.
    const replay = await request(app).post('/api/auth/refresh').set('Cookie', first).send({});
    expect(replay.status).toBe(401);

    // The legitimate newer token is now revoked too.
    const after = await request(app).post('/api/auth/refresh').set('Cookie', second).send({});
    expect(after.status).toBe(401);
  });

  it('logout revokes the refresh token and clears both cookies', async () => {
    const refresh = cookies(await register()).qz_refresh!;

    const out = await request(app).post('/api/auth/logout').set('Cookie', refresh).send({});
    expect(out.status).toBe(204);
    expect(cookies(out).qz_access).toBe('qz_access=');
    expect(cookies(out).qz_refresh).toBe('qz_refresh=');

    const res = await request(app).post('/api/auth/refresh').set('Cookie', refresh).send({});
    expect(res.status).toBe(401);
  });
});
