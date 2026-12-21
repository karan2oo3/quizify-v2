import { createServer } from 'node:http';
import pg from 'pg';
import { createClient } from 'redis';
import { Server } from 'socket.io';
import { createApp } from './app.js';
import { loadConfig, loadDotEnv } from './config.js';
import { createPrisma } from './db.js';
import { openTriviaBank } from './quiz/trivia.js';

loadDotEnv();
const config = loadConfig();

const pool = new pg.Pool({ connectionString: config.databaseUrl, connectionTimeoutMillis: 2000 });
pool.on('error', (error) => console.error('[postgres]', error.message));

const redis = createClient({ url: config.redisUrl });
redis.on('error', (error: Error) => console.error('[redis]', error.message));
// Not awaited: the API should start (and report "down" on /health) even if Redis is unreachable.
redis.connect().catch((error: unknown) => console.error('[redis] connect failed', error));

const prisma = createPrisma(config.databaseUrl);

const app = createApp({
  auth: { prisma, jwtSecret: config.jwtSecret, secureCookies: config.secureCookies },
  trivia: openTriviaBank(),
  checks: {
    postgres: () => pool.query('SELECT 1'),
    redis: async () => {
      if (!redis.isReady) throw new Error('redis not ready');
      await redis.ping();
    },
  },
});

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: config.clientOrigin, credentials: true },
});

httpServer.listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port}`);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`${signal} received, shutting down`);
  await io.close();
  await Promise.allSettled([
    pool.end(),
    prisma.$disconnect(),
    redis.isOpen ? redis.close() : Promise.resolve(),
  ]);
  process.exit(0);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void shutdown(signal));
}
