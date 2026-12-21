import { defineConfig } from 'prisma/config';
import { loadDotEnv } from './src/config.js';

loadDotEnv();

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Plain process.env rather than env(): `prisma generate` must work without a database URL.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
