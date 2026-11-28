import { Router } from "express";
import { createHolidaySchema, listHolidaysQuerySchema, seedHolidaysSchema } from "@lifeos/shared";
import { asyncHandler, idParam, ok, parseWith } from "../../lib/http";
import { requireAuth } from "../../middleware/auth";
import type { AppContext } from "../../middleware/context";
import { addBangladeshDefaults, createHoliday, deleteHoliday, listHolidays } from "./service";

export function holidayRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth);
  const uid = (req: { auth?: { userId: string } }) => req.auth!.userId;

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const q = parseWith(listHolidaysQuerySchema, req.query);
      ok(res, await listHolidays(ctx.db, uid(req), q.year));
    }),
  );
  router.post(
    "/",
    asyncHandler(async (req, res) =>
      ok(res, await createHoliday(ctx.db, uid(req), parseWith(createHolidaySchema, req.body)), 201),
    ),
  );
  router.post(
    "/bd-defaults",
    asyncHandler(async (req, res) => {
      const { year } = parseWith(seedHolidaysSchema, req.body);
      ok(res, await addBangladeshDefaults(ctx.db, uid(req), year));
    }),
  );
  router.delete(
    "/:id",
    asyncHandler(async (req, res) => {
      await deleteHoliday(ctx.db, uid(req), idParam(req));
      ok(res, { id: idParam(req) });
    }),
  );
  return router;
}
