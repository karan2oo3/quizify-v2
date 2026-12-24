import type { LeaderboardEntry, LeaderboardResponse, LeaderboardUpdate } from '@quizify/shared';
import { Router } from 'express';
import { ACCESS_COOKIE } from '../auth/routes.js';
import { verifyAccessToken } from '../auth/tokens.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import type { Leaderboard } from './board.js';

export const LEADERBOARD_SIZE = 10;

export interface LeaderboardDeps {
  prisma: PrismaClient;
  leaderboard: Leaderboard;
  /** Pushes the new top of the board to connected clients (Socket.IO in the server). */
  publish?: ((update: LeaderboardUpdate) => void) | undefined;
}

/** Reads and writes the board; Postgres totals decide every number on it. */
export function leaderboardService({ prisma, leaderboard, publish }: LeaderboardDeps) {
  // A flushed or brand-new Redis comes back with no key: refill it from finished attempts.
  async function ensureBuilt(): Promise<void> {
    if (!(await leaderboard.isEmpty())) return;
    const rows = await prisma.attempt.groupBy({
      by: ['userId'],
      where: { status: 'finished' },
      _sum: { score: true },
    });
    await leaderboard.replaceAll(
      rows.map((r) => ({ userId: r.userId, points: r._sum.score ?? 0 })),
    );
  }

  async function topEntries(): Promise<LeaderboardEntry[]> {
    await ensureBuilt();
    const top = await leaderboard.top(LEADERBOARD_SIZE);
    const users = await prisma.user.findMany({
      where: { id: { in: top.map((t) => t.userId) } },
      select: { id: true, displayName: true },
    });
    const names = new Map(users.map((u) => [u.id, u.displayName]));
    return top.map((t, i) => ({
      rank: i + 1,
      userId: t.userId,
      displayName: names.get(t.userId) ?? 'Former player',
      points: t.points,
    }));
  }

  return {
    async read(userId: string | null): Promise<LeaderboardResponse> {
      const entries = await topEntries();
      const me = userId ? await leaderboard.rankOf(userId) : null;
      return { entries, me };
    },

    /** Called after a quiz is scored. Never throws: the attempt is already safe in Postgres. */
    async recordFinish(userId: string): Promise<void> {
      try {
        await ensureBuilt();
        const { _sum } = await prisma.attempt.aggregate({
          where: { userId, status: 'finished' },
          _sum: { score: true },
        });
        await leaderboard.set(userId, _sum.score ?? 0);
        publish?.({ entries: await topEntries() });
      } catch (error) {
        console.error('[leaderboard] update failed', error);
      }
    },

    /** Called after an account is deleted. Never throws: the account is already gone from Postgres. */
    async recordDelete(userId: string): Promise<void> {
      try {
        await leaderboard.remove(userId);
        publish?.({ entries: await topEntries() });
      } catch (error) {
        console.error('[leaderboard] removal failed', error);
      }
    },
  };
}

export type LeaderboardService = ReturnType<typeof leaderboardService>;

export function leaderboardRouter(service: LeaderboardService, jwtSecret: Uint8Array): Router {
  const router = Router();

  // Public; signed-in callers also get their own rank.
  router.get('/leaderboard', async (req, res) => {
    const token = (req.cookies as Record<string, string | undefined>)[ACCESS_COOKIE];
    const userId = await verifyAccessToken(token, jwtSecret);
    try {
      res.json(await service.read(userId));
    } catch (error) {
      console.error('[leaderboard] read failed', error);
      res.status(503).json({ error: 'The leaderboard is unavailable right now.' });
    }
  });

  return router;
}
