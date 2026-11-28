import { Router } from "express";
import {
  createHabitSchema,
  dateParamSchema,
  listHabitsQuerySchema,
  logHabitSchema,
  logsQuerySchema,
  updateHabitSchema,
} from "@lifeos/shared";
import { createOnce } from "../../lib/create";
import { asyncHandler, idParam, ok, parseWith } from "../../lib/http";
import { requireAuth } from "../../middleware/auth";
import type { AppContext } from "../../middleware/context";
import {
  createHabit,
  deleteLog,
  getHabit,
  listHabits,
  listLogs,
  softDeleteHabit,
  updateHabit,
  upsertLog,
} from "./service";

export function habitRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth);

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const q = parseWith(listHabitsQuerySchema, req.query);
      ok(res, await listHabits(ctx.db, req.auth!.userId, q.includeArchived));
    }),
  );

  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const input = parseWith(createHabitSchema, req.body);
      const userId = req.auth!.userId;
      const r = await createOnce(ctx.db, req, "habit.create", input, (tx) => createHabit(tx, userId, input));
      ok(res, r.body, r.status);
    }),
  );

  router.get(
    "/:id",
    asyncHandler(async (req, res) => ok(res, await getHabit(ctx.db, req.auth!.userId, idParam(req)))),
  );

  router.patch(
    "/:id",
    asyncHandler(async (req, res) => {
      const input = parseWith(updateHabitSchema, req.body);
      ok(res, await updateHabit(ctx.db, req.auth!.userId, idParam(req), input));
    }),
  );

  router.delete(
    "/:id",
    asyncHandler(async (req, res) => {
      await softDeleteHabit(ctx.db, req.auth!.userId, idParam(req));
      ok(res, { id: idParam(req) });
    }),
  );

  router.get(
    "/:id/logs",
    asyncHandler(async (req, res) => {
      const id = idParam(req);
      const q = parseWith(logsQuerySchema, req.query);
      ok(res, await listLogs(ctx.db, req.auth!.userId, id, q.from, q.to));
    }),
  );

  router.put(
    "/:id/logs/:date",
    asyncHandler(async (req, res) => {
      const id = idParam(req);
      const date = parseWith(dateParamSchema, req.params.date);
      const input = parseWith(logHabitSchema, req.body);
      ok(res, await upsertLog(ctx.db, req.auth!.userId, id, date, input));
    }),
  );

  router.delete(
    "/:id/logs/:date",
    asyncHandler(async (req, res) => {
      const id = idParam(req);
      const date = parseWith(dateParamSchema, req.params.date);
      await deleteLog(ctx.db, req.auth!.userId, id, date);
      ok(res, { date });
    }),
  );

  return router;
}
