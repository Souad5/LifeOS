import { attentionEmail, type AttentionItem } from "../../lib/attention-email-template";
import type { Db } from "../../lib/db";
import { logger } from "../../lib/logger";
import type { Mailer } from "../../lib/mailer";
import { todayIn } from "../tasks/series";

const DEFAULT_TZ = "Asia/Dhaka";

/** "30 Nov 2026, 3:45 pm" in the user's own timezone. */
const dueLabel = (at: Date, timezone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(at)
    .replace(/\s?(AM|PM)$/i, (m) => m.trim().toLowerCase());
const OPEN_TASK_STATUSES = ["TODO", "IN_PROGRESS"] as const;

/**
 * Everything the bell counts as "needs attention", worked out the same way the web app does:
 * bills due today or earlier, open debts past their due date, and open tasks past their due time.
 */
export async function collectAttention(
  db: Db,
  userId: string,
  timezone: string,
  currency: string,
  now: Date,
): Promise<AttentionItem[]> {
  const today = todayIn(timezone, now);
  // Date columns are stored as a calendar day, so compare against that day at midnight UTC.
  const todayDate = new Date(`${today}T00:00:00.000Z`);

  const [bills, debts, tasks] = await Promise.all([
    db.recurringTransaction.findMany({
      where: { userId, active: true, deletedAt: null, nextDue: { lte: todayDate } },
      select: { id: true, description: true, nextDue: true, amountMinor: true },
    }),
    db.debt.findMany({
      where: { userId, deletedAt: null, status: "OPEN", dueDate: { lt: todayDate } },
      select: { id: true, counterparty: true, dueDate: true, originalAmountMinor: true },
    }),
    db.task.findMany({
      where: { userId, deletedAt: null, status: { in: [...OPEN_TASK_STATUSES] }, dueAt: { lt: now } },
      select: { id: true, title: true, dueAt: true },
    }),
  ]);

  const money = (minor: bigint) => `${(Number(minor) / 100).toFixed(2)} ${currency}`;
  const day = (d: Date) => d.toISOString().slice(0, 10);

  return [
    ...bills.map((b): AttentionItem => {
      const due = day(b.nextDue);
      return {
        key: `bill:${b.id}:${due}`,
        kind: "bill",
        title: b.description,
        detail: `${money(b.amountMinor)} · due ${due}`,
      };
    }),
    ...debts.map((d): AttentionItem => {
      const due = day(d.dueDate!);
      return {
        key: `debt:${d.id}:${due}`,
        kind: "debt",
        title: d.counterparty,
        detail: `${money(d.originalAmountMinor)} · due ${due}`,
      };
    }),
    ...tasks.map((t): AttentionItem => ({
      key: `task:${t.id}`,
      kind: "task",
      title: t.title,
      detail: `Due ${dueLabel(t.dueAt!, timezone)}`,
    })),
  ];
}

export interface AttentionRunResult {
  checked: number;
  sent: number;
  failed: number;
}

/**
 * Emails each user whose set of attention items has changed since the last email.
 * The last-sent set is stored per user, so an item that stays overdue is not emailed again every hour.
 * When nothing needs attention, the stored set is cleared, so a new item later triggers a new email.
 */
export async function sendAttentionEmails(
  deps: { db: Db; mailer: Mailer; webOrigin: string },
  now = new Date(),
): Promise<AttentionRunResult> {
  const { db, mailer, webOrigin } = deps;
  const users = await db.user.findMany({
    select: {
      id: true,
      email: true,
      preferences: {
        select: { timezone: true, currency: true, attentionEmails: true, attentionEmailKey: true },
      },
    },
  });

  const result: AttentionRunResult = { checked: 0, sent: 0, failed: 0 };
  for (const u of users) {
    result.checked++;
    const p = u.preferences;
    if (p && !p.attentionEmails) continue;

    const items = await collectAttention(
      db,
      u.id,
      p?.timezone ?? DEFAULT_TZ,
      p?.currency ?? "BDT",
      now,
    );
    if (items.length === 0) {
      if (p?.attentionEmailKey) {
        await db.userPreferences.update({ where: { userId: u.id }, data: { attentionEmailKey: null } });
      }
      continue;
    }

    const key = items.map((i) => i.key).sort().join("|");
    if (key === (p?.attentionEmailKey ?? null)) continue;

    try {
      await mailer.send({ to: u.email, ...attentionEmail(items, webOrigin) });
      await db.userPreferences.upsert({
        where: { userId: u.id },
        create: { userId: u.id, attentionEmailKey: key },
        update: { attentionEmailKey: key },
      });
      result.sent++;
    } catch (err) {
      // Not recorded as sent, so the next run tries again.
      result.failed++;
      logger.error({ err, userId: u.id }, "Attention email failed");
    }
  }
  return result;
}
