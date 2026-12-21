import type { InProgressAttempt, LeaderboardResponse, LeaderboardUpdate } from '@quizify/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadDotEnv } from '../config.js';
import { createPrisma } from '../db.js';
import { fakeTrivia, testSecret } from '../test/auth-deps.js';
import { memoryLeaderboard } from '../leaderboard/board.js';

loadDotEnv();
const { DATABASE_URL } = process.env;

describe.skipIf(!DATABASE_URL)('quizzes against PostgreSQL', () => {
  const prisma = createPrisma(DATABASE_URL!);
  const published: LeaderboardUpdate[] = [];
  const makeApp = () =>
    createApp({
      auth: { prisma, jwtSecret: testSecret, secureCookies: false },
      trivia: fakeTrivia(),
      leaderboard: memoryLeaderboard(),
      publish: (update) => published.push(update),
      checks: { postgres: () => Promise.resolve(), redis: () => Promise.resolve() },
    });
  const app = makeApp();

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: '@quiz.example.com' } } });
    await prisma.$disconnect();
  });

  /** Registers a new user and returns their access cookie. */
  async function signUp(): Promise<string> {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: `${randomUUID()}@quiz.example.com`,
        password: 'correct horse',
        displayName: 'Q',
      });
    const cookies = res.headers['set-cookie'] as unknown as string[];
    return cookies.find((c) => c.startsWith('qz_access='))!.split(';')[0]!;
  }

  async function start(cookie: string, body: object = { categoryId: 18, difficulty: null }) {
    return request(app).post('/api/attempts').set('Cookie', cookie).send(body);
  }

  /** Right answer for question i in fakeTrivia. */
  const right = (i: number) => `right ${i + 1}`;

  it('starts a quiz with 10 questions and never sends the correct answers', async () => {
    const res = await start(await signUp());

    expect(res.status).toBe(201);
    const attempt = res.body.attempt as InProgressAttempt;
    expect(attempt).toMatchObject({ status: 'in_progress', categoryName: 'Science: Computers' });
    expect(attempt.questions).toHaveLength(10);
    expect(attempt.questions[0]!.choices.toSorted()).toEqual([
      'right 1',
      'wrong 1a',
      'wrong 1b',
      'wrong 1c',
    ]);
    expect(JSON.stringify(res.body)).not.toMatch(/correctAnswer|isCorrect/);
  });

  it('scores on the server and only accepts the first submission', async () => {
    const cookie = await signUp();
    const attempt = (await start(cookie)).body.attempt as InProgressAttempt;
    // First three right (easy 1 + medium 2 + hard 3 points), fourth wrong, rest skipped.
    const answers = attempt.questions.map((q, i) =>
      i < 3 ? right(i) : i === 3 ? q.choices.find((c) => c !== right(3))! : null,
    );

    const res = await request(app)
      .post(`/api/attempts/${attempt.id}/finish`)
      .set('Cookie', cookie)
      .send({ answers });

    expect(res.status).toBe(200);
    expect(res.body.attempt).toMatchObject({ status: 'finished', score: 6, correctCount: 3 });
    expect(res.body.attempt.questions[0]).toMatchObject({
      correctAnswer: 'right 1',
      isCorrect: true,
    });
    expect(res.body.attempt.questions[4]).toMatchObject({ chosenAnswer: null, isCorrect: false });

    const again = await request(app)
      .post(`/api/attempts/${attempt.id}/finish`)
      .set('Cookie', cookie)
      .send({ answers });
    expect(again.status).toBe(409);
  });

  it('puts the player on the leaderboard, pushes the new top, and rebuilds an empty board', async () => {
    const cookie = await signUp();
    for (let round = 0; round < 2; round++) {
      const attempt = (await start(cookie)).body.attempt as InProgressAttempt;
      await request(app)
        .post(`/api/attempts/${attempt.id}/finish`)
        .set('Cookie', cookie)
        .send({ answers: attempt.questions.map((_, i) => right(i)) })
        .expect(200);
    }
    // Ten right answers cycling easy, medium, hard: 1+2+3+1+2+3+1+2+3+1 = 19 points a round.
    const mine = await request(app).get('/api/leaderboard').set('Cookie', cookie).expect(200);
    const board = mine.body as LeaderboardResponse;
    expect(board.me?.points).toBe(38);
    expect(board.me!.rank).toBeGreaterThanOrEqual(1);
    expect(published.at(-1)?.entries).toEqual(board.entries);

    const anonymous = await request(app).get('/api/leaderboard').expect(200);
    expect((anonymous.body as LeaderboardResponse).me).toBeNull();

    // A fresh, empty board (a flushed Redis) is refilled from Postgres on first read.
    const rebuilt = await request(makeApp()).get('/api/leaderboard').set('Cookie', cookie);
    expect((rebuilt.body as LeaderboardResponse).me).toEqual(board.me);
  });

  it('rejects answers that are not among the choices or the wrong count', async () => {
    const cookie = await signUp();
    const attempt = (await start(cookie)).body.attempt as InProgressAttempt;
    const finish = (answers: unknown) =>
      request(app)
        .post(`/api/attempts/${attempt.id}/finish`)
        .set('Cookie', cookie)
        .send({ answers });

    expect((await finish(Array(10).fill('made up'))).status).toBe(400);
    expect((await finish([right(0)])).status).toBe(400);
    expect((await finish('right 1')).status).toBe(400);
  });

  it("hides another player's quiz", async () => {
    const attempt = (await start(await signUp())).body.attempt as InProgressAttempt;
    const stranger = await signUp();

    await request(app).get(`/api/attempts/${attempt.id}`).set('Cookie', stranger).expect(404);
    await request(app)
      .post(`/api/attempts/${attempt.id}/finish`)
      .set('Cookie', stranger)
      .send({ answers: Array(10).fill(null) })
      .expect(404);
  });

  it('validates the quiz settings', async () => {
    const cookie = await signUp();

    expect((await start(cookie, { categoryId: 999, difficulty: null })).status).toBe(400);
    expect((await start(cookie, { categoryId: null, difficulty: 'impossible' })).status).toBe(400);
    expect((await start(cookie, { categoryId: '18', difficulty: null })).status).toBe(400);
  });

  it('requires sign-in', async () => {
    await request(app)
      .post('/api/attempts')
      .send({ categoryId: null, difficulty: null })
      .expect(401);
    await request(app).get('/api/me/attempts').expect(401);
  });

  it('lists history newest first, 10 per page', async () => {
    const cookie = await signUp();
    for (let i = 0; i < 11; i++) await start(cookie, { categoryId: null, difficulty: 'easy' });

    const first = await request(app).get('/api/me/attempts').set('Cookie', cookie);
    const second = await request(app).get('/api/me/attempts?page=2').set('Cookie', cookie);

    expect(first.body).toMatchObject({ page: 1, totalPages: 2 });
    expect(first.body.attempts).toHaveLength(10);
    expect(first.body.attempts[0]).toMatchObject({
      categoryName: 'Any category',
      difficulty: 'easy',
      status: 'in_progress',
      questionCount: 10,
    });
    expect(second.body.attempts).toHaveLength(1);
    expect(first.body.attempts[0].startedAt >= second.body.attempts[0].startedAt).toBe(true);
  });
});
