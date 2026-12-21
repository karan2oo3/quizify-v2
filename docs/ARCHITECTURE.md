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
| PostgreSQL        | Source of truth for users, sessions, attempts and attempt questions. Schema and migrations in `apps/api/prisma`.        |
| Redis             | `leaderboard:global` sorted set (member `userId`, score total points). Can be rebuilt from PostgreSQL.                  |

## Built so far

- `GET /health` checks PostgreSQL (`SELECT 1`) and Redis (`PING`) in parallel with a 2 s timeout each. It returns `200` with `status: "ok"` when both answer, otherwise `503` with `status: "degraded"` and the failing service marked `down`.
- The API starts even if Redis or PostgreSQL is unreachable, so `/health` can report the problem instead of the process crashing.

### Accounts

| Endpoint                  | Does                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------ |
| `POST /api/auth/register` | Creates a user (email lower-cased, Argon2id hash), starts a session. `409` if taken. |
| `POST /api/auth/login`    | Starts a session. Same `401` for a wrong password and an unknown email.              |
| `POST /api/auth/refresh`  | Swaps the refresh token for a new one and a new access token.                        |
| `POST /api/auth/logout`   | Revokes the refresh token and clears both cookies.                                   |
| `GET /api/me`             | Current user. Any route can require sign-in with the `requireAuth` middleware.       |

Two httpOnly, `SameSite=Lax` cookies (`Secure` in production):

- `qz_access`: HS256 JWT, 15 minutes, sent everywhere. Checked without a database read.
- `qz_refresh`: 32 random bytes, 30 days, sent only to `/api/auth`. Only its SHA-256 is stored, one `sessions` row per token.

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant P as PostgreSQL
  B->>A: POST /api/auth/refresh (qz_refresh)
  A->>P: find session by token hash
  alt session revoked already (token reused)
    A->>P: revoke every session of that user
    A-->>B: 401, cookies cleared
  else valid
    A->>P: revoke it (only if still unrevoked), insert new session
    A-->>B: 200, new qz_access + qz_refresh
  end
```

In the client, `apps/web/src/api.ts` sends every request. When one gets `401`, it calls `/api/auth/refresh` once (shared by requests that fail together) and retries, so a visitor is only logged out when the refresh token is gone. Redux Toolkit holds the signed-in user; `RequireAuth` sends signed-out visitors to `/login` and back afterwards.

Register and login are rate-limited per IP (20 requests per 10 minutes). Every non-GET request to `/api` must be `application/json`.

## Planned

Data model, API surface and the scoring flow are described in the project brief and will be documented here as each part lands.
