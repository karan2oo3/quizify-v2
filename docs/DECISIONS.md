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

## 8. Prisma 7.10, not the 8.0 release candidate

npm's `latest` tag for the `prisma` CLI points at an 8.0 release candidate while `@prisma/client` is on 7.10. Both are pinned to 7.10.1. Prisma 7 talks to PostgreSQL through the `pg` driver (`@prisma/adapter-pg`), so the health check and Prisma share one driver.

The Prisma CLI's own install scripts are denied in `allowScripts`; it downloads its migration engine on first use instead. `effect`, which the CLI uses to read `prisma.config.ts`, is overridden to 3.22.6 to clear a ReDoS advisory in the version Prisma pins.

## 9. Argon2id from `node:crypto`

Node 26 ships Argon2id, so passwords need no native add-on. Parameters are OWASP's minimum (19 MiB, 2 passes, 1 lane) and stored in the hash string, so they can be raised later without breaking old hashes. An unknown email is checked against a dummy hash, so login timing does not reveal which emails have accounts.

## 10. Short JWT plus a stored, rotating refresh token

The access token is a stateless 15-minute JWT, so protected routes need no database read. The refresh token is random, stored only as a hash, and replaced on every use. A refresh token that was already replaced coming back means a copy leaked, so every session for that user is revoked. Logout revokes the token for real, which a JWT-only design cannot do.

## 11. Cookies, not `Authorization` headers

Tokens live in httpOnly cookies so page scripts, including injected ones, cannot read them. CSRF is handled by `SameSite=Lax` plus requiring `application/json` on every non-GET request, which a cross-site form cannot send. This assumes the client and API share a site: Vite proxies `/api` in development, and the deployed client will need the same (a host rewrite) rather than calling a different domain.

## 12. React Router 7, not 8

React Router 8 requires React 19. The client stays on React 18 for now, so it uses React Router 7.18 in declarative mode (`<BrowserRouter>` and `<Routes>`), which needs no framework build plugin.

## 13. Copy questions into each attempt

An attempt stores its own questions, shuffled choices and correct answers instead of referencing a shared question table. Scoring never depends on the trivia API or a cache still having the question, and a finished attempt's review stays the same forever. The cost is some duplicated text per attempt, which is small at 10 questions.

## 14. In-memory question pool per category and difficulty

The Open Trivia DB allows one request per 5 seconds per IP, too slow to call on every quiz start. The API fetches up to 50 questions per category and difficulty once and serves random samples of 10 from it for 24 hours. The cache lives in process memory because there is one API instance; it should move to Redis when there is more than one.

## 15. Leaderboard stores totals recomputed from PostgreSQL

On each finished attempt the API writes the player's full total (`SUM(score)` from PostgreSQL) with `ZADD`, not `ZINCRBY`. A retried or duplicated write cannot double-count, and an empty set can be rebuilt from the database at any time, so Redis is a cache, not a source of truth. The cost is one aggregate query per finish, which is cheap with the index on `user_id`.

## 16. Question timers in the client only

The 30 s answer clock and 15 s lock-in run in the browser. The server already refuses to reveal answers before finishing, so a player who bypasses the timer only gains thinking time. Enforcing it server-side would need per-question timestamps and a grace period for latency; worth doing if the leaderboard ever carries stakes.
