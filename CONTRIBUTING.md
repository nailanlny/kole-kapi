# Contributing to Kole-Kapi

Thank you for helping. Kole-Kapi is a tool that each team adopts and runs on its own network, so changes should keep it simple to install and safe to run.

## Before you start

- **Bugs and ideas:** open a GitHub issue first, so we can agree on the approach.
- **Scope:** the MVP is described in the [backlog](Phase_01/backlog-01.md). Ideas outside it are welcome as proposals, but they are not added to the MVP by default.
- **Security problems:** do not open an issue. Follow [SECURITY.md](SECURITY.md).

## Development setup

You need Node.js 24 or newer. Tests use an in-memory PostgreSQL (PGlite), so you do not need a database to run them.

```bash
npm install
npm test
npm run typecheck
npm run build
```

To run the app, point `DATABASE_URL` at a PostgreSQL 14+ database and run `npm run dev`. Create a first Admin with `npm run create-admin -- --email you@example.test --name "Your Name"`.

## Where things live

| Folder | What it holds |
| --- | --- |
| `src/domain/` | Rules with no database: access policy, Postman validation, secret clearing, input checks. |
| `src/server/` | Server logic on PostgreSQL: sign-in, sessions, projects, collections, activity log. Every operation checks access. |
| `src/app/` | Next.js pages and server actions. They call `src/server/` and contain no access rules of their own. |
| `migrations/` | SQL migrations, applied in name order on first use. Never edit a migration that has been released; add a new one. |
| `tests/` | Node test runner tests. Database tests run on PGlite. |

## Pull requests

- Keep each pull request to one coherent change, with tests for new behaviour.
- `npm test`, `npm run typecheck` and `npm run build` must pass.
- Write user-facing text in plain English that non-technical readers can follow.
- Never include real API collections, tokens, internal hostnames or personal data in code, tests or screenshots. Use `example.test` addresses and made-up values.

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE).
