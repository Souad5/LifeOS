import { Router } from "express";
import { districtCodeParamSchema } from "@lifeos/shared";
import { asyncHandler, ok, parseWith } from "../../lib/http";
import { requireAuth } from "../../middleware/auth";
import type { AppContext } from "../../middleware/context";
import { listVisitedDistricts, markVisited, unmarkVisited } from "./service";

export function travelRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth);

  router.get(
    "/districts",
    asyncHandler(async (req, res) => ok(res, await listVisitedDistricts(ctx.db, req.auth!.userId))),
  );

  router.put(
    "/districts/:code",
    asyncHandler(async (req, res) => {
      const code = parseWith(districtCodeParamSchema, req.params.code);
      await markVisited(ctx.db, req.auth!.userId, code);
      ok(res, await listVisitedDistricts(ctx.db, req.auth!.userId));
    }),
  );

  router.delete(
    "/districts/:code",
    asyncHandler(async (req, res) => {
      const code = parseWith(districtCodeParamSchema, req.params.code);
      await unmarkVisited(ctx.db, req.auth!.userId, code);
      ok(res, await listVisitedDistricts(ctx.db, req.auth!.userId));
    }),
  );

  return router;
}
