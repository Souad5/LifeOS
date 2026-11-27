import type { EventDto } from "@lifeos/shared";
import { CalendarDays, CheckSquare, MapPin, PartyPopper, Pencil, Trash2, CalendarClock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { DayItems, GridDay, PlacedTask } from "@/lib/calendar";
import { shortDate, time } from "./format";

export interface ViewCtx {
  tz: string;
  h12: boolean;
  today: string;
  onEditEvent: (e: EventDto) => void;
  onDeleteEvent: (e: EventDto) => void;
  onRescheduleTask: (t: PlacedTask) => void;
  onOpenDay: (date: string) => void;
  /** Why a day is a day off: a holiday name, the weekend, or neither. */
  dayOff: (date: string) => { holiday?: string; weekend: boolean };
}

const eventTime = (e: EventDto, ctx: ViewCtx) =>
  e.allDay ? "All day" : `${time(e.startsAt!, ctx.tz, ctx.h12)} – ${time(e.endsAt!, ctx.tz, ctx.h12)}`;

const taskTime = (t: PlacedTask, ctx: ViewCtx) =>
  t.at === "scheduled"
    ? `Scheduled ${time(t.scheduledStartAt!, ctx.tz, ctx.h12)}${t.scheduledEndAt ? ` – ${time(t.scheduledEndAt, ctx.tz, ctx.h12)}` : ""}`
    : `Due ${time(t.dueAt!, ctx.tz, ctx.h12)}`;

/** Events and tasks are different things, so each says so in words and with its own icon, not just colour. */
function EventRow({ e, ctx, compact }: { e: EventDto; ctx: ViewCtx; compact?: boolean }) {
  return (
    <li className="flex flex-wrap items-start gap-2 rounded-lg border-l-4 border-l-primary bg-brand-soft px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          <Badge variant="outline" className="gap-1 bg-background">
            <CalendarDays className="size-3" aria-hidden /> Event
          </Badge>
          {e.title}
        </p>
        <p className="text-xs text-muted-foreground">{eventTime(e, ctx)}</p>
        {e.location && (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="size-3" aria-hidden />
            {e.location}
          </p>
        )}
        {!compact && e.description && <p className="mt-1 text-xs text-muted-foreground">{e.description}</p>}
      </div>
      <div className="flex gap-0.5">
        <Button variant="ghost" size="icon" aria-label={`Edit ${e.title}`} onClick={() => ctx.onEditEvent(e)}>
          <Pencil aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Delete ${e.title}`}
          onClick={() => ctx.onDeleteEvent(e)}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>
    </li>
  );
}

function TaskRow({ t, ctx }: { t: PlacedTask; ctx: ViewCtx }) {
  const done = t.status === "completed";
  return (
    <li className="flex flex-wrap items-start gap-2 rounded-lg border border-dashed px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          <Badge variant="secondary" className="gap-1">
            <CheckSquare className="size-3" aria-hidden /> Task
          </Badge>
          <span className={done ? "text-muted-foreground line-through" : undefined}>{t.title}</span>
          {done && <span className="text-xs font-normal text-muted-foreground">(done)</span>}
        </p>
        <p className={cn("text-xs", t.overdue ? "font-medium text-destructive" : "text-muted-foreground")}>
          {taskTime(t, ctx)}
          {t.overdue && " · Overdue"}
        </p>
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Reschedule ${t.title}`}
        onClick={() => ctx.onRescheduleTask(t)}
      >
        <CalendarClock aria-hidden />
      </Button>
    </li>
  );
}

function DayOffBadge({ date, ctx }: { date: string; ctx: ViewCtx }) {
  const off = ctx.dayOff(date);
  if (!off.holiday && !off.weekend) return null;
  return (
    <p className="flex items-center gap-1.5 text-sm font-medium text-warning">
      <PartyPopper className="size-4" aria-hidden />
      {off.holiday ? `Holiday: ${off.holiday}` : "Weekend"}
      {off.holiday && off.weekend ? " (also a weekend)" : ""}
    </p>
  );
}

export function DayAgenda({ items, date, ctx }: { items: DayItems; date: string; ctx: ViewCtx }) {
  if (items.events.length === 0 && items.tasks.length === 0) {
    return (
      <div className="space-y-3">
        <DayOffBadge date={date} ctx={ctx} />
        <p className="rounded-xl bg-muted/50 px-4 py-10 text-center text-sm text-muted-foreground">
          Nothing scheduled for this day
        </p>
      </div>
    );
  }
  return (
    <ul className="space-y-2">
      <li className="empty:hidden">
        <DayOffBadge date={date} ctx={ctx} />
      </li>
      {items.events.map((e) => (
        <EventRow key={e.id} e={e} ctx={ctx} />
      ))}
      {items.tasks.map((t) => (
        <TaskRow key={`${t.id}-${t.at}`} t={t} ctx={ctx} />
      ))}
    </ul>
  );
}

export function WeekView({
  days,
  byDate,
  ctx,
}: {
  days: string[];
  byDate: Map<string, DayItems>;
  ctx: ViewCtx;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-7">
      {days.map((d) => {
        const items = byDate.get(d) ?? { events: [], tasks: [] };
        const isToday = d === ctx.today;
        const off = ctx.dayOff(d);
        return (
          <section
            key={d}
            aria-label={shortDate(d)}
            className={cn(
              "rounded-xl border bg-card p-2.5",
              (off.holiday || off.weekend) && "bg-warning-soft/60",
              isToday && "ring-2 ring-primary/40",
            )}
          >
            <h3 className="mb-2 text-sm font-semibold">
              <button className="hover:underline" onClick={() => ctx.onOpenDay(d)}>
                {shortDate(d)}
              </button>
              {isToday && <span className="ml-1.5 text-xs font-normal text-primary">Today</span>}
            </h3>
            {(off.holiday || off.weekend) && (
              <p className="mb-2 flex items-center gap-1 text-xs font-medium text-warning">
                <PartyPopper className="size-3" aria-hidden />
                {off.holiday ?? "Weekend"}
              </p>
            )}
            {items.events.length + items.tasks.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nothing scheduled</p>
            ) : (
              <ul className="space-y-1.5">
                {items.events.map((e) => (
                  <li
                    key={e.id}
                    className="rounded-md border-l-4 border-l-primary bg-brand-soft px-2 py-1 text-xs"
                  >
                    <span className="sr-only">Event: </span>
                    <span className="font-medium">{e.title}</span>
                    <span className="block text-muted-foreground">{eventTime(e, ctx)}</span>
                  </li>
                ))}
                {items.tasks.map((t) => (
                  <li key={`${t.id}-${t.at}`} className="rounded-md border border-dashed px-2 py-1 text-xs">
                    <span className="sr-only">Task: </span>
                    <span
                      className={cn(
                        "font-medium",
                        t.status === "completed" && "text-muted-foreground line-through",
                      )}
                    >
                      {t.title}
                    </span>
                    <span className={cn("block", t.overdue ? "text-destructive" : "text-muted-foreground")}>
                      {taskTime(t, ctx)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function MonthView({
  grid,
  byDate,
  weekStartsOn,
  ctx,
}: {
  grid: GridDay[][];
  byDate: Map<string, DayItems>;
  weekStartsOn: number;
  ctx: ViewCtx;
}) {
  const MAX = 3;
  const label = (date: string, n: number) => {
    const [, m, d] = date.split("-").map(Number) as [number, number, number];
    const month = [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ][m - 1];
    const off = ctx.dayOff(date);
    const why = off.holiday ? `, holiday: ${off.holiday}` : off.weekend ? ", weekend" : "";
    return `${d} ${month}${why}, ${n === 0 ? "no items" : `${n} ${n === 1 ? "item" : "items"}`}`;
  };
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[44rem] rounded-xl border bg-card">
        <div className="grid grid-cols-7 border-b text-center text-xs font-medium text-muted-foreground">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="py-2">
              {WEEKDAY_NAMES[(weekStartsOn + i) % 7]}
            </div>
          ))}
        </div>
        {grid.map((week, wi) => (
          <div key={wi} className="grid grid-cols-7">
            {week.map(({ date, inMonth }) => {
              const items = byDate.get(date) ?? { events: [], tasks: [] };
              const n = items.events.length + items.tasks.length;
              const chips = [
                ...items.events.map((e) => ({ key: e.id, title: e.title, kind: "event" as const })),
                ...items.tasks.map((t) => ({
                  key: `${t.id}-${t.at}`,
                  title: t.title,
                  kind: "task" as const,
                })),
              ];
              return (
                <button
                  key={date}
                  type="button"
                  aria-label={label(date, n)}
                  onClick={() => ctx.onOpenDay(date)}
                  className={cn(
                    "flex min-h-24 flex-col items-stretch gap-1 border-b border-r p-1.5 text-left align-top transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    ctx.dayOff(date).holiday || ctx.dayOff(date).weekend ? "bg-warning-soft/60" : "",
                    !inMonth && "bg-muted/30 text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-6 items-center justify-center rounded-full text-xs font-medium",
                      date === ctx.today && "bg-primary text-primary-foreground",
                    )}
                  >
                    {Number(date.slice(8))}
                  </span>
                  {ctx.dayOff(date).holiday && (
                    <span className="truncate text-[11px] font-medium text-warning">
                      {ctx.dayOff(date).holiday}
                    </span>
                  )}
                  {chips.slice(0, MAX).map((c) => (
                    <span
                      key={c.key}
                      className={cn(
                        "truncate rounded px-1 py-0.5 text-[11px]",
                        c.kind === "event"
                          ? "border-l-2 border-l-primary bg-brand-soft"
                          : "border border-dashed",
                      )}
                    >
                      <span className="sr-only">{c.kind === "event" ? "Event: " : "Task: "}</span>
                      {c.title}
                    </span>
                  ))}
                  {chips.length > MAX && (
                    <span className="text-[11px] text-muted-foreground">+{chips.length - MAX} more</span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
