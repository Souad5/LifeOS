import type { HabitDto, HabitLogDto, HabitSchedule } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ErrorState } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, api } from "@/lib/api";
import { logHabit, unlogHabit } from "./habits-api";

const DAY = 86_400_000;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Same rule as the server: a day is meant to be done if it fits the schedule and is not before the start. */
export function isScheduledOn(schedule: HabitSchedule, date: string, startDate: string): boolean {
  if (date < startDate) return false;
  if (schedule.kind === "daily") return true;
  if (schedule.kind === "weekdays") return schedule.days.includes(new Date(ms(date)).getUTCDay());
  return Math.round((ms(date) - ms(startDate)) / DAY) % schedule.n === 0;
}

function daysFrom(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = ms(from); t <= ms(to); t += DAY) out.push(iso(t));
  return out;
}

const monthKey = (d: string) => d.slice(0, 7);
const monthTitle = (key: string) =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const longDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

type Cell = "done" | "partly" | "skipped" | "missed" | "rest" | "today" | "pending";

/** Each state has its own shape as well as colour, so it reads without relying on colour alone. */
const CELL: Record<Cell, { cls: string; label: string }> = {
  done: { cls: "bg-primary text-primary-foreground", label: "done" },
  partly: { cls: "bg-warning-soft text-warning", label: "partly done" },
  skipped: { cls: "bg-muted text-muted-foreground", label: "skipped" },
  missed: { cls: "border border-dashed border-muted-foreground/60 text-muted-foreground", label: "missed" },
  rest: { cls: "text-muted-foreground/40", label: "not scheduled" },
  today: { cls: "ring-2 ring-foreground ring-inset text-foreground font-semibold", label: "today" },
  pending: { cls: "text-foreground", label: "upcoming" },
};

const LEGEND: { cell: Cell; text: string }[] = [
  { cell: "done", text: "Done" },
  { cell: "partly", text: "Partly" },
  { cell: "missed", text: "Missed" },
  { cell: "skipped", text: "Skipped" },
  { cell: "rest", text: "Not scheduled" },
];

export function HabitHistory({
  h,
  open,
  onOpenChange,
}: {
  h: HabitDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const qc = useQueryClient();
  const today = h.recent[h.recent.length - 1]!.date;
  const start = h.startDate > today ? today : h.startDate;
  const isCount = h.trackingType !== "yes_no";
  const unit = h.unit ?? (h.trackingType === "duration" ? "min" : "times");

  const logs = useQuery({
    queryKey: ["habit-logs", h.id, start, today],
    queryFn: () => api<HabitLogDto[]>(`/habits/${h.id}/logs?from=${start}&to=${today}`),
    enabled: open,
  });

  const byDate = useMemo(() => new Map((logs.data ?? []).map((l) => [l.date, l])), [logs.data]);
  const days = useMemo(() => daysFrom(start, today), [start, today]);

  const cellFor = (date: string): Cell => {
    const s = byDate.get(date)?.status;
    if (s === "completed") return "done";
    if (s === "skipped") return "skipped";
    if (s === "incomplete") return "partly";
    if (date === today) return "today";
    if (!isScheduledOn(h.schedule, date, h.startDate)) return "rest";
    if (date > today) return "pending";
    return "missed";
  };

  // Only days that were meant to be done and are over. Skipped days never count against you.
  const summary = useMemo(() => {
    let done = 0;
    let partly = 0;
    let missed = 0;
    for (const d of days) {
      if (d >= today || !isScheduledOn(h.schedule, d, h.startDate)) continue;
      const s = byDate.get(d)?.status;
      if (s === "completed") done++;
      else if (s === "incomplete") partly++;
      else if (s !== "skipped") missed++;
    }
    const total = done + partly + missed;
    return { done, partly, missed, rate: total === 0 ? null : Math.round((done / total) * 100) };
  }, [days, byDate, h.schedule, h.startDate, today]);

  // Newest month first, so the latest days are at the top.
  const months = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const d of days) groups.set(monthKey(d), [...(groups.get(monthKey(d)) ?? []), d]);
    return [...groups.entries()].reverse();
  }, [days]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["habit-logs", h.id] });
    void qc.invalidateQueries({ queryKey: ["habits"] });
  };
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Couldn't update that day");

  // Yes/no habits: tap a day to mark it done or undo it.
  const toggle = useMutation({
    mutationFn: (date: string) =>
      byDate.get(date)?.status === "completed"
        ? unlogHabit(h.id, date)
        : logHabit(h.id, date, { status: "completed" }),
    onSuccess: refresh,
    onError: fail,
  });

  // Count habits: tap a day to set how many were done that day (e.g. 3 of 5 prayers).
  const [editing, setEditing] = useState<{ date: string; value: string } | null>(null);
  const saveCount = useMutation({
    mutationFn: ({ date, value }: { date: string; value: number }) => logHabit(h.id, date, { value }),
    onSuccess: () => {
      setEditing(null);
      refresh();
    },
    onError: fail,
  });
  const clearCount = useMutation({
    mutationFn: (date: string) => unlogHabit(h.id, date),
    onSuccess: () => {
      setEditing(null);
      refresh();
    },
    onError: fail,
  });

  const tapDay = (date: string) => {
    if (!isCount) return toggle.mutate(date);
    setEditing({ date, value: String(byDate.get(date)?.value ?? "") });
  };
  const saveEditing = () => {
    if (!editing) return;
    const value = Number(editing.value);
    if (editing.value.trim() === "" || !Number.isInteger(value) || value < 0) {
      toast.error("Enter a whole number, 0 or more");
      return;
    }
    saveCount.mutate({ date: editing.date, value });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{h.title}</DialogTitle>
          <DialogDescription>
            {isCount ? "Tap a day to record how many you did." : "Tap a day to mark it done or undo it."}
          </DialogDescription>
        </DialogHeader>

        <dl className="grid grid-cols-4 gap-2 text-center">
          {[
            { label: "Done", value: String(summary.done) },
            { label: "Partly", value: String(summary.partly) },
            { label: "Missed", value: String(summary.missed) },
            { label: "Rate", value: summary.rate === null ? "—" : `${summary.rate}%` },
          ].map((s) => (
            <div key={s.label} className="rounded-lg bg-muted/50 px-2 py-2.5">
              <dt className="text-xs text-muted-foreground">{s.label}</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums">{s.value}</dd>
            </div>
          ))}
        </dl>

        <p className="-mt-2 text-sm text-muted-foreground">
          Current streak{" "}
          <strong className="font-semibold text-foreground tabular-nums">
            {h.stats.currentStreak} {h.stats.currentStreak === 1 ? "day" : "days"}
          </strong>
          {" · "}Best{" "}
          <strong className="font-semibold text-foreground tabular-nums">
            {h.stats.bestStreak} {h.stats.bestStreak === 1 ? "day" : "days"}
          </strong>
        </p>

        {logs.isPending && <Skeleton className="h-56 w-full" />}
        {logs.isError && <ErrorState error={logs.error} onRetry={() => void logs.refetch()} />}

        {logs.data &&
          months.map(([key, dates]) => (
            <section key={key} className="space-y-2">
              <h3 className="text-sm font-semibold">{monthTitle(key)}</h3>
              <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] text-muted-foreground">
                {WEEKDAYS.map((w) => (
                  <span key={w}>{w}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {/* Pad the first week so each day sits under its weekday. */}
                {Array.from({ length: new Date(ms(dates[0]!)).getUTCDay() }).map((_, i) => (
                  <span key={`pad-${i}`} aria-hidden />
                ))}
                {dates.map((d) => {
                  const cell = cellFor(d);
                  const log = byDate.get(d);
                  const tappable = d <= today;
                  const showCount = isCount && log?.value !== null && log?.value !== undefined;
                  return (
                    <button
                      key={d}
                      type="button"
                      disabled={!tappable || toggle.isPending}
                      onClick={() => tapDay(d)}
                      aria-label={`${longDate(d)}: ${CELL[cell].label}${showCount ? `, ${log!.value} ${unit}` : ""}`}
                      className={`flex min-h-12 flex-col items-center justify-center rounded-lg text-[13px] tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default md:min-h-10 ${CELL[cell].cls} ${tappable ? "hover:opacity-80" : ""}`}
                    >
                      <span className="leading-none">{Number(d.slice(8))}</span>
                      {showCount && (
                        <span className="mt-1 text-[11px] font-semibold leading-none">
                          {log!.value}
                          {h.targetValue ? `/${h.targetValue}` : ""}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}

        {editing && isCount && (
          <div className="space-y-3 rounded-xl border bg-card p-4">
            <p className="text-sm font-medium">
              {longDate(editing.date)}: how many {unit}?
              {h.targetValue ? <span className="font-normal text-muted-foreground"> · goal {h.targetValue}</span> : null}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={1_000_000}
                aria-label={`Number of ${unit}`}
                className="w-24 tabular-nums"
                value={editing.value}
                onChange={(e) => setEditing({ ...editing, value: e.target.value })}
              />
              <Button variant="raised" size="sm" loading={saveCount.isPending} onClick={saveEditing}>
                Save
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={clearCount.isPending}
                onClick={() => clearCount.mutate(editing.date)}
              >
                Clear day
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>
                Close
              </Button>
            </div>
          </div>
        )}

        <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground" aria-label="Legend">
          {LEGEND.map(({ cell, text }) => (
            <li key={cell} className="flex items-center gap-1.5">
              <span
                className={`inline-block size-3 rounded-sm ${cell === "rest" ? "bg-muted" : CELL[cell].cls}`}
                aria-hidden
              />
              {text}
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
