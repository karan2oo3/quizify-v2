# Quizify v2

A quiz app where the server, not the browser, scores every answer and ranks players on a live leaderboard. TypeScript rebuild of [Quizify v1](https://github.com/karan2oo3/quizify).

**Status:** in development. Only the project scaffold and health check exist so far. No live deployment yet.

## Features

Planned (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)):

- Email and password accounts with JWTs in httpOnly cookies
- Quizzes by category and difficulty from the Open Trivia Database, cached by the API
- Server-side scoring: the client only sends chosen answers
- Live leaderboard backed by a Redis sorted set and pushed over Socket.IO
- Paginated attempt history, profile page, light and dark theme

## Stack

| Layer   | Choice                                                           |
| ------- | ---------------------------------------------------------------- |
| Client  | React 18, TypeScript, Vite                                       |
| API     | Node.js, TypeScript, Express 5, Socket.IO                        |
| Data    | PostgreSQL, Redis                                                |
| Tests   | Vitest, Supertest                                                |
| Tooling | npm workspaces, ESLint, Prettier, Docker Compose, GitHub Actions |

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and the decision log in [docs/DECISIONS.md](docs/DECISIONS.md).

## Run locally

Requires Node.js 26 and Docker.

```powershell
Copy-Item .env.example .env
docker compose up -d
npm install
npm run dev
```

- API: http://localhost:4000/health
- Client: http://localhost:5173

## Tests

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

`npm test` runs unit tests in every workspace. The API's integration test checks `/health` against the real PostgreSQL and Redis from Docker Compose; it is skipped when `DATABASE_URL` is not set. CI runs all of the above on every push and pull request.

## Measurements

None yet. Latency and load numbers will be added here only once measured on the deployed build, with the method.

## Known limitations

Everything beyond the health check is still to be built.

## License

[MIT](LICENSE)
