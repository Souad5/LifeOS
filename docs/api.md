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
- **Pagination (from Phase 3):** cursor-based `?limit=&cursor=`; sort/filter only on allow-listed fields.

## Foundation endpoints

`GET /health` · `GET /auth/session` · `POST /auth/setup|login|logout|password` · `GET /auth/sessions` · `DELETE /auth/sessions/:id` · `GET|PATCH /settings` · `PATCH /settings/profile`
