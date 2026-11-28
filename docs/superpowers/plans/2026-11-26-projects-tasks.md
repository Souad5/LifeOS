# Projects + Tasks (with recurrence) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship projects, categories and tasks (status flow, filters, soft delete, duplicate-safe recurring series with three edit scopes) end to end: DB, API, tests, web UI.

**Architecture:** New Prisma models; one API module per resource under `apps/api/src/modules/{categories,projects,tasks}`; Zod contracts in `@lifeos/shared`; recurring tasks are a `task_series` row plus real `tasks` rows generated ~60 days ahead by an idempotent `ensureHorizon`. Web adds `/projects` and `/tasks` pages on the existing UI kit.

**Tech Stack:** Express, Prisma/PostgreSQL, Zod, Vitest + supertest, React + Vite + Tailwind, `date-fns@^4` + `@date-fns/tz` (new, API only).

**Spec:** `docs/superpowers/specs/2026-11-26-projects-tasks-design.md` (also `docs/rules.md`, `docs/api.md`, PRD §6.2/§9.3).

## Global Constraints

- Success `{ data, meta? }`; errors via `AppError` (`VALIDATION_ERROR` 400, `NOT_FOUND` 404, `CONFLICT` 409, `IDEMPOTENCY_KEY_REUSED` 422). Every mutation parses its body with a Zod schema from `@lifeos/shared` via `parseWith`.
- Every query includes `userId` in its WHERE; another owner's record is **404**, never 403.
- Creates accept `Idempotency-Key` through `runIdempotent` (`apps/api/src/lib/idempotency.ts`).
- Titles/names trimmed, 1–200 chars; descriptions/notes ≤ 5000 chars.
- Timestamps `timestamptz` UTC; recurring items store `local_time` (HH:mm) + IANA zone, default `Asia/Dhaka`.
- Overdue is derived (open = `todo|in_progress`, `due_at` < now, not deleted), never stored. Cancelled never counts as completed. Reopen clears `completed_at`.
- Cursor pagination `?limit&cursor`, default 50, max 100; sort only on allow-listed fields.
- Recurrence rule kinds only: `daily`, `every_n_days`, `weekdays`, `monthly_day`; optional `until` (date) **or** `count`. Window = 60 days.
- No browser automation, no sub-agents inside tasks beyond the executing skill's own. Env note: `pnpm`/Docker may be unavailable; if so, stop at the first "run" step and report rather than skipping tests.

## Review Focus

1. Recurring 09:00 `Asia/Dhaka` vs. a DST zone (e.g. `Europe/London` across the March change) and a `monthly_day: 31` rule in February → due times keep wall-clock time; day clamps to month end. (Task 4)
2. Two simultaneous list/generate calls for the same series → exactly one row per occurrence date. (Task 6)
3. PATCH a task with another owner's `projectId`/`categoryId`, or a deleted project → 404/400, never links. (Task 5)
4. Whitespace-only titles, `dueAt` earlier than `scheduledStartAt` is allowed but `scheduledEndAt` ≤ `scheduledStartAt` is rejected; `limit=100000` is clamped/rejected. (Tasks 1, 5)
5. Editing "this and future" on the first occurrence, and on an occurrence already completed/detached → no data loss, completed rows untouched. (Task 6)

---

### Task 1: Shared contracts

**Files:**

- Create: `packages/shared/src/planning.ts`; modify `packages/shared/src/index.ts` (export it)
- Test: `apps/api/test/planning-schemas.test.ts`

**Interfaces:**

- Produces (all Zod schemas + inferred types): `TASK_STATUSES`, `TASK_PRIORITIES`, `PROJECT_STATUSES`; `recurrenceRuleSchema` (`RecurrenceRule`); `createCategorySchema`/`updateCategorySchema`; `createProjectSchema`/`updateProjectSchema`; `createTaskSchema` (optional `recurrence: { rule, timezone?, localTime }`), `updateTaskSchema` (partial), `taskScopeSchema = z.enum(["this","future","series"])`, `listTasksQuerySchema`, `listProjectsQuerySchema`; response types `TaskDto`, `ProjectDto`, `CategoryDto` (ids as strings, instants as ISO strings, `overdue: boolean` on `TaskDto`).

- [ ] **Step 1: Write failing tests** in `planning-schemas.test.ts`: `"trims titles and rejects whitespace-only"`, `"rejects scheduledEndAt <= scheduledStartAt"`, `"accepts weekdays rule [1,3,5] with until"`, `"rejects rule with both until and count"`, `"rejects every_n_days n=0 and monthly_day 32"`, `"rejects unknown rule kind"`, `"clamps list limit: 101 is rejected, default 50"`.
- [ ] **Step 2: Run** `pnpm --filter @lifeos/api test -- planning-schemas` → FAIL (module missing).
- [ ] **Step 3: Implement** the schemas in `planning.ts` per Interfaces; `weekdays` are ints 0–6 (0=Sun), `localTime` matches `HH:mm`, timezone reuses `TIME_ZONES_VALIDATOR`.
- [ ] **Step 4: Run** same command → PASS; run `pnpm typecheck`.
- [ ] **Step 5: Commit** `feat(shared): planning contracts`.

### Task 2: Database schema + migration

**Files:**

- Modify: `apps/api/prisma/schema.prisma`, `apps/api/test/helpers.ts` (`resetDb` truncates new tables first)
- Create: migration `apps/api/prisma/migrations/<ts>_planning_tasks/` (via `pnpm db:migrate --name planning_tasks`)
- Test: `apps/api/test/planning-db.test.ts`

**Interfaces:**

- Produces Prisma models `Category`, `Project`, `TaskSeries`, `Task` (+ enums `TaskStatus`, `TaskPriority`, `ProjectStatus`) mapped to tables `categories`, `projects`, `task_series`, `tasks`, with columns exactly as in the spec "Data" section. `Task.seriesId`+`occurrenceDate` unique (`@@unique([seriesId, occurrenceDate])`); raw SQL in the migration adds CHECKs: `scheduled_end_at > scheduled_start_at` when both set, `(status = 'COMPLETED') = (completed_at IS NOT NULL)`, and unique index on `categories(user_id, lower(name))`.

- [ ] **Step 1: Write failing tests**: `"rejects completed task without completed_at"`, `"rejects duplicate (series_id, occurrence_date)"`, `"rejects case-insensitive duplicate category name per user"`, `"allows same category name for different users"`.
- [ ] **Step 2: Run** → FAIL (no tables).
- [ ] **Step 3: Add models and migration**; update `resetDb` TRUNCATE list with `"tasks","task_series","projects","categories"` before `"users"`; apply to test DB with `DATABASE_URL=$TEST_DATABASE_URL pnpm db:deploy`.
- [ ] **Step 4: Run** tests → PASS.
- [ ] **Step 5: Commit** `feat(api): planning schema migration`.

### Task 3: Categories and projects API

**Files:**

- Create: `apps/api/src/modules/categories/{routes,service}.ts`, `apps/api/src/modules/projects/{routes,service}.ts`
- Modify: `apps/api/src/app.ts` (mount `/categories`, `/projects`)
- Test: `apps/api/test/categories.test.ts`, `apps/api/test/projects.test.ts`

**Interfaces:**

- Consumes: Task 1 schemas, `runIdempotent`, `parseWith`, `asyncHandler`, `ok`, `notFound`, `requireAuth`.
- Produces service functions `createProject(db, userId, input): Promise<ProjectDto>`, `getProject(db, userId, id)`, `listProjects(db, userId, query)` (cursor-paged), `updateProject`, `softDeleteProject`, `restoreProject`; same shape for categories (hard delete allowed only when unused → else `CONFLICT`). Routes: `GET|POST /projects`, `GET|PATCH|DELETE /projects/:id`, `POST /projects/:id/restore`; `GET|POST /categories`, `PATCH|DELETE /categories/:id`.

- [ ] **Step 1: Write failing tests**: `"creates and lists own projects only"`, `"other owner's project is 404 on get/patch/delete/restore"`, `"create with same Idempotency-Key twice returns one project"`, `"soft-deleted project hidden from list, restorable"`, `"rejects target_date before start_date"`, `"duplicate category name is 409"`, `"deleting a category in use is 409"`, `"cursor pagination returns stable pages"`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** per Interfaces; ids returned as strings; list order `createdAt desc, id`.
- [ ] **Step 4: Run** → PASS; `pnpm typecheck && pnpm lint`.
- [ ] **Step 5: Commit** `feat(api): categories and projects`.

### Task 4: Recurrence expansion (pure)

**Files:**

- Create: `apps/api/src/modules/tasks/recurrence.ts`; add deps `date-fns@^4`, `@date-fns/tz` to `apps/api/package.json`
- Test: `apps/api/test/recurrence.test.ts`

**Interfaces:**

- Produces `expandOccurrences(opts: { rule: RecurrenceRule; startDate: string /*YYYY-MM-DD*/; fromDate: string; throughDate: string; alreadyGenerated?: number }): string[]` (ISO dates, ascending, honours `until`/`count` counting from `startDate`), and `occurrenceInstant(date: string, localTime: string, timezone: string): Date` (UTC instant of that wall time).

- [ ] **Step 1: Write failing tests**: `"daily yields every day inclusive"`, `"every_n_days anchors on startDate"`, `"weekdays [1,3,5] only Mon/Wed/Fri"`, `"monthly_day 31 clamps to Feb 28/29 and 30-day months"`, `"until is inclusive, count stops generation across calls"`, `"occurrenceInstant 09:00 Asia/Dhaka = 03:00Z"`, `"occurrenceInstant 09:00 Europe/London is 09:00Z before and 08:00Z after the March change"`, `"nonexistent local time (spring-forward gap) resolves to the next valid instant"`, `"empty when fromDate > throughDate"`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** with date-fns date arithmetic on plain dates (no timezone math) and `TZDate` only inside `occurrenceInstant`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(api): recurrence expansion`.

### Task 5: Tasks API (non-recurring)

**Files:**

- Create: `apps/api/src/modules/tasks/{routes,service}.ts`
- Modify: `apps/api/src/app.ts` (mount `/tasks`)
- Test: `apps/api/test/tasks.test.ts`

**Interfaces:**

- Consumes: Task 1–3.
- Produces `createTask(db, userId, input)`, `getTask`, `listTasks(db, userId, query): Promise<{items: TaskDto[]; nextCursor: string|null}>`, `updateTask(db, userId, id, input)`, `completeTask`, `reopenTask`, `cancelTask`, `softDeleteTask`, `restoreTask`, plus `toTaskDto(row, now): TaskDto` (computes `overdue`). Routes: `GET|POST /tasks`, `GET|PATCH|DELETE /tasks/:id`, `POST /tasks/:id/{complete|reopen|cancel|restore}`. List filters: `status`, `priority`, `projectId`, `categoryId`, `dueFrom`, `dueTo`, `overdue=true`, `q` (title/description ILIKE), `sort` ∈ `dueAt|priority|createdAt|title` with `-` prefix for desc, tie-break `id`.

- [ ] **Step 1: Write failing tests**: `"create sets defaults todo/medium"`, `"complete sets completedAt; reopen clears it; cancel leaves completedAt null"`, `"cancelled is not returned by status=completed filter"`, `"overdue is true only for open tasks past due; completed/cancelled never overdue"`, `"overdue filter and dashboard-style count agree"`, `"cannot link another owner's project/category (404)"`, `"cannot link soft-deleted project"`, `"other owner's task is 404 on every route"`, `"whitespace title is 400 with field error"`, `"limit above 100 is 400"`, `"sort by -dueAt paginates without duplicates"`, `"q matches title and description case-insensitively"`, `"soft delete hides, restore returns"`, `"rescheduling updates the same task id"`, `"idempotent create"`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** per Interfaces; status changes go through one `transition(task, to)` helper enforcing the rules; edits to completed tasks allowed but cannot change status except via reopen.
- [ ] **Step 4: Run** → PASS; typecheck + lint.
- [ ] **Step 5: Commit** `feat(api): tasks`.

### Task 6: Recurring series, generation and edit scopes

**Files:**

- Create: `apps/api/src/modules/tasks/series.ts`
- Modify: `apps/api/src/modules/tasks/{service,routes}.ts` (accept `recurrence` on create; `?scope=` on PATCH and DELETE; call `ensureHorizon` in `listTasks`)
- Test: `apps/api/test/task-series.test.ts`

**Interfaces:**

- Consumes: Task 4 (`expandOccurrences`, `occurrenceInstant`), Task 5 service.
- Produces `ensureHorizon(db: Db, userId: string, seriesId: string, today: string): Promise<number /*rows inserted*/>` (inserts `ON CONFLICT (series_id, occurrence_date) DO NOTHING`, advances `generated_through`, window 60 days), `editWithScope(db, userId, taskId, scope, patch)`, `deleteWithScope(db, userId, taskId, scope)`. `GET /tasks` calls `ensureHorizon` for the caller's active series before querying.

- [ ] **Step 1: Write failing tests**: `"creating a recurring task generates the next 60 days once"`, `"listing twice does not add rows"`, `"20 concurrent list calls yield exactly one row per occurrence date"`, `"count=3 never exceeds 3 rows across repeated generation"`, `"series stops at until"`, `"scope=this edits one row and marks detached; siblings unchanged"`, `"scope=series updates open untouched future rows but not completed/detached/cancelled"`, `"scope=future on a middle occurrence ends old series the day before and creates a new series; earlier rows unchanged"`, `"scope=future on the first occurrence replaces the whole series without losing completed history"`, `"completing an occurrence leaves siblings open"`, `"scope=series delete soft-deletes open future rows only"`, `"user timezone change does not move already-generated rows; series keeps its own timezone"`, `"other owner's series is 404"`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**: store `template` as the task fields at creation; `future` runs in one DB transaction (end old series, insert new series, move untouched future rows, then `ensureHorizon`). Concurrency relies solely on the unique constraint.
- [ ] **Step 4: Run** → PASS; run the full API suite `pnpm --filter @lifeos/api test`.
- [ ] **Step 5: Commit** `feat(api): recurring task series`.

### Task 7: Web — data layer, Projects and Tasks pages

**Files:**

- Create: `apps/web/src/features/planning/{planning-api.ts,projects-page.tsx,tasks-page.tsx,task-form.tsx,recurrence-fields.tsx,confirm-dialog.tsx}`
- Modify: `apps/web/src/App.tsx` (routes `/projects`, `/tasks`), `apps/web/src/components/shared/nav.ts` (Plan group: Tasks, Projects)
- Test: `apps/web/src/features/planning/planning.test.tsx`

**Interfaces:**

- Consumes: `api()` from `lib/api.ts`, shared Zod schemas, UI kit (`Button`, `Field`/`Input`/`Select`, `Alert`, `Card`, `PageHeader`, `EmptyState`, `ErrorState`, `Skeleton`).
- Produces typed functions in `planning-api.ts`: `listTasks(params)`, `createTask(input, idempotencyKey)`, `updateTask(id, patch, scope?)`, `transitionTask(id, "complete"|"reopen"|"cancel")`, `deleteTask(id, scope?)`, `restoreTask(id)`, and equivalents for projects/categories. Components: `TasksPage` (filter bar, list, quick-add, overdue shown as text+icon "Overdue", skeleton/empty/error states), `TaskForm` (validates with `createTaskSchema`, keeps input on failure, shows scope prompt when `seriesId` set), `ConfirmDialog` (focus trapped, Esc closes, returns focus).

- [ ] **Step 1: Write failing tests**: `"shows skeleton then empty state"`, `"shows error state with retry on failure"`, `"form shows field error for blank title and keeps typed values after server error"`, `"overdue task shows the word Overdue"`, `"editing a recurring task asks for scope before saving"`, `"delete asks for confirmation and offers undo"`, `"nav shows Tasks and Projects only"`.
- [ ] **Step 2: Run** `pnpm --filter @lifeos/web test` → FAIL.
- [ ] **Step 3: Implement** pages and form; submit sends a fresh `Idempotency-Key` per form open, reused on retry.
- [ ] **Step 4: Run** web tests → PASS; `pnpm typecheck && pnpm lint`.
- [ ] **Step 5: Commit** `feat(web): projects and tasks pages`.

### Task 8: Docs and wrap-up

**Files:** Modify `docs/api.md` (new endpoints, scope param, filters), `docs/rules.md` (recurrence window/rule kinds/edit scopes), `docs/PROGRESS.md` (Phase 3 slice done; calendar/goals/habits next; record unverified browser/responsive checks).

- [ ] **Step 1:** Update the three docs from the shipped behaviour.
- [ ] **Step 2: Run** the full gate `pnpm typecheck && pnpm lint && pnpm test` → all green.
- [ ] **Step 3: Commit** `docs: projects and tasks`.

---

## Self-review

- **Spec coverage:** projects/tasks CRUD, status flow, overdue, filters/pagination, soft delete/restore, categories, recurrence rules, generation window, three scopes, idempotency, ownership, web states, tests, docs — Tasks 1–8. Goals link, calendar, time entries, reminders are non-goals.
- **Type consistency:** `expandOccurrences`/`occurrenceInstant` (Task 4) consumed by `ensureHorizon` (Task 6); `toTaskDto` (Task 5) used by Task 6 list; schema names match across tasks.
- **Review Focus:** items 1→T4, 2→T6, 3→T5, 4→T1/T5, 5→T6 each have a named test.
