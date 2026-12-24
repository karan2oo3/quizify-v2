# Quizify v2

npm workspaces monorepo: `apps/api` (Express 5 + Socket.IO), `apps/web` (React 18 + Vite), `packages/shared` (type-only).

## Commands (run from the repo root)

| Task                       | Command                                                         |
| -------------------------- | --------------------------------------------------------------- |
| Start Postgres + Redis     | `docker compose up -d --wait`                                   |
| Apply migrations           | `npm run db:deploy -w apps/api`                                 |
| New migration after schema | `npm run db:migrate -w apps/api -- --name <change>`             |
| Dev (API :4000, web :5173) | `npm run dev`                                                   |
| Lint + format check        | `npm run lint` (fix formatting with `npm run format`)           |
| Typecheck                  | `npm run typecheck`                                             |
| Tests                      | `npm test` (integration tests need Docker services and `.env`)  |
| Build                      | `npm run build`                                                 |
| End-to-end (Playwright)    | `npm run e2e -w apps/web` (set `E2E_BASE_URL` to test a deploy) |

Run lint, typecheck, test and build before calling any task done.

## Conventions

- ESM everywhere. Relative imports in `apps/api` use `.js` extensions (NodeNext).
- Import from `@quizify/shared` with `import type` only.
- Exact dependency versions (`npm install -E`).
- Prisma client is generated into `apps/api/src/generated` (gitignored) by `npm install` and `db:migrate`; import it from `generated/prisma/client.js`.
- TypeScript stays on 6.0.x until `typescript-eslint` supports 7 (see `docs/DECISIONS.md`).
- Commits: small, imperative, Conventional Commit prefixes; real dates only.
- Work on short branches and open PRs into `main`.
- No secrets in git; add new env vars to `.env.example`.

## Context

- `docs/ARCHITECTURE.md` and `docs/DECISIONS.md` are the public design notes. Update them when a change affects either.
- `docs/BRIEF.md` is a private, gitignored project brief that may exist locally. Never commit it or copy its contents into tracked files.
