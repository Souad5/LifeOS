# Progress

## Phase 1 – Audit & plan: done

## Phase 2 – Foundation: done (see below)

Delivered: pnpm workspace; Docker Postgres (dev + test DBs); Prisma schema + migration `foundation` (users, user_preferences, sessions, idempotency_keys); Express API with standard errors, request ids, redacted logging, helmet, Zod validation, Argon2id auth, hashed server-side sessions, CSRF, rate limiting, setup-once flow, settings/profile/password/sessions endpoints, idempotency helper; React app with design tokens (light + dark), shared UI kit (Button, Field/Input/Select, Alert, Card, Skeleton, PageHeader/EmptyState/ErrorState), responsive app shell (sidebar ≥768px, drawer below), login/setup/settings pages.
Tests: 26 API integration tests (auth, sessions, CSRF, ownership, rate limit, settings, idempotency) + 7 web tests.

Not verified yet: layout at mobile/tablet/desktop widths and keyboard/focus behaviour in a real browser (needs Playwright/browser approval).
Known gaps: no password-reset flow (deferred, needs email); no session cleanup job yet (Phase 5 scheduler); account deletion/export in Phase 6.

## Phase 3 – Planning, slice 1: projects + tasks (done)

Delivered: categories, projects (soft delete), tasks (status flow, derived overdue, filters, cursor pagination, soft delete/restore), recurring series with idempotent 60-day generation and this/future/series scopes; Tasks and Projects pages. Tests: 93 API (incl. 9 recurrence, 22 series, 5 schema), 9 shared, 14 web.

Not verified yet: the web pages against the live API in a real browser (layout, keyboard/focus). The web form offers all four rule kinds but not `until`/`count` or custom weekday selection.
Known gaps: no scheduler for generation yet (it runs on list/create/edit; Phase 5 scheduler will call `ensureHorizon`); web lists show the first 100 tasks only (no "load more" yet); no project/category management beyond create/delete in the UI.

## Next: Phase 3 – remaining: calendar, goals, habits
