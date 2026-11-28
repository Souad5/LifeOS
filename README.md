# LifeOS

Private, single-user personal management app (tasks, calendar, finance, goals, habits, wellness, journal, reminders, reports).
Defaults: English UI, BDT (৳), `Asia/Dhaka`.

## Stack

React + Vite + Tailwind (apps/web) · Express + Prisma + PostgreSQL (apps/api) · shared Zod contracts (packages/shared).

## Run locally

```bash
pnpm install
cp .env.example .env        # then set SESSION_SECRET to a long random string
pnpm db:up                  # PostgreSQL 16 in Docker (port 5433; also creates lifeos_test)
pnpm db:deploy              # apply migrations to the dev database
DATABASE_URL=$TEST_DATABASE_URL pnpm db:deploy   # apply migrations to the test database
pnpm dev:api                # http://localhost:4000
pnpm dev:web                # http://localhost:5173 (proxies /api)
```

Open the web app: the first visit shows the one-time owner setup page.

## Using Sk-Life on an iPhone

Open the site in **Safari**, tap Share, then **Add to Home Screen**. It opens full screen with its own icon, a bottom tab bar, and an offline page. Icons are drawn by `apps/web/scripts/make-icons.py` (needs Pillow).

## Database on Neon

`.env.local` (gitignored) overrides `.env`. For Neon, set `DATABASE_URL` to the pooled URL (host with `-pooler`) and `DIRECT_DATABASE_URL` to the same address without `-pooler`, then:

```bash
pnpm db:deploy   # apply migrations over the direct URL
pnpm db:check    # reachable, all migrations applied, write test that rolls back
```

Never run `pnpm test` with a Neon `DATABASE_URL`/`TEST_DATABASE_URL`: tests truncate tables (they refuse any database not named `*_test`).

## Quality gates

```bash
pnpm typecheck && pnpm lint && pnpm test
```

API tests use the real `lifeos_test` database and refuse to run against anything not named `*_test`.

## Docs

- `docs/rules.md` – business rules (money, time, transfers, refunds, debts, goals, habits, reports)
- `docs/api.md` – API conventions (envelopes, errors, auth, CSRF, idempotency)
- `docs/PROGRESS.md` – phase status and what's next
