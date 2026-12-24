import { createClient } from 'redis';

export interface Standing {
  userId: string;
  points: number;
}

/**
 * Ranked player totals. Postgres stays the source of truth: callers always write a player's full
 * total (never an increment), so a write can be repeated and the board rebuilt from scratch.
 */
export interface Leaderboard {
  isEmpty(): Promise<boolean>;
  set(userId: string, points: number): Promise<void>;
  remove(userId: string): Promise<void>;
  replaceAll(totals: Standing[]): Promise<void>;
  top(n: number): Promise<Standing[]>;
  /** 1-based rank and points, or null for a player who is not on the board. */
  rankOf(userId: string): Promise<{ rank: number; points: number } | null>;
}

/** The app's Redis client: no modules or scripts, so its type is the plain default. */
export const createRedis = (url: string) => createClient({ url });
export type Redis = ReturnType<typeof createRedis>;

/** The board as a Redis sorted set: member is the user id, score is total points. */
export function redisLeaderboard(redis: Redis, key = 'leaderboard:global'): Leaderboard {
  return {
    async isEmpty() {
      return (await redis.exists(key)) === 0;
    },
    async set(userId, points) {
      await redis.zAdd(key, { score: points, value: userId });
    },
    async remove(userId) {
      await redis.zRem(key, userId);
    },
    async replaceAll(totals) {
      const multi = redis.multi().del(key);
      if (totals.length > 0) {
        multi.zAdd(
          key,
          totals.map((t) => ({ score: t.points, value: t.userId })),
        );
      }
      await multi.exec();
    },
    async top(n) {
      const rows = await redis.zRangeWithScores(key, 0, n - 1, { REV: true });
      return rows.map((r) => ({ userId: r.value, points: r.score }));
    },
    async rankOf(userId) {
      const [rank, points] = await Promise.all([
        redis.zRevRank(key, userId),
        redis.zScore(key, userId),
      ]);
      return rank === null || points === null ? null : { rank: rank + 1, points };
    },
  };
}

/** The same board in memory, for tests. Ties keep Redis's order: higher user id first. */
export function memoryLeaderboard(): Leaderboard {
  const totals = new Map<string, number>();
  const ranked = () =>
    [...totals]
      .map(([userId, points]) => ({ userId, points }))
      .sort((a, b) => b.points - a.points || (a.userId < b.userId ? 1 : -1));
  return {
    isEmpty: () => Promise.resolve(totals.size === 0),
    set: (userId, points) => {
      totals.set(userId, points);
      return Promise.resolve();
    },
    remove: (userId) => {
      totals.delete(userId);
      return Promise.resolve();
    },
    replaceAll: (rows) => {
      totals.clear();
      for (const r of rows) totals.set(r.userId, r.points);
      return Promise.resolve();
    },
    top: (n) => Promise.resolve(ranked().slice(0, n)),
    rankOf: (userId) => {
      const index = ranked().findIndex((s) => s.userId === userId);
      return Promise.resolve(
        index < 0 ? null : { rank: index + 1, points: ranked()[index]!.points },
      );
    },
  };
}
