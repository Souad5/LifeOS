import { timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import type { AppContext } from "../../middleware/context";
import { createMailer } from "../../lib/mailer";
import { sendAttentionEmails } from "./service";
import { sendMissedLogReminders } from "./reminders";

export const ATTENTION_EMAIL_PATH = "/api/v1/internal/attention-emails";

/**
 * Scheduled job: emails users about what needs their attention. Called by Vercel Schedules with
 * `Authorization: Bearer <CRON_SECRET>`. Not reachable without the secret, and off when no secret is set.
 */
export function attentionEmailHandler(ctx: AppContext) {
  return async (req: Request, res: Response) => {
    const secret = ctx.config.CRON_SECRET;
    if (!secret) {
      res.status(404).json({ error: { code: "NOT_FOUND", message: "Not found" } });
      return;
    }
    const given = Buffer.from(req.get("authorization") ?? "");
    const expected = Buffer.from(`Bearer ${secret}`);
    const ok = given.length === expected.length && timingSafeEqual(given, expected);
    if (!ok) {
      res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Authentication required" } });
      return;
    }
    // Without a mail provider nothing can be delivered, so do not run: otherwise items would be recorded as emailed.
    if (!ctx.mailer && (!ctx.config.RESEND_API_KEY || !ctx.config.MAIL_FROM)) {
      res.status(503).json({ error: { code: "INTERNAL_ERROR", message: "Email is not configured" } });
      return;
    }
    const mailer = ctx.mailer ?? createMailer(ctx.config);
    const result = await sendAttentionEmails({ db: ctx.db, mailer, webOrigin: ctx.config.WEB_ORIGIN });
    const reminders = await sendMissedLogReminders({ db: ctx.db, mailer, webOrigin: ctx.config.WEB_ORIGIN });
    res.json({ data: result, reminders });
  };
}
