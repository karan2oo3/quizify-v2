# Quizify v2

A quiz app where the server, not the browser, scores every answer and ranks players on a live leaderboard. TypeScript rebuild of [Quizify v1](https://github.com/karan2oo3/quizify).

**Status:** in development. Accounts, quizzes and the leaderboard work end to end: sign up, play a timed 10-question quiz, see your score, check your answers, and climb a live leaderboard. No live deployment yet.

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
- Light and dark theme, following the system setting

Planned (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)):

- Profile page

## Stack

| Layer   | Choice                                                           |
| ------- | ---------------------------------------------------------------- |
| Client  | React 18, TypeScript, Vite, React Router 7, Redux Toolkit        |
| API     | Node.js, TypeScript, Express 5, Socket.IO                        |
| Data    | PostgreSQL with Prisma 7, Redis                                  |
| Tests   | Vitest, Supertest                                                |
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

`npm test` runs unit tests in every workspace. The API's integration tests run against the real PostgreSQL and Redis from Docker Compose: `/health`, and the full account flow (register, log in, refresh-token rotation and reuse, log out). They are skipped when `DATABASE_URL` is not set. CI runs all of the above on every push and pull request.

## Measurements

None yet. Latency and load numbers will be added here only once measured on the deployed build, with the method.

## Known limitations

- Login rate limiting is kept in memory, so it is per API instance.
- The question pool cache is in memory, so each API instance fetches its own from the Open Trivia Database.
- Question timers run in the browser. The server does not check how long an answer took.

## License

[MIT](LICENSE)
