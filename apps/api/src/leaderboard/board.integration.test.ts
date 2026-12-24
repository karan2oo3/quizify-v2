import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadDotEnv } from '../config.js';
import { createRedis, redisLeaderboard } from './board.js';

loadDotEnv();
const { REDIS_URL } = process.env;

describe.skipIf(!REDIS_URL)('redisLeaderboard against Redis', () => {
  const redis = createRedis(REDIS_URL!);
  const key = `test:leaderboard:${randomUUID()}`;
  const board = redisLeaderboard(redis, key);

  beforeAll(async () => {
    await redis.connect();
  });

  afterAll(async () => {
    await redis.del(key);
    await redis.close();
  });

  it('ranks totals, overwrites instead of adding, and can be replaced wholesale', async () => {
    expect(await board.isEmpty()).toBe(true);
    await board.set('ada', 10);
    await board.set('bob', 25);
    await board.set('ada', 30);

    expect(await board.top(10)).toEqual([
      { userId: 'ada', points: 30 },
      { userId: 'bob', points: 25 },
    ]);
    expect(await board.rankOf('bob')).toEqual({ rank: 2, points: 25 });
    expect(await board.rankOf('nobody')).toBeNull();

    await board.remove('bob');
    expect(await board.rankOf('bob')).toBeNull();
    expect(await board.top(10)).toEqual([{ userId: 'ada', points: 30 }]);

    await board.replaceAll([{ userId: 'cy', points: 5 }]);
    expect(await board.top(10)).toEqual([{ userId: 'cy', points: 5 }]);
    await board.replaceAll([]);
    expect(await board.isEmpty()).toBe(true);
  });
});
