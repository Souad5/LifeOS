import { Router } from "express";
import { createTaskSchema, listTasksQuerySchema, updateTaskSchema } from "@lifeos/shared";
import { createOnce } from "../../lib/create";
import { AppError } from "../../lib/errors";
import { asyncHandler, idParam, ok, parseWith } from "../../lib/http";
import { requireAuth } from "../../middleware/auth";
import type { AppContext } from "../../middleware/context";
import {
  createTask,
  getTask,
  listTasks,
  restoreTask,
  softDeleteTask,
  transition,
  updateTask,
} from "./service";

export function taskRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth);

  router.get(
    "/",
    asyncHandler(async (req, res) =>
      ok(res, await listTasks(ctx.db, req.auth!.userId, parseWith(listTasksQuerySchema, req.query))),
    ),
  );

  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const input = parseWith(createTaskSchema, req.body);
      if (input.recurrence) throw new AppError("VALIDATION_ERROR", "Recurring tasks are not available yet");
      const userId = req.auth!.userId;
      const r = await createOnce(ctx.db, req, "task.create", input, (tx) => createTask(tx, userId, input));
      ok(res, r.body, r.status);
    }),
  );

  router.get(
    "/:id",
    asyncHandler(async (req, res) => ok(res, await getTask(ctx.db, req.auth!.userId, idParam(req)))),
  );

  router.patch(
    "/:id",
    asyncHandler(async (req, res) => {
      const input = parseWith(updateTaskSchema, req.body);
      ok(res, await updateTask(ctx.db, req.auth!.userId, idParam(req), input));
    }),
  );

  router.delete(
    "/:id",
    asyncHandler(async (req, res) => {
      await softDeleteTask(ctx.db, req.auth!.userId, idParam(req));
      ok(res, { id: idParam(req) });
    }),
  );

  router.post(
    "/:id/restore",
    asyncHandler(async (req, res) => ok(res, await restoreTask(ctx.db, req.auth!.userId, idParam(req)))),
  );

  for (const action of ["complete", "reopen", "cancel"] as const) {
    router.post(
      `/:id/${action}`,
      asyncHandler(async (req, res) =>
        ok(res, await transition(ctx.db, req.auth!.userId, idParam(req), action)),
      ),
    );
  }

  return router;
}
