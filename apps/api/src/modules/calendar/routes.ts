import { Router } from "express";
import { calendarQuerySchema, createEventSchema, updateEventSchema } from "@lifeos/shared";
import { createOnce } from "../../lib/create";
import { asyncHandler, idParam, ok, parseWith } from "../../lib/http";
import { requireAuth } from "../../middleware/auth";
import type { AppContext } from "../../middleware/context";
import { calendarView, createEvent, getEvent, softDeleteEvent, updateEvent } from "./service";

export function calendarRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth);
  const uid = (req: { auth?: { userId: string } }) => req.auth!.userId;

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const q = parseWith(calendarQuerySchema, req.query);
      ok(res, await calendarView(ctx.db, uid(req), q.from, q.to));
    }),
  );

  router.post(
    "/events",
    asyncHandler(async (req, res) => {
      const input = parseWith(createEventSchema, req.body);
      const r = await createOnce(ctx.db, req, "calendar.event.create", input, (tx) =>
        createEvent(tx, uid(req), input),
      );
      ok(res, r.body, r.status);
    }),
  );
  router.get(
    "/events/:id",
    asyncHandler(async (req, res) => ok(res, await getEvent(ctx.db, uid(req), idParam(req)))),
  );
  router.patch(
    "/events/:id",
    asyncHandler(async (req, res) =>
      ok(res, await updateEvent(ctx.db, uid(req), idParam(req), parseWith(updateEventSchema, req.body))),
    ),
  );
  router.delete(
    "/events/:id",
    asyncHandler(async (req, res) => {
      await softDeleteEvent(ctx.db, uid(req), idParam(req));
      ok(res, { id: idParam(req) });
    }),
  );
  return router;
}
