# Architecture

Quizify v2 moves everything that decides a score to the server. The browser starts and finishes quiz attempts over REST and only ever sends the answers a player chose; it never sees correct answers or writes points.

```mermaid
flowchart LR
  B[Browser<br/>React + Vite] -- REST /api --> A[API<br/>Express + TypeScript]
  A -- Socket.IO leaderboard:update --> B
  A -- attempts, users, scores --> P[(PostgreSQL)]
  A -- leaderboard:global sorted set --> R[(Redis)]
  A -- fetch + cache questions --> O[Open Trivia DB]
```

## Components

| Component         | Responsibility                                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `apps/web`        | React 18 client. In development Vite proxies `/api`, `/health` and `/socket.io` to the API so cookies stay same-origin. |
| `apps/api`        | Express 5 REST API and Socket.IO server. Owns auth, question caching, scoring and the leaderboard.                      |
| `packages/shared` | TypeScript types shared by both apps. Type-only, so it has no build step.                                               |
| PostgreSQL        | Source of truth for users, attempts and attempt questions.                                                              |
| Redis             | `leaderboard:global` sorted set (member `userId`, score total points). Can be rebuilt from PostgreSQL.                  |

## Built so far

- `GET /health` checks PostgreSQL (`SELECT 1`) and Redis (`PING`) in parallel with a 2 s timeout each. It returns `200` with `status: "ok"` when both answer, otherwise `503` with `status: "degraded"` and the failing service marked `down`.
- The API starts even if Redis or PostgreSQL is unreachable, so `/health` can report the problem instead of the process crashing.

## Planned

Data model, API surface and the scoring flow are described in the project brief and will be documented here as each part lands.
