# Decisions

Short records of choices that are not obvious from the code.

## 1. Express over Fastify

Small API surface and the most familiar testing story (Supertest). Express 5 forwards rejected promises from async handlers to the error handler, which removes the main reason to wrap handlers.

## 2. TypeScript 6.0, not 7.0

TypeScript 7 (the native Go compiler) is the npm `latest`, but `typescript-eslint` 8.75 supports `typescript <6.1`. Type-aware lint rules such as `no-floating-promises` matter for an async Express API, so the project stays on 6.0 until `typescript-eslint` supports 7.

## 3. Type-only shared package

`packages/shared` exports TypeScript types and is imported with `import type` (enforced by `verbatimModuleSyntax` and the `consistent-type-imports` lint rule). The imports disappear at compile time, so the package needs no build step and the API's compiled output has no runtime dependency on it. If shared runtime code is ever needed, the package gets a build step then.

## 4. `pg` for the health check now, Prisma for data later

The health check needs one query, so it uses a `pg` pool directly. Prisma arrives with the data model; it can run on the same `pg` driver through its PostgreSQL adapter, so this is not throwaway work.

## 5. Health check reports instead of crashing

The API does not wait for Redis to connect before listening. `/health` returns `503` with the failing service named, which hosting platforms can act on, and the Redis client reconnects on its own.

## 6. Integration tests use real services

`health.integration.test.ts` talks to the PostgreSQL and Redis from Docker Compose locally and to service containers in CI. It is skipped when `DATABASE_URL` or `REDIS_URL` is unset, so `npm test` still works without Docker.

## 7. Dependencies pinned exactly

All versions are exact (`npm install -E`) so CI and local installs match. The `esbuild` postinstall script is denied: it only verifies the platform binary, which npm already installs as an optional dependency.
