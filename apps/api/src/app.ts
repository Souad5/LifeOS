import cookieParser from "cookie-parser";
import express, { type Express } from "express";
import helmet from "helmet";
import { csrfProtection, loadSession } from "./middleware/auth";
import { accessLog, errorHandler, notFoundHandler, requestId } from "./middleware/common";
import type { AppContext } from "./middleware/context";
import { authRoutes, type AuthRouteOptions } from "./modules/auth/routes";
import { categoryRoutes } from "./modules/categories/routes";
import { calendarRoutes } from "./modules/calendar/routes";
import { financeRoutes } from "./modules/finance/routes";
import { goalRoutes } from "./modules/goals/routes";
import { exportRoutes } from "./modules/export/routes";
import { reportRoutes } from "./modules/reports/routes";
import { habitRoutes } from "./modules/habits/routes";
import { travelRoutes } from "./modules/travel/routes";
import { holidayRoutes } from "./modules/holidays/routes";
import { officeRoutes } from "./modules/office/routes";
import { projectRoutes } from "./modules/projects/routes";
import { taskRoutes } from "./modules/tasks/routes";
import { settingsRoutes } from "./modules/settings/routes";
import { ATTENTION_EMAIL_PATH, attentionEmailHandler } from "./modules/attention/routes";

export function createApp(ctx: AppContext, opts: Partial<AuthRouteOptions> = {}): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", ctx.config.isProd ? 1 : false);

  app.use(requestId);
  app.use(accessLog);
  app.use(
    helmet({
      // This is a JSON API; lock the CSP down completely.
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: "same-site" },
    }),
  );
  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser());
  app.use(loadSession(ctx));

  const api = express.Router();
  api.get("/health", async (_req, res) => {
    await ctx.db.$queryRaw`SELECT 1`;
    res.json({ data: { status: "ok" } });
  });
  api.use(csrfProtection(ctx));
  api.use(
    "/auth",
    authRoutes(ctx, { loginRateLimit: opts.loginRateLimit ?? { windowMs: 15 * 60_000, max: 20 } }),
  );
  api.use("/settings", settingsRoutes(ctx));
  api.use("/categories", categoryRoutes(ctx));
  api.use("/projects", projectRoutes(ctx));
  api.use("/tasks", taskRoutes(ctx));
  api.use("/habits", habitRoutes(ctx));
  api.use("/travel", travelRoutes(ctx));
  api.use("/reports", reportRoutes(ctx));
  api.use("/export", exportRoutes(ctx));
  api.use("/holidays", holidayRoutes(ctx));
  api.use("/goals", goalRoutes(ctx));
  api.use("/finance", financeRoutes(ctx));
  api.use("/calendar", calendarRoutes(ctx));
  api.use("/office", officeRoutes(ctx));

  // Scheduled job, secured by CRON_SECRET rather than a user session. Kept outside the CSRF-protected router.
  app.get(ATTENTION_EMAIL_PATH, attentionEmailHandler(ctx));
  app.use("/api/v1", api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
