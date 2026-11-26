# Progress

## Phase 1 – Audit & plan: done

## Phase 2 – Foundation: done (see below)

Delivered: pnpm workspace; Docker Postgres (dev + test DBs); Prisma schema + migration `foundation` (users, user_preferences, sessions, idempotency_keys); Express API with standard errors, request ids, redacted logging, helmet, Zod validation, Argon2id auth, hashed server-side sessions, CSRF, rate limiting, setup-once flow, settings/profile/password/sessions endpoints, idempotency helper; React app with design tokens (light + dark), shared UI kit (Button, Field/Input/Select, Alert, Card, Skeleton, PageHeader/EmptyState/ErrorState), responsive app shell (sidebar ≥768px, drawer below), login/setup/settings pages.
Tests: 26 API integration tests (auth, sessions, CSRF, ownership, rate limit, settings, idempotency) + 7 web tests.

Not verified yet: layout at mobile/tablet/desktop widths and keyboard/focus behaviour in a real browser (needs Playwright/browser approval).
Known gaps: no password-reset flow (deferred, needs email); no session cleanup job yet (Phase 5 scheduler); account deletion/export in Phase 6.

## Next: Phase 3 – Planning (projects, tasks + recurrence, calendar, goals, habits)
