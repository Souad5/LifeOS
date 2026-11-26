import { Router } from "express";
import { createProjectSchema, listProjectsQuerySchema, updateProjectSchema } from "@lifeos/shared";
import { createOnce } from "../../lib/create";
import { asyncHandler, ok, parseWith } from "../../lib/http";
import { requireAuth } from "../../middleware/auth";
import type { AppContext } from "../../middleware/context";
import {
  getProject,
  listProjects,
  projectCreateData,
  restoreProject,
  softDeleteProject,
  toProjectDto,
  updateProject,
} from "./service";

export function projectRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth);
  const id = (req: { params: Record<string, unknown> }) => String(req.params.id);

  router.get(
    "/",
    asyncHandler(async (req, res) =>
      ok(res, await listProjects(ctx.db, req.auth!.userId, parseWith(listProjectsQuerySchema, req.query))),
    ),
  );

  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const input = parseWith(createProjectSchema, req.body);
      const userId = req.auth!.userId;
      const r = await createOnce(ctx.db, req, "project.create", input, async (tx) =>
        toProjectDto(await tx.project.create({ data: projectCreateData(userId, input) })),
      );
      ok(res, r.body, r.status);
    }),
  );

  router.get(
    "/:id",
    asyncHandler(async (req, res) => ok(res, await getProject(ctx.db, req.auth!.userId, id(req)))),
  );

  router.patch(
    "/:id",
    asyncHandler(async (req, res) => {
      const input = parseWith(updateProjectSchema, req.body);
      ok(res, await updateProject(ctx.db, req.auth!.userId, id(req), input));
    }),
  );

  router.delete(
    "/:id",
    asyncHandler(async (req, res) => {
      await softDeleteProject(ctx.db, req.auth!.userId, id(req));
      ok(res, { id: id(req) });
    }),
  );

  router.post(
    "/:id/restore",
    asyncHandler(async (req, res) => ok(res, await restoreProject(ctx.db, req.auth!.userId, id(req)))),
  );

  return router;
}
