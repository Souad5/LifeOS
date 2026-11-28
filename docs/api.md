# API conventions (`/api/v1`)

- **Success:** `{ "data": ..., "meta"?: ... }`. **Error:** `{ "error": { "code", "message", "fields"?, "requestId" } }` (types in `packages/shared/src/api.ts`).
- Error codes → status: VALIDATION_ERROR 400 · UNAUTHENTICATED 401 · FORBIDDEN/CSRF_FAILED 403 · NOT_FOUND 404 · CONFLICT/SETUP_COMPLETE 409 · IDEMPOTENCY_KEY_REUSED 422 · RATE_LIMITED 429 · INTERNAL_ERROR 500.
- **Validation:** every mutation parses its body with a Zod schema from `@lifeos/shared` (`parseWith`). The same schema is used by the web forms.
- **Auth:** server-side sessions. Cookie `lifeos_sid` (HttpOnly, SameSite=Lax, Secure in production) holds a random token; only its SHA-256 is stored. A new session is created at every login and password change; password change revokes all other sessions.
- **CSRF:** mutations require `X-CSRF-Token` (per-session, returned by `GET /auth/session`) and, when an `Origin` header is sent, it must equal `WEB_ORIGIN`.
- **Ownership:** every query is scoped by `userId` in the WHERE clause. Another owner's record is reported as **404**, never 403, so existence isn't revealed.
- **Idempotency:** creates that must not be duplicated accept `Idempotency-Key`; implemented by `runIdempotent` (`apps/api/src/lib/idempotency.ts`), which stores the response in the same DB transaction as the business write.
- **Rate limiting:** login, setup and password change.
- **Logging:** metadata only (method, route template, status, duration, requestId, userId). Never bodies, queries, cookies or tokens.
- **Pagination:** cursor-based `?limit=&cursor=` (limit 1–100, default 50; cursor is the `nextCursor` id from the previous page). List responses are `{ data: { items, nextCursor } }`. Sort/filter only on allow-listed fields.

## Foundation endpoints

`GET /health` · `GET /auth/session` · `POST /auth/setup|login|logout|password` · `GET /auth/sessions` · `DELETE /auth/sessions/:id` · `GET|PATCH /settings` · `PATCH /settings/profile`

## Planning endpoints

- `categories`: `GET /`, `POST /`, `PATCH /:id`, `DELETE /:id` (409 while tasks use it; names unique per user, case-insensitive).
- `projects`: `GET /` (`?status`), `POST /`, `GET|PATCH|DELETE /:id`, `POST /:id/restore`. Delete is soft.
- `tasks`: `GET /` with `status, priority, projectId, categoryId, dueFrom, dueTo, overdue, q, sort` (`dueAt|priority|createdAt|title`, `-` prefix = descending); `POST /`, `GET|PATCH|DELETE /:id`, `POST /:id/{complete|reopen|cancel|restore}`. `PATCH` cannot set `completed`/`cancelled`; use the action endpoints.
- Recurring tasks: `POST /tasks` with `recurrence: { rule, localTime, timezone?, startDate? }`. `PATCH|DELETE /tasks/:id?scope=this|future|series` (default `this`). `series`/`future` accept only title, description, notes, priority, category, project, estimate and `dueAt` (changes the time of day).
- `GET /tasks?groupRepeats=true` shows each repeating series once (its next open occurrence, with `seriesSummary` such as "Weekdays at 09:30"); one-off tasks and completed or cancelled occurrences are listed normally. Non-UUID ids are 404. `GET /tasks` tops up each active series' occurrences (idempotent), so it performs writes.
