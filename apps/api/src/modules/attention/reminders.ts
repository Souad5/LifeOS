import type { Db } from "../../lib/db";
import { logger } from "../../lib/logger";
import { missedLogEmail } from "../../lib/missed-log-email";
import type { Mailer } from "../../lib/mailer";
import { todayIn } from "../tasks/series";

const DEFAULT_TZ = "Asia/Dhaka";
/** Remind from this local hour (9 pm) on, so the day has had a chance to be logged. */
export const REMINDER_HOUR = 21;

/** Local clock of an instant in a timezone: its hour, and the local wall-clock time as if it were UTC. */
function localClock(at: Date, timezone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return { hour: Number(parts.hour), asUtc };
}

/** The instant a local calendar day (YYYY-MM-DD) starts in the given timezone. */
export function startOfLocalDay(day: string, timezone: string): Date {
  const utcMidnight = Date.parse(`${day}T00:00:00Z`);
  const offset = localClock(new Date(utcMidnight), timezone).asUtc - utcMidnight;
  return new Date(utcMidnight - offset);
}

/**
 * Counts what the user logged (transactions and their own tasks) since `since`, or ever when `since` is null.
 * Tasks made by a recurring series are left out: the series creates future occurrences on its own.
 */
async function countLogged(db: Db, userId: string, since: Date | null): Promise<number> {
  const created = since ? { createdAt: { gte: since } } : {};
  const [transactions, tasks] = await Promise.all([
    db.transaction.count({ where: { userId, deletedAt: null, ...created } }),
    db.task.count({ where: { userId, deletedAt: null, seriesId: null, ...created } }),
  ]);
  return transactions + tasks;
}

export interface ReminderRunResult {
  checked: number;
  sent: number;
  failed: number;
}

/**
 * Emails a user in the evening when they have logged nothing today, but have logged before.
 * Sent at most once per local day (recorded in `missedLogReminderDate`). Follows the attention email switch.
 */
export async function sendMissedLogReminders(
  deps: { db: Db; mailer: Mailer; webOrigin: string },
  now = new Date(),
): Promise<ReminderRunResult> {
  const { db, mailer, webOrigin } = deps;
  const users = await db.user.findMany({
    select: {
      id: true,
      email: true,
      preferences: { select: { timezone: true, attentionEmails: true, missedLogReminderDate: true } },
    },
  });

  const result: ReminderRunResult = { checked: 0, sent: 0, failed: 0 };
  for (const u of users) {
    result.checked++;
    const p = u.preferences;
    if (p && !p.attentionEmails) continue;

    const tz = p?.timezone ?? DEFAULT_TZ;
    if (localClock(now, tz).hour < REMINDER_HOUR) continue;

    const today = todayIn(tz, now);
    if (p?.missedLogReminderDate === today) continue;

    if ((await countLogged(db, u.id, startOfLocalDay(today, tz))) > 0) continue;
    // A brand-new account with nothing logged yet is not a missed day.
    if ((await countLogged(db, u.id, null)) === 0) continue;

    try {
      await mailer.send({ to: u.email, ...missedLogEmail(webOrigin) });
      await db.userPreferences.upsert({
        where: { userId: u.id },
        create: { userId: u.id, missedLogReminderDate: today },
        update: { missedLogReminderDate: today },
      });
      result.sent++;
    } catch (err) {
      // Not recorded as sent, so the next hourly run tries again.
      result.failed++;
      logger.error({ err, userId: u.id }, "Missed-log reminder failed");
    }
  }
  return result;
}
