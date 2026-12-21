# Quizify v2

A quiz app where the server, not the browser, scores every answer and ranks players on a live leaderboard. TypeScript rebuild of [Quizify v1](https://github.com/karan2oo3/quizify).

**Status:** in development. Accounts work end to end: sign-up, log-in and account pages in the client, backed by the API. Quizzes, scoring and the leaderboard are next. No live deployment yet.

## Features

Built:

- Email and password accounts: Argon2id password hashes, a short-lived JWT and a rotating refresh token, both in httpOnly cookies
- Sign-up, log-in and account pages; signed-out visitors are sent to log in, and expired access tokens are refreshed without logging you out

Planned (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)):

- Quizzes by category and difficulty from the Open Trivia Database, cached by the API
- Server-side scoring: the client only sends chosen answers
- Live leaderboard backed by a Redis sorted set and pushed over Socket.IO
- Paginated attempt history, profile page, light and dark theme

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
- Quizzes, scoring, the leaderboard and the client screens are still to be built.

## License

[MIT](LICENSE)
