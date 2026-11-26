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

## Phase 3 – Planning, slice 2: habits (done)

Delivered: habits (yes/no, quantity, duration; daily / chosen weekdays / every N days), one check-in per habit per local day with corrections, skip days, adherence and streaks per docs/rules.md (unscheduled and skipped days excluded, null instead of 0% when nothing was eligible), 30-day adherence, 7-day strip; Habits page with check-in, create and delete. Tests: 10 logic + 14 API + 8 web.

## Navigation + dashboard

Sidebar now follows the product map: Dashboard · Today & Calendar · Tasks & Projects · Goals & Milestones · Habits · Finance · Health & Wellness · Journal & Notes · Analytics & Reports · Notifications · Settings. Unbuilt sections show a "Soon" tag and an honest "Coming soon" page (no fake controls). Dashboard shows real data from tasks (due today, overdue) and habits (today); more widgets arrive with each module.

## Not built yet (PRD modules, in planned order)

1. Goals + milestones (Phase 3)  2. Calendar + events (Phase 3)  3. Finance: accounts, transactions, transfers, budgets, savings, debts (Phase 4)  4. Wellness, journal, reminders + scheduler, dashboard (Phase 5)  5. Weekly/monthly reports, data export, backup/restore, accessibility and responsive audit (Phase 6).
