# Quizify v2

A quiz app where the server, not the browser, scores every answer and ranks players on a live leaderboard. TypeScript rebuild of [Quizify v1](https://github.com/karan2oo3/quizify).

**Live:** https://quizify-v2.vercel.app (the API is on a free plan and sleeps when idle, so the first request can take up to a minute)

**Status:** in development. Accounts, quizzes and the leaderboard work end to end: sign up, play a timed 10-question quiz, see your score, check your answers, and climb a live leaderboard.

![A round of Quizify: the play page with the live leaderboard, ten timed questions, an 8 out of 10 results page with right, wrong and skipped answers, a switch to the Midnight theme, and the player now third on the leaderboard](docs/demo.gif)

<sub>Recorded against a local demo database with demo players. The round was played with its answers known, to show every result state.</sub>

## Features

Built:

- Email and password accounts: Argon2id password hashes, a short-lived JWT and a rotating refresh token, both in httpOnly cookies
- Sign-up, log-in and account pages; signed-out visitors are sent to log in, and expired access tokens are refreshed without logging you out
- Account deletion, confirmed with the password: removes the account, its quiz history and its leaderboard place
- Quizzes by category and difficulty from the Open Trivia Database, cached by the API
- Server-side scoring: the client only sends chosen answers and sees correct answers only after finishing
- Timed questions: 30 seconds to answer; once you pick, the answer locks in after 15 seconds unless you move on first
- Play page with the setup form next to a live leaderboard (total points, pushed over Socket.IO when anyone finishes)
- Results page with score, accuracy, points, leaderboard rank, best streak and a per-difficulty breakdown; the full question review folds away under "Check your answers"
- Paginated attempt history
- Keyboard play: A–D or 1–4 picks an answer, Enter moves to the next question
- Five themes: Dark, Light, Midnight, High contrast, or match the system setting. Every palette is unit-tested against WCAG AA contrast
- Motion that explains changes: leaderboard rows slide to their new rank and points roll on a live update, result ticks draw in, and a new theme spreads out from the picker. All of it is off when the system asks for reduced motion (see [docs/MOTION.md](docs/MOTION.md))

Planned (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)):

- Profile page

## Stack

| Layer   | Choice                                                           |
| ------- | ---------------------------------------------------------------- |
| Client  | React 18, TypeScript, Vite, React Router 7, Redux Toolkit        |
| API     | Node.js, TypeScript, Express 5, Socket.IO                        |
| Data    | PostgreSQL with Prisma 7, Redis                                  |
| Tests   | Vitest, Supertest, Playwright                                    |
| Tooling | npm workspaces, ESLint, Prettier, Docker Compose, GitHub Actions |

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and the decision log in [docs/DECISIONS.md](docs/DECISIONS.md).

## Run locally

Requires Node.js 26 and Docker.

```powershell
Copy-Item .env.example .env
docker compose up -d --wait
npm install
npm run db:deploy -w apps/api
npm run dev
```

- API: http://localhost:4000/health
- Client: http://localhost:5173 (sign up at `/register`)

## Deploy

- **API:** Render web service from [`render.yaml`](render.yaml). Migrations run on start. Set `DATABASE_URL` (Neon), `REDIS_URL` (Upstash, `rediss://`) and `CLIENT_ORIGIN` (the Vercel URL) in the dashboard.
- **Web:** Vercel project with root directory `apps/web`. [`apps/web/vercel.json`](apps/web/vercel.json) proxies `/api` and `/health` to Render, so auth cookies stay first-party. Set `VITE_SOCKET_URL` to the Render URL; Socket.IO connects there directly because the proxy cannot carry WebSockets.
- The free Render plan sleeps after 15 minutes idle, so the first request after a pause can take up to a minute.

## Tests

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

`npm test` runs the tests in every workspace.

- **API:** unit tests for config, passwords, tokens, scoring and the trivia client, plus integration tests against the real PostgreSQL and Redis from Docker Compose. Those cover `/health`, the full account flow (register, log in, refresh-token rotation and reuse, log out), quizzes (correct answers never sent early, server-side scoring, one submission only, private attempts, paginated history) and the leaderboard (ranking, Socket.IO push, rebuild). Integration tests are skipped when `DATABASE_URL` is not set.
- **Web:** component tests for auth, the quiz flow and results, plus the theme palettes' contrast and the motion helpers.

- **End to end:** Playwright drives a real browser through sign-up, a full round, the results and answer review, history and account deletion, and checks a leaderboard change reaches a second player live over Socket.IO. Every test makes throwaway accounts and deletes them.

```powershell
npx playwright install chromium                                  # once
npm run e2e -w apps/web                                          # starts the local dev stack
$env:E2E_BASE_URL = 'https://quizify-v2.vercel.app'; npm run e2e -w apps/web   # the deployed build
```

CI runs all of the above (end-to-end against the local stack) on every push and pull request. Its end-to-end run sets `QUESTION_BANK=fixed`, so the API serves built-in questions and an Open Trivia DB outage cannot fail it. The API refuses that setting in production.

## Measurements

Measured on the deployed build on 2026-12-25 with [`scripts/measure.mjs`](scripts/measure.mjs) (`node scripts/measure.mjs`), from one home internet connection. Latency includes that connection's round trip, so expect different absolute numbers from elsewhere.

| What                                                                            | Result                                                     |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| First request to a sleeping API (Render free plan)                              | 29.0 s                                                     |
| `GET /health` through Vercel, 50 sequential                                     | p50 191 ms, p95 568 ms                                     |
| `GET /health` straight to Render, 50 sequential                                 | p50 177 ms, p95 290 ms                                     |
| `GET /api/leaderboard` through Vercel, 50 sequential                            | p50 195 ms, p95 341 ms                                     |
| Finishing a quiz, request to response, 10 rounds                                | p50 222 ms, p95 600 ms                                     |
| Finishing a quiz, request to the Socket.IO leaderboard push arriving, 10 rounds | p50 325 ms, p95 704 ms                                     |
| 10 concurrent clients reading the leaderboard for 20 s                          | 995 requests, 49.8 req/s, p50 188 ms, p95 262 ms, 0 errors |

The load test shows latency holding steady at 10 concurrent clients. It doesn't find the API's limit: throughput there is capped by the clients waiting on round trips, not by the server.

## Known limitations

- Login rate limiting is kept in memory, so it is per API instance.
- The question pool cache is in memory, so each API instance fetches its own from the Open Trivia Database.
- Question timers run in the browser. The server does not check how long an answer took.
- The API runs on Render's free plan, which sleeps after 15 minutes idle; the first request after that waits for it to wake (29 s when measured). The app says so after 3 s instead of showing a blank page.
- End-to-end tests run in Chromium only; Firefox and Safari are untested.

## License

[MIT](LICENSE)
