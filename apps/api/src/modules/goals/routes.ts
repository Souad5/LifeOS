import { Router } from "express";
import {
  createGoalSchema,
  createMilestoneSchema,
  listGoalsQuerySchema,
  updateGoalSchema,
  updateMilestoneSchema,
} from "@lifeos/shared";
import { createOnce } from "../../lib/create";
import { asyncHandler, idParam, ok, parseWith } from "../../lib/http";
import { requireAuth } from "../../middleware/auth";
import type { AppContext } from "../../middleware/context";
import {
  addMilestone,
  createGoal,
  deleteMilestone,
  getGoal,
  listGoals,
  restoreGoal,
  softDeleteGoal,
  updateGoal,
  updateMilestone,
} from "./service";

export function goalRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth);
  const uid = (req: { auth?: { userId: string } }) => req.auth!.userId;

  router.get(
    "/",
    asyncHandler(async (req, res) =>
      ok(res, await listGoals(ctx.db, uid(req), parseWith(listGoalsQuerySchema, req.query))),
    ),
  );

  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const input = parseWith(createGoalSchema, req.body);
      const r = await createOnce(ctx.db, req, "goal.create", input, (tx) => createGoal(tx, uid(req), input));
      ok(res, r.body, r.status);
    }),
  );

  router.get(
    "/:id",
    asyncHandler(async (req, res) => ok(res, await getGoal(ctx.db, uid(req), idParam(req)))),
  );

  router.patch(
    "/:id",
    asyncHandler(async (req, res) =>
      ok(res, await updateGoal(ctx.db, uid(req), idParam(req), parseWith(updateGoalSchema, req.body))),
    ),
  );

  router.delete(
    "/:id",
    asyncHandler(async (req, res) => {
      await softDeleteGoal(ctx.db, uid(req), idParam(req));
      ok(res, { id: idParam(req) });
    }),
  );

  router.post(
    "/:id/restore",
    asyncHandler(async (req, res) => ok(res, await restoreGoal(ctx.db, uid(req), idParam(req)))),
  );

  router.post(
    "/:id/milestones",
    asyncHandler(async (req, res) => {
      const id = idParam(req);
      ok(res, await addMilestone(ctx.db, uid(req), id, parseWith(createMilestoneSchema, req.body)), 201);
    }),
  );

  router.patch(
    "/:id/milestones/:mid",
    asyncHandler(async (req, res) => {
      const id = idParam(req);
      const mid = idParam(req, "mid");
      ok(res, await updateMilestone(ctx.db, uid(req), id, mid, parseWith(updateMilestoneSchema, req.body)));
    }),
  );

  router.delete(
    "/:id/milestones/:mid",
    asyncHandler(async (req, res) => {
      const id = idParam(req);
      const mid = idParam(req, "mid");
      await deleteMilestone(ctx.db, uid(req), id, mid);
      ok(res, { id: mid });
    }),
  );

  return router;
}
