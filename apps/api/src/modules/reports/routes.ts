import { Router } from "express";
import { reportsQuerySchema } from "@lifeos/shared";
import { asyncHandler, ok, parseWith } from "../../lib/http";
import { requireAuth } from "../../middleware/auth";
import type { AppContext } from "../../middleware/context";
import { reportsOverview } from "./service";

export function reportRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth);
  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const q = parseWith(reportsQuerySchema, req.query);
      ok(res, await reportsOverview(ctx.db, req.auth!.userId, q.months));
    }),
  );
  return router;
}
