export type Schedule =
  { kind: "daily" } | { kind: "weekdays"; days: readonly number[] } | { kind: "every_n_days"; n: number };

export type LogStatus = "COMPLETED" | "SKIPPED" | "INCOMPLETE";
export interface LogLite {
  date: string;
  status: LogStatus;
}

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const iso = (n: number) => new Date(n).toISOString().slice(0, 10);

/** Is `date` (YYYY-MM-DD) a day the habit is meant to be done? Not before `startDate`. */
export function isScheduled(schedule: Schedule, date: string, startDate: string): boolean {
  if (date < startDate) return false;
  switch (schedule.kind) {
    case "daily":
      return true;
    case "weekdays":
      return schedule.days.includes(new Date(ms(date)).getUTCDay());
    case "every_n_days":
      return Math.round((ms(date) - ms(startDate)) / DAY) % schedule.n === 0;
  }
}

export interface HabitStats {
  eligible: number;
  completed: number;
  skipped: number;
  missed: number;
  /** completed ÷ eligible; null when there is nothing eligible (never 0 for "no data"). */
  adherence: number | null;
  currentStreak: number;
  bestStreak: number;
}

/**
 * Rules (docs/rules.md): adherence = completed ÷ eligible scheduled days; skipped and unscheduled days
 * are excluded. Streaks neither break nor extend on unscheduled or skipped days. A past scheduled day
 * with no completed log is missed and breaks the streak; today without a log is still pending.
 * Adherence counts days from `fromDate` (default: the habit's start); streaks use the full history.
 */
export function computeStats(opts: {
  schedule: Schedule;
  startDate: string;
  endDate: string | null;
  logs: LogLite[];
  today: string;
  fromDate?: string;
}): HabitStats {
  const byDate = new Map(opts.logs.map((l) => [l.date, l.status]));
  const last = opts.endDate && opts.endDate < opts.today ? opts.endDate : opts.today;
  const from = opts.fromDate && opts.fromDate > opts.startDate ? opts.fromDate : opts.startDate;
  let eligible = 0;
  let completed = 0;
  let skipped = 0;
  let missed = 0;
  let run = 0;
  let best = 0;

  for (let t = ms(opts.startDate); t <= ms(last); t += DAY) {
    const d = iso(t);
    if (!isScheduled(opts.schedule, d, opts.startDate)) continue;
    const status = byDate.get(d);
    const inWindow = d >= from;
    if (status === "SKIPPED") {
      if (inWindow) skipped += 1;
    } else if (status === "COMPLETED") {
      run += 1;
      best = Math.max(best, run);
      if (inWindow) {
        eligible += 1;
        completed += 1;
      }
    } else if (d === opts.today && status === undefined) {
      // pending today: no effect yet
    } else {
      run = 0;
      if (inWindow) {
        eligible += 1;
        missed += 1;
      }
    }
  }
  return {
    eligible,
    completed,
    skipped,
    missed,
    adherence: eligible === 0 ? null : completed / eligible,
    currentStreak: run,
    bestStreak: best,
  };
}
