import { Router } from "express";
import {
  officeMonthQuerySchema,
  officeYearQuerySchema,
  setOfficeDaySchema,
  setOfficeTargetSchema,
} from "@lifeos/shared";
import { asyncHandler, ok, parseWith } from "../../lib/http";
import { requireAuth } from "../../middleware/auth";
import type { AppContext } from "../../middleware/context";
import { officeMonth, officeYear, setOfficeDay, setOfficeTarget } from "./service";

export function officeRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth);
  const uid = (req: { auth?: { userId: string } }) => req.auth!.userId;

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const { month } = parseWith(officeMonthQuerySchema, req.query);
      ok(res, await officeMonth(ctx.db, uid(req), month));
    }),
  );
  router.get(
    "/year",
    asyncHandler(async (req, res) => {
      const { year } = parseWith(officeYearQuerySchema, req.query);
      ok(res, await officeYear(ctx.db, uid(req), year));
    }),
  );
  router.put(
    "/days",
    asyncHandler(async (req, res) =>
      ok(res, await setOfficeDay(ctx.db, uid(req), parseWith(setOfficeDaySchema, req.body))),
    ),
  );
  router.put(
    "/target",
    asyncHandler(async (req, res) => {
      const { perWeek } = parseWith(setOfficeTargetSchema, req.body);
      ok(res, await setOfficeTarget(ctx.db, uid(req), perWeek));
    }),
  );
  return router;
}
