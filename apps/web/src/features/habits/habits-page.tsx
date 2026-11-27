import type { HabitDto, HabitLogStatus } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Flame, Minus, Plus, SkipForward, Trash2, Undo2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { RowMenu } from "@/components/shared/row-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/features/planning/confirm-dialog";
import { ApiError } from "@/lib/api";
import { HabitForm } from "./habit-form";
import { deleteHabit, listHabits, logHabit, unlogHabit } from "./habits-api";

const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Something went wrong");

function scheduleLabel(h: HabitDto): string {
  const s = h.schedule;
  if (s.kind === "daily") return "Every day";
  if (s.kind === "every_n_days") return `Every ${s.n} days`;
  return s.days.map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(", ");
}

const SYMBOL: Record<
  HabitLogStatus | "missed" | "off" | "pending",
  { icon: typeof Check; label: string; cls: string }
> = {
  completed: { icon: Check, label: "done", cls: "bg-primary text-primary-foreground" },
  skipped: { icon: SkipForward, label: "skipped", cls: "bg-muted text-muted-foreground" },
  incomplete: { icon: Minus, label: "partly done", cls: "bg-warning-soft text-warning" },
  missed: { icon: X, label: "missed", cls: "bg-danger-soft text-danger" },
  off: { icon: Minus, label: "not scheduled", cls: "text-muted-foreground/50" },
  pending: { icon: Minus, label: "to do", cls: "border text-muted-foreground" },
};

/** Last 7 days. Each cell has an icon and hidden text, so status is never colour alone. */
function WeekStrip({ h }: { h: HabitDto }) {
  const today = h.recent[h.recent.length - 1]!.date;
  return (
    <ol className="flex gap-1" aria-label={`${h.title}: last 7 days`}>
      {h.recent.map((d) => {
        const kind = d.status ?? (!d.scheduled ? "off" : d.date < today ? "missed" : "pending");
        const { icon: Icon, label, cls } = SYMBOL[kind];
        return (
          <li
            key={d.date}
            className={`flex size-6 items-center justify-center rounded-md ${cls}`}
            title={`${d.date}: ${label}`}
          >
            <Icon className="size-3.5" aria-hidden />
            <span className="sr-only">{`${d.date}: ${label}`}</span>
          </li>
        );
      })}
    </ol>
  );
}

function useToday(h: HabitDto) {
  const qc = useQueryClient();
  const today = h.recent[h.recent.length - 1]!.date;
  const refresh = () => void qc.invalidateQueries({ queryKey: ["habits"] });
  const log = useMutation({
    mutationFn: (body: Parameters<typeof logHabit>[2]) => logHabit(h.id, today, body),
    onSuccess: refresh,
    onError: fail,
  });
  const unlog = useMutation({ mutationFn: () => unlogHabit(h.id, today), onSuccess: refresh, onError: fail });
  return { log, unlog, busy: log.isPending || unlog.isPending };
}

const unitOf = (h: HabitDto) => h.unit ?? (h.trackingType === "duration" ? "min" : "times");
const countToday = (h: HabitDto) => (h.todayLog?.status === "skipped" ? 0 : (h.todayLog?.value ?? 0));

/** The big round control on the left of a row: one tap does the main thing. */
function Control({ h }: { h: HabitDto }) {
  const { log, unlog, busy } = useToday(h);
  const round = "size-11 shrink-0 rounded-full";
  if (!h.todayScheduled)
    return (
      <span className={`${round} flex items-center justify-center border text-muted-foreground/50`}>
        <Minus className="size-4" aria-hidden />
      </span>
    );
  const status = h.todayLog?.status;
  if (status === "skipped")
    return (
      <Button
        variant="outline"
        className={round}
        aria-label={`Undo ${h.title}`}
        loading={unlog.isPending}
        onClick={() => unlog.mutate()}
      >
        <Undo2 aria-hidden />
      </Button>
    );
  if (h.trackingType === "quantity") {
    const count = countToday(h);
    return (
      <Button
        className={round}
        variant={status === "completed" ? "default" : "outline"}
        aria-label={`Add one to ${h.title}`}
        loading={log.isPending}
        disabled={busy}
        onClick={() => log.mutate({ value: count + 1 })}
      >
        {status === "completed" ? <Check aria-hidden /> : <Plus aria-hidden />}
      </Button>
    );
  }
  if (h.trackingType === "yes_no") {
    const done = status === "completed";
    return (
      <Button
        className={round}
        variant={done ? "default" : "outline"}
        aria-label={done ? `Undo ${h.title}` : `Mark ${h.title} done`}
        aria-pressed={done}
        loading={busy}
        onClick={() => (done ? unlog.mutate() : log.mutate({ status: "completed" }))}
      >
        <Check aria-hidden />
      </Button>
    );
  }
  // duration: the input below does the work; this just shows the state
  return (
    <span
      className={`${round} flex items-center justify-center ${status === "completed" ? "bg-primary text-primary-foreground" : "border text-muted-foreground"}`}
    >
      <Check className="size-4" aria-hidden />
    </span>
  );
}

/** Quiet second line under the title: today's progress, plus the minus / minutes input where needed. */
function TodayLine({ h }: { h: HabitDto }) {
  const { log, unlog, busy } = useToday(h);
  const [minutes, setMinutes] = useState("");
  if (!h.todayScheduled) return <p className="text-sm text-muted-foreground">Not scheduled today</p>;
  if (h.todayLog?.status === "skipped") return <p className="text-sm text-muted-foreground">Skipped today</p>;

  if (h.trackingType === "quantity") {
    const count = countToday(h);
    const goal = h.targetValue;
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <p className="text-sm tabular-nums" aria-live="polite">
            <strong className="font-medium">
              {count}
              {goal ? ` / ${goal}` : ""}
            </strong>{" "}
            <span className="text-muted-foreground">{unitOf(h)} today</span>
          </p>
          {count > 0 && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove one from ${h.title}`}
              disabled={busy}
              onClick={() => (count - 1 <= 0 ? unlog.mutate() : log.mutate({ value: count - 1 }))}
            >
              <Minus aria-hidden />
            </Button>
          )}
        </div>
        {goal ? (
          <Progress
            value={Math.min(100, (count / goal) * 100)}
            aria-label={`${h.title} progress`}
            className="h-1.5 max-w-48"
          />
        ) : null}
      </div>
    );
  }
  if (h.trackingType === "duration") {
    const done = h.todayLog?.value;
    return (
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (minutes !== "" && Number(minutes) >= 0) {
            log.mutate({ value: Number(minutes) });
            setMinutes("");
          }
        }}
      >
        <Input
          type="number"
          min={0}
          inputMode="numeric"
          aria-label={`${h.title} amount (min)`}
          placeholder={h.targetValue ? `min of ${h.targetValue}` : "minutes"}
          className="h-8 w-28"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
        />
        <Button
          type="submit"
          size="sm"
          aria-label={`Save ${h.title}`}
          loading={busy}
          disabled={minutes === ""}
        >
          Save
        </Button>
        {done != null && (
          <span className="text-sm text-muted-foreground">
            {done}
            {h.targetValue ? ` / ${h.targetValue}` : ""} min today
          </span>
        )}
      </form>
    );
  }
  return (
    <p className="text-sm text-muted-foreground">
      {h.todayLog?.status === "completed" ? "Done today" : "Tap the circle when done"}
    </p>
  );
}

function HabitRow({ h, onDelete }: { h: HabitDto; onDelete: () => void }) {
  const { log, busy } = useToday(h);
  const [open, setOpen] = useState(false);
  const canSkip = h.todayScheduled && !h.todayLog;
  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <Control h={h} />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="truncate font-medium">{h.title}</p>
          <TodayLine h={h} />
        </div>
        <span
          className="inline-flex shrink-0 items-center gap-1 text-sm text-muted-foreground"
          title="Current streak"
        >
          <Flame className="size-4" aria-hidden />
          {h.stats.currentStreak > 0 ? `${h.stats.currentStreak}-day streak` : "No streak yet"}
        </span>
        <Button
          variant="ghost"
          size="icon"
          aria-expanded={open}
          aria-label={`${open ? "Hide" : "Show"} details for ${h.title}`}
          onClick={() => setOpen((v) => !v)}
        >
          <ChevronDown className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </Button>
        <RowMenu
          label={h.title}
          actions={[
            ...(canSkip
              ? [
                  {
                    label: "Skip today",
                    icon: SkipForward,
                    onSelect: () => !busy && log.mutate({ status: "skipped" }),
                  },
                ]
              : []),
            { label: "Delete", icon: Trash2, destructive: true, separated: canSkip, onSelect: onDelete },
          ]}
        />
      </div>
      {open && (
        <div className="mt-3 ml-14 space-y-2 text-sm text-muted-foreground">
          <p>
            {scheduleLabel(h)}
            {h.targetValue ? ` · Goal ${h.targetValue} ${unitOf(h)} a day` : ""}
          </p>
          <p>
            Best streak {h.stats.bestStreak} · 30 days:{" "}
            <strong className="font-medium text-foreground">
              {h.stats.adherence === null ? "No data yet" : `${Math.round(h.stats.adherence * 100)}%`}
            </strong>
          </p>
          <WeekStrip h={h} />
        </div>
      )}
    </li>
  );
}

/** "3 of 7 done today": skipped and unscheduled habits don't count against you. */
function TodaySummary({ habits }: { habits: HabitDto[] }) {
  const due = habits.filter((h) => h.todayScheduled && h.todayLog?.status !== "skipped");
  if (due.length === 0) return null;
  const done = due.filter((h) => h.todayLog?.status === "completed").length;
  return (
    <div className="mb-2 space-y-2 rounded-lg border p-4">
      <p className="font-medium" aria-live="polite">
        {done === due.length ? "All done for today" : `${done} of ${due.length} done today`}
      </p>
      <Progress value={(done / due.length) * 100} aria-label="Today's habits" />
    </div>
  );
}

export function HabitsPage() {
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<HabitDto | null>(null);
  const q = useQuery({ queryKey: ["habits"], queryFn: listHabits });
  const del = useMutation({
    mutationFn: (id: string) => deleteHabit(id),
    onSuccess: () => {
      setDeleting(null);
      toast.success("Habit deleted");
      void qc.invalidateQueries({ queryKey: ["habits"] });
    },
    onError: (e) => {
      setDeleting(null);
      fail(e);
    },
  });

  return (
    <>
      <PageHeader
        title="Habits"
        description="Count things like 5 prayers a day, or tick off a daily run. Skipped and unscheduled days never count against you."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden /> New habit
          </Button>
        }
      />
      {q.isPending && (
        <div data-testid="habits-loading" className="space-y-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      )}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && q.data.length === 0 && (
        <EmptyState
          title="No habits yet"
          description="Add a habit with the New habit button to start tracking."
        />
      )}
      {q.data && q.data.length > 0 && (
        <>
          <TodaySummary habits={q.data} />
          <ul className="divide-y border-y">
            {q.data.map((h) => (
              <HabitRow key={h.id} h={h} onDelete={() => setDeleting(h)} />
            ))}
          </ul>
        </>
      )}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New habit</DialogTitle>
            <DialogDescription>Choose how you track it and which days it applies to.</DialogDescription>
          </DialogHeader>
          <HabitForm
            onSaved={() => {
              toast.success("Habit created");
              setCreating(false);
            }}
            onClose={() => setCreating(false)}
          />
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this habit?"
        description="It will be removed from your list. Your history is kept in the database until you delete your data."
        confirmLabel="Delete"
        loading={del.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && del.mutate(deleting.id)}
      />
    </>
  );
}
