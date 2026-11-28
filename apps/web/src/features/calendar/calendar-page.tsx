import type { EventDto } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, PartyPopper, Plus } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ErrorState, PageHeader } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { useOpenNew } from "@/hooks/use-open-new";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthOptional } from "@/features/auth/auth-context";
import { ConfirmDialog } from "@/features/planning/confirm-dialog";
import { listTasks } from "@/features/planning/planning-api";
import { ApiError } from "@/lib/api";
import { addDays, groupByDate, monthGrid, shiftMonth, weekDates, type PlacedTask } from "@/lib/calendar";
import { todayIn } from "@/lib/tz";
import { cn } from "@/lib/cn";
import { deleteEvent, getCalendar } from "./calendar-api";
import { DayAgenda, MonthView, WeekView, type ViewCtx } from "./calendar-views";
import { EventForm } from "./event-form";
import { HolidaysDialog } from "./holidays-dialog";
import { longDate, monthTitle, weekTitle } from "./format";
import { TaskScheduleForm } from "./task-schedule-form";

type View = "day" | "week" | "month";
const VIEWS: { value: View; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];
const EMPTY = { events: [], tasks: [] };

export function CalendarPage() {
  const qc = useQueryClient();
  const auth = useAuthOptional();
  const tz = auth?.preferences?.timezone ?? "Asia/Dhaka";
  const weekStartsOn = auth?.preferences?.weekStartsOn ?? 6;
  const weekend = auth?.preferences?.weekendDays ?? [5, 6];
  const h12 = (auth?.preferences?.timeFormat ?? "H12") === "H12";
  const today = todayIn(tz);

  const [params, setParams] = useSearchParams();
  const view = (VIEWS.find((v) => v.value === params.get("view"))?.value ?? "day") as View;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get("date") ?? "") ? params.get("date")! : today;
  const go = (next: { view?: View; date?: string }) =>
    setParams({ view: next.view ?? view, date: next.date ?? date }, { replace: true });

  const range = useMemo(() => {
    if (view === "day") return { from: date, to: date, days: [date], grid: undefined };
    if (view === "week") {
      const days = weekDates(date, weekStartsOn);
      return { from: days[0]!, to: days[6]!, days, grid: undefined };
    }
    const grid = monthGrid(date.slice(0, 7), weekStartsOn);
    return { from: grid[0]![0]!.date, to: grid[grid.length - 1]![6]!.date, days: [] as string[], grid: grid };
  }, [view, date, weekStartsOn]);

  const q = useQuery({
    queryKey: ["calendar", range.from, range.to],
    queryFn: () => getCalendar(range.from, range.to),
  });
  const showOverdue = view === "day" && date === today;
  const overdueQ = useQuery({
    queryKey: ["tasks", "calendar-overdue"],
    queryFn: () => listTasks({ overdue: true, sort: "dueAt" }),
    enabled: showOverdue,
  });
  const byDate = useMemo(() => (q.data ? groupByDate(q.data, tz) : new Map()), [q.data, tz]);

  const holidayNames = useMemo(() => new Map(q.data?.holidays.map((h) => [h.date, h.name]) ?? []), [q.data]);
  const [holidaysOpen, setHolidaysOpen] = useState(false);
  const [editing, setEditing] = useState<"new" | EventDto | null>(null);
  useOpenNew(useCallback(() => setEditing("new"), []));
  const [deleting, setDeleting] = useState<EventDto | null>(null);
  const [rescheduling, setRescheduling] = useState<PlacedTask | null>(null);
  const del = useMutation({
    mutationFn: (e: EventDto) => deleteEvent(e.id),
    onSuccess: () => {
      setDeleting(null);
      toast.success("Event deleted");
      void qc.invalidateQueries({ queryKey: ["calendar"] });
    },
    onError: (e) => {
      setDeleting(null);
      toast.error(e instanceof ApiError ? e.message : "Couldn't delete the event");
    },
  });

  const ctx: ViewCtx = {
    tz,
    h12,
    today,
    onEditEvent: setEditing,
    onDeleteEvent: setDeleting,
    onRescheduleTask: setRescheduling,
    onOpenDay: (d) => go({ view: "day", date: d }),
    dayOff: (d) => ({
      holiday: holidayNames.get(d),
      weekend: weekend.includes(new Date(`${d}T00:00:00Z`).getUTCDay()),
    }),
  };

  const step = (dir: 1 | -1) =>
    go({
      date:
        view === "day"
          ? addDays(date, dir)
          : view === "week"
            ? addDays(date, 7 * dir)
            : `${shiftMonth(date.slice(0, 7), dir)}-01`,
    });
  const title =
    view === "day" ? longDate(date) : view === "week" ? weekTitle(range.days) : monthTitle(date.slice(0, 7));

  return (
    <>
      <PageHeader
        title="Today & Calendar"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setHolidaysOpen(true)}>
              <PartyPopper aria-hidden /> Holidays
            </Button>
            <Button variant="raised" onClick={() => setEditing("new")}>
              <Plus aria-hidden /> New event
            </Button>
          </div>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border p-0.5" role="group" aria-label="Calendar view">
          {VIEWS.map((v) => (
            <Button
              key={v.value}
              size="sm"
              variant={view === v.value ? "default" : "ghost"}
              aria-pressed={view === v.value}
              onClick={() => go({ view: v.value })}
            >
              {v.label}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Previous" onClick={() => step(-1)}>
            <ChevronLeft aria-hidden />
          </Button>
          <Button variant="outline" size="sm" onClick={() => go({ date: today })}>
            Today
          </Button>
          <Button variant="outline" size="icon" aria-label="Next" onClick={() => step(1)}>
            <ChevronRight aria-hidden />
          </Button>
        </div>
        <h2
          className={cn(
            "text-lg font-semibold tracking-tight",
            date === today && view === "day" && "text-primary",
          )}
          aria-live="polite"
        >
          {title}
        </h2>
      </div>

      {q.isPending && (
        <div className="space-y-2" aria-busy="true">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      )}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}

      {q.data && view === "day" && (
        <div className="space-y-6">
          {showOverdue && (overdueQ.data?.items.length ?? 0) > 0 && (
            <section aria-label="Overdue" className="space-y-2">
              <p className="text-sm font-medium text-destructive">Overdue tasks</p>
              <ul className="space-y-1.5">
                {overdueQ.data!.items.map((t) => (
                  <li
                    key={t.id}
                    className="rounded-lg border border-dashed border-destructive/40 px-3 py-2 text-sm"
                  >
                    <span className="mr-2 text-xs text-muted-foreground">Task</span>
                    {t.title}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <DayAgenda items={byDate.get(date) ?? EMPTY} date={date} ctx={ctx} />
        </div>
      )}
      {q.data && view === "week" && <WeekView days={range.days} byDate={byDate} ctx={ctx} />}
      {q.data && view === "month" && range.grid && (
        <MonthView grid={range.grid} byDate={byDate} weekStartsOn={weekStartsOn} ctx={ctx} />
      )}

      <HolidaysDialog
        open={holidaysOpen}
        onOpenChange={setHolidaysOpen}
        initialYear={Number(date.slice(0, 4))}
      />

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "New event" : "Edit event"}</DialogTitle>
            <DialogDescription>Times are in your time zone ({tz}).</DialogDescription>
          </DialogHeader>
          {editing && (
            <EventForm
              event={editing === "new" ? undefined : editing}
              date={date}
              tz={tz}
              onSaved={(saved) => {
                toast.success(editing === "new" ? "Event created" : "Event updated");
                if (saved.overlaps.length > 0)
                  toast.warning(
                    `Heads up: this overlaps with ${saved.overlaps.map((o) => o.title).join(", ")}`,
                  );
                setEditing(null);
              }}
              onClose={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={rescheduling !== null} onOpenChange={(o) => !o && setRescheduling(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Reschedule task</DialogTitle>
            <DialogDescription>
              {rescheduling?.title}. This changes the task's dates; it doesn't create another task.
            </DialogDescription>
          </DialogHeader>
          {rescheduling && (
            <TaskScheduleForm
              task={rescheduling}
              tz={tz}
              onSaved={() => {
                toast.success("Task rescheduled");
                setRescheduling(null);
              }}
              onClose={() => setRescheduling(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this event?"
        description={deleting ? `“${deleting.title}” will be removed from your calendar.` : undefined}
        confirmLabel="Delete"
        loading={del.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && del.mutate(deleting)}
      />
    </>
  );
}
