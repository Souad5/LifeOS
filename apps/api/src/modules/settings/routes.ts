import { Router } from "express";
import { updatePreferencesSchema, updateProfileSchema } from "@lifeos/shared";
import { asyncHandler, ok, parseWith } from "../../lib/http";
import { requireAuth } from "../../middleware/auth";
import type { AppContext } from "../../middleware/context";
import { toAuthUser } from "../auth/service";
import { getPreferences, updatePreferences } from "./service";

export function settingsRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth);

  router.get(
    "/",
    asyncHandler(async (req, res) => ok(res, await getPreferences(ctx.db, req.auth!.userId))),
  );

  router.patch(
    "/",
    asyncHandler(async (req, res) => {
      const input = parseWith(updatePreferencesSchema, req.body);
      ok(res, await updatePreferences(ctx.db, req.auth!.userId, input));
    }),
  );

  router.patch(
    "/profile",
    asyncHandler(async (req, res) => {
      const input = parseWith(updateProfileSchema, req.body);
      const user = await ctx.db.user.update({
        where: { id: req.auth!.userId },
        data: { displayName: input.displayName },
      });
      ok(res, toAuthUser(user));
    }),
  );

  return router;
}
