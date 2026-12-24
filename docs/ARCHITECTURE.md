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

| Endpoint                  | Does                                                                                                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/auth/register` | Creates a user (email lower-cased, Argon2id hash), starts a session. `409` if taken.                                                                               |
| `POST /api/auth/login`    | Starts a session. Same `401` for a wrong password and an unknown email.                                                                                            |
| `POST /api/auth/refresh`  | Swaps the refresh token for a new one and a new access token.                                                                                                      |
| `POST /api/auth/logout`   | Revokes the refresh token and clears both cookies.                                                                                                                 |
| `GET /api/me`             | Current user. Any route can require sign-in with the `requireAuth` middleware.                                                                                     |
| `DELETE /api/me`          | Deletes the account after checking `{ password }`: sessions and attempts cascade, the leaderboard entry is removed and the new top is pushed. Clears both cookies. |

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

### Quizzes and scoring

| Endpoint                        | Does                                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `GET /api/categories`           | Open Trivia DB categories, sorted by name. Public.                                                       |
| `POST /api/attempts`            | Starts a 10-question attempt for `{ categoryId, difficulty }` (either may be `null` for any). `201`.     |
| `GET /api/attempts/:id`         | The caller's own attempt. Correct answers are included only once it is finished. `404` for anyone else.  |
| `POST /api/attempts/:id/finish` | Takes `{ answers }`, one choice or `null` per question, scores them and returns the review. `409` twice. |
| `GET /api/me/attempts?page=`    | The caller's attempts, newest first, 10 per page.                                                        |

Starting an attempt copies its questions into `attempt_questions` with the choices already shuffled, so the attempt can be resumed and scored later without calling the trivia API again. Finishing runs in one transaction: the attempt moves from `in_progress` to `finished` with a conditional update, so two concurrent submissions cannot both score it. Points per correct answer are 1 for easy, 2 for medium and 3 for hard questions.

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant T as Open Trivia DB
  participant P as PostgreSQL
  B->>A: POST /api/attempts
  A->>T: questions (only on a cache miss)
  A->>P: insert attempt + 10 questions with shuffled choices
  A-->>B: questions and choices, no answers
  B->>A: POST /api/attempts/:id/finish (chosen answers)
  A->>P: mark finished, store score and each answer
  A-->>B: score + review with correct answers
```

The API keeps up to 50 questions per category and difficulty in memory for 24 hours and samples 10 per attempt. The trivia API allows one request per 5 seconds per IP; when it says it is busy the API returns `503` with `Retry-After: 5`, and `422` when a category has too few questions at that difficulty. Starting attempts is rate-limited to 30 per 10 minutes per IP.

Each question has a 30 s clock; the first pick swaps it for a 15 s lock-in (changing the answer does not reset it). When a clock runs out the client moves to the next question, or submits after the last one. The clocks are client-side only.

The client keeps the in-progress attempt and chosen answers in Redux, so the play page survives navigation inside the app; after a reload, the attempt page (linked from History) offers to resume it.

### Leaderboard

| Endpoint               | Does                                                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `GET /api/leaderboard` | Top 10 by total points with display names, plus `me` (`rank`, `points`) for a signed-in caller. `503` if Redis fails. |

When an attempt finishes, the API sums that player's points from PostgreSQL and writes the total to the `leaderboard:global` sorted set, then emits `leaderboard:update` with the new top 10 over Socket.IO. Clients refetch on the event so their own rank stays right. If the set is empty (new Redis, flushed cache) the next read rebuilds it from PostgreSQL with one `GROUP BY`. A Redis failure while recording is logged and does not fail the finish request.

The play page (`/` when signed in) shows the setup form next to the leaderboard. Signed-out visitors get the landing page at `/`.

## Planned

- Profile page.
