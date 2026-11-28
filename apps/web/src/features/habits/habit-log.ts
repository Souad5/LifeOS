import type { HabitDto, LogHabitInput } from "@lifeos/shared";

/**
 * What a habit looks like after a check-in (`body`) or after removing one (`null`), worked out locally with the
 * same rules as the server so the screen can update before the server answers. The streak is left for the
 * server's answer, which replaces this a moment later.
 */
export function withLog(h: HabitDto, date: string, body: LogHabitInput | null): HabitDto {
  let log: HabitDto["todayLog"] = null;
  let status: HabitDto["recent"][number]["status"] = null;
  if (body) {
    let value: number | null = null;
    if (body.status === "skipped") status = "skipped";
    else if (h.trackingType === "yes_no") status = "completed";
    else {
      value = body.value ?? 0;
      const reached = h.targetValue ? value >= h.targetValue : value > 0;
      status = reached ? "completed" : "incomplete";
    }
    log = { date, status, value, note: body.note ?? null };
  }
  const today = h.recent[h.recent.length - 1]?.date;
  return {
    ...h,
    todayLog: date === today ? log : h.todayLog,
    recent: h.recent.map((d) => (d.date === date ? { ...d, status } : d)),
  };
}
