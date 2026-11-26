# Projects + Tasks (with recurrence) — design

Status: awaiting approval. Source: LifeOS PRD §6.2, §9.3, §12; `docs/rules.md`; `docs/api.md`.

## Intent

Let the owner capture, plan and finish everyday work. Projects group tasks; tasks carry priority, dates, estimates and optional recurrence. This is the first vertical slice of Phase 3 (Planning). Calendar, goals and habits follow separately.

## Goals

- Projects CRUD (status active/paused/completed/archived, optional start/target date).
- Tasks CRUD with status `todo | in_progress | completed | cancelled`, priority `low | medium | high | urgent`, category, optional project, due_at, scheduled start/end, estimated/actual minutes, notes.
- Complete / reopen / cancel / reschedule; reopen clears `completed_at`; cancelled never counts as completed.
- Overdue is derived (open and `due_at` < now), never stored.
- Filter/sort by status, priority, date, project, category, text search; cursor pagination; allow-listed sort fields.
- Recurring tasks, duplicate-safe, with the three edit scopes.
- Soft delete with restore; confirmation before delete.
- Web: Projects and Tasks pages, quick-add, loading/empty/error states; nav entries added only as routes ship.

## Non-goals

Calendar views, goal links (`goal_id` column is added when goals ship), time-tracking entries (only the `actual_minutes` field now), reminder delivery (Phase 5 scheduler), full RRULE support, subtasks, attachments.

## Anti-goals

Dashboard and task list ever disagreeing; duplicate occurrences on refresh/retry; silently auto-completing or auto-cancelling anything; floats or fake data.

## Constraints

- Follow existing conventions: `{data, meta}` / error envelope, Zod schemas in `@lifeos/shared` used by both API and web, `userId` in every WHERE, other owners' records are 404, `Idempotency-Key` on creates, CSRF on mutations, metadata-only logging.
- Timestamps `timestamptz` UTC; recurring items store local wall time + IANA zone (default `Asia/Dhaka`).
- Environment: `pnpm` is not installed and Docker access is denied on this machine, so migrations and tests cannot run until fixed. No browser use, no sub-agents.

## Approaches considered

- **A. Series + real task rows in a rolling window (chosen).** `task_series` holds the rule; real `tasks` rows are generated ~60 days ahead with unique `(series_id, occurrence_date)`. All lists, reports and reminders work on ordinary rows, so the dashboard and list cannot diverge.
- B. Virtual occurrences materialised on touch: fewer rows, but every list/report/reminder must merge computed and stored items.
- C. Spawn next task on completion: simplest, but cannot show future occurrences and handles missed ones poorly.

## Design

**Data (Prisma migration `planning_tasks`)**

- `projects(id, user_id, name, description, status, start_date, target_date, archived_at, created_at, updated_at)`.
- `categories(id, user_id, name)` unique `(user_id, lower(name))`. (My call: a small table so tasks pick from user-defined categories as the PRD asks.)
- `task_series(id, user_id, rule jsonb, timezone, local_time, start_date, end_date, template jsonb, generated_through date)`.
- `tasks(id, user_id, title, description, status, priority, category_id, project_id, due_at, scheduled_start_at, scheduled_end_at, estimated_minutes, actual_minutes, notes, completed_at, series_id, occurrence_date, detached bool, deleted_at, created_at, updated_at)`; unique `(series_id, occurrence_date)` where both non-null. Checks: end ≥ start; completed_at set iff status = completed.
- Project/category/series FKs enforce same-owner via composite checks in the service layer plus tests.

**Recurrence rule (Zod, discriminated union)**: `daily`, `every_n_days`, `weekdays[]`, `monthly_day` (day clamps to month end), each with optional `until` date or `count`. Anything else is rejected with a field error. A small in-repo generator (date-fns + tz utils) expands the rule in the series zone to occurrence dates; due time = local_time in that zone, converted to UTC (DST-safe).

**Generation**: `ensureHorizon(series, today+60d)` inserts missing occurrences with `ON CONFLICT DO NOTHING` inside a transaction; runs on series create/edit and when tasks are listed; the Phase 5 scheduler will call the same function. Never generates past `until`/`count`.

**Edit scopes** (`PATCH /tasks/:id?scope=this|future|series`): _this_ edits the row and sets `detached`; _future_ sets the old series `end_date` to the day before, creates a new series from this occurrence, and moves/regenerates untouched future rows; _series_ updates the template and regenerates untouched (non-detached, open) future rows. Completed/cancelled/detached rows are never overwritten. Delete honours the same scopes.

**API** (`/api/v1`): `projects` GET/POST/GET:id/PATCH/DELETE(+restore via `POST /:id/restore`); `tasks` same, plus `POST /tasks/:id/complete|reopen|cancel`; `categories` GET/POST/PATCH/DELETE. Lists: `?limit&cursor&status&priority&projectId&categoryId&dueFrom&dueTo&overdue&q&sort`. Creates accept `Idempotency-Key`.

**Web**: `/projects`, `/tasks` pages using existing UI kit (Button, Field, Input, Select, Alert, Card, PageHeader, EmptyState, ErrorState). Task form as a dialog/drawer with a recurrence section and an edit-scope prompt; overdue shown with text and icon, not colour alone; delete confirmation with undo/restore; forms keep input on failure.

**Tests** (encode `docs/rules.md`): status transitions (complete/reopen/cancel), derived overdue, ownership/404 across users, cross-owner project linking rejected, idempotent create, generation idempotency (repeat/concurrent calls), DST and month-end cases, each edit scope, soft delete/restore, filters/pagination, plus web tests for form validation and state rendering.

## Left to the builder

Exact column types/indexes, rule JSON field names, pagination cursor encoding, component layout details, copy.

## My calls to check

60-day window; categories as a table; restricted rule set (no full RRULE); soft delete for tasks and projects; completing a recurring occurrence never touches siblings.
