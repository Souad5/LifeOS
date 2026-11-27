import { Router } from "express";
import { asyncHandler } from "../../lib/http";
import { requireAuth } from "../../middleware/auth";
import type { AppContext } from "../../middleware/context";
import { todayIn, userTimezone } from "../tasks/series";
import { buildBackup, transactionsCsv } from "./service";

export function exportRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth);
  const uid = (req: { auth?: { userId: string } }) => req.auth!.userId;
  const send = (res: import("express").Response, type: string, name: string, body: string) =>
    res
      .status(200)
      .set({
        "Content-Type": `${type}; charset=utf-8`,
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      })
      .send(body);

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const day = todayIn(await userTimezone(ctx.db, uid(req)));
      send(res, "application/json", `sk-life-backup-${day}.json`, await buildBackup(ctx.db, uid(req)));
    }),
  );
  router.get(
    "/transactions.csv",
    asyncHandler(async (req, res) => {
      const day = todayIn(await userTimezone(ctx.db, uid(req)));
      send(res, "text/csv", `sk-life-transactions-${day}.csv`, await transactionsCsv(ctx.db, uid(req)));
    }),
  );
  return router;
}
