import { Router } from "express";
import { createTaskSchema, listTasksQuerySchema, taskScopeSchema, updateTaskSchema } from "@lifeos/shared";
import { z } from "zod";
import { createOnce } from "../../lib/create";
import { asyncHandler, idParam, ok, parseWith } from "../../lib/http";
import { requireAuth } from "../../middleware/auth";
import type { AppContext } from "../../middleware/context";
import { createSeries, deleteWithScope, editWithScope } from "./series";
import { createTask, getTask, listTasks, restoreTask, transition } from "./service";

const scopeQuery = z.object({ scope: taskScopeSchema.default("this") });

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
      const userId = req.auth!.userId;
      const r = await createOnce(ctx.db, req, "task.create", input, (tx) =>
        input.recurrence ? createSeries(tx, userId, input) : createTask(tx, userId, input),
      );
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
      const { scope } = parseWith(scopeQuery, req.query);
      ok(res, await editWithScope(ctx.db, req.auth!.userId, idParam(req), scope, input));
    }),
  );

  router.delete(
    "/:id",
    asyncHandler(async (req, res) => {
      const { scope } = parseWith(scopeQuery, req.query);
      await deleteWithScope(ctx.db, req.auth!.userId, idParam(req), scope);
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
