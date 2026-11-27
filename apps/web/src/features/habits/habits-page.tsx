import type { HabitDto, HabitLogStatus } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Flame, Minus, Plus, SkipForward, Trash2, Undo2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared/page";
import { Badge } from "@/components/ui/badge";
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

/** Counting habits ("5 prayers a day", "8 glasses of water"): tap +1 each time, see progress toward the goal. */
function Counter({ h }: { h: HabitDto }) {
  const qc = useQueryClient();
  const today = h.recent[h.recent.length - 1]!.date;
  const refresh = () => void qc.invalidateQueries({ queryKey: ["habits"] });
  const count = h.todayLog?.status === "skipped" ? 0 : (h.todayLog?.value ?? 0);
  const goal = h.targetValue;
  const unit = h.unit ?? "times";
  const log = useMutation({
    mutationFn: (value: number) => (value <= 0 ? unlogHabit(h.id, today) : logHabit(h.id, today, { value })),
    onSuccess: refresh,
    onError: fail,
  });
  const skip = useMutation({
    mutationFn: () => logHabit(h.id, today, { status: "skipped" }),
    onSuccess: refresh,
    onError: fail,
  });
  const undoSkip = useMutation({
    mutationFn: () => unlogHabit(h.id, today),
    onSuccess: refresh,
    onError: fail,
  });
  const busy = log.isPending || skip.isPending || undoSkip.isPending;

  if (!h.todayScheduled) return <p className="text-sm text-muted-foreground">Not scheduled today</p>;

  if (h.todayLog?.status === "skipped") {
    return (
      <div className="flex items-center gap-2">
        <Badge variant="secondary">Skipped today</Badge>
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Undo ${h.title}`}
          loading={undoSkip.isPending}
          onClick={() => undoSkip.mutate()}
        >
          <Undo2 aria-hidden /> Undo
        </Button>
      </div>
    );
  }

  const reached = goal ? count >= goal : count > 0;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="min-w-32 space-y-1">
        <p className="text-sm font-medium tabular-nums" aria-live="polite">
          {count}
          {goal ? ` / ${goal}` : ""} <span className="font-normal text-muted-foreground">{unit} today</span>
          {reached && goal ? <span className="sr-only"> (goal reached)</span> : null}
        </p>
        {goal ? (
          <Progress
            value={Math.min(100, (count / goal) * 100)}
            aria-label={`${h.title} progress`}
            className="h-1.5"
          />
        ) : null}
      </div>
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="icon"
          aria-label={`Remove one from ${h.title}`}
          disabled={busy || count === 0}
          onClick={() => log.mutate(count - 1)}
        >
          <Minus aria-hidden />
        </Button>
        <Button
          size="sm"
          aria-label={`Add one to ${h.title}`}
          loading={log.isPending}
          disabled={busy}
          onClick={() => log.mutate(count + 1)}
        >
          <Plus aria-hidden /> 1
        </Button>
        {reached && (
          <Badge variant="default">
            <Check aria-hidden className="size-3" /> Done
          </Badge>
        )}
        {count === 0 && (
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Skip ${h.title} today`}
            disabled={busy}
            onClick={() => skip.mutate()}
          >
            <SkipForward aria-hidden /> Skip
          </Button>
        )}
      </div>
    </div>
  );
}

function CheckIn({ h }: { h: HabitDto }) {
  const qc = useQueryClient();
  const today = h.recent[h.recent.length - 1]!.date;
  const refresh = () => void qc.invalidateQueries({ queryKey: ["habits"] });
  const [amount, setAmount] = useState(h.todayLog?.value != null ? String(h.todayLog.value) : "");
  const log = useMutation({
    mutationFn: (body: Parameters<typeof logHabit>[2]) => logHabit(h.id, today, body),
    onSuccess: refresh,
    onError: fail,
  });
  const undo = useMutation({ mutationFn: () => unlogHabit(h.id, today), onSuccess: refresh, onError: fail });

  if (!h.todayScheduled) return <p className="text-sm text-muted-foreground">Not scheduled today</p>;

  if (h.todayLog?.status === "completed" || h.todayLog?.status === "skipped") {
    return (
      <div className="flex items-center gap-2">
        <Badge variant={h.todayLog.status === "completed" ? "default" : "secondary"}>
          {h.todayLog.status === "completed" ? "Done today" : "Skipped today"}
          {h.todayLog.value != null && ` · ${h.todayLog.value}${h.unit ? ` ${h.unit}` : ""}`}
        </Badge>
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Undo ${h.title}`}
          loading={undo.isPending}
          onClick={() => undo.mutate()}
        >
          <Undo2 aria-hidden /> Undo
        </Button>
      </div>
    );
  }

  const skip = (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Skip ${h.title} today`}
      loading={log.isPending}
      onClick={() => log.mutate({ status: "skipped" })}
    >
      <SkipForward aria-hidden /> Skip
    </Button>
  );

  if (h.trackingType === "yes_no") {
    return (
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          aria-label={`Mark ${h.title} done`}
          loading={log.isPending}
          onClick={() => log.mutate({ status: "completed" })}
        >
          <Check aria-hidden /> Done
        </Button>
        {skip}
      </div>
    );
  }

  const unit = h.unit ?? (h.trackingType === "duration" ? "min" : "units");
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (amount !== "" && Number(amount) >= 0) log.mutate({ value: Number(amount) });
      }}
    >
      <Input
        type="number"
        min={0}
        inputMode="numeric"
        aria-label={`${h.title} amount (${unit})`}
        placeholder={h.targetValue ? `of ${h.targetValue}` : unit}
        className="w-28"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />
      <Button
        type="submit"
        size="sm"
        aria-label={`Save ${h.title}`}
        loading={log.isPending}
        disabled={amount === ""}
      >
        Save
      </Button>
      {skip}
    </form>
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
        <ul className="divide-y border-y">
          {q.data.map((h) => (
            <li key={h.id} className="grid gap-3 py-4 md:grid-cols-[1fr_auto] md:items-center">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{h.title}</p>
                  <span className="text-xs text-muted-foreground">{scheduleLabel(h)}</span>
                  {h.targetValue && (
                    <span className="text-xs text-muted-foreground">
                      Goal {h.targetValue} {h.unit ?? (h.trackingType === "quantity" ? "times" : "")} a day
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Flame className="size-4" aria-hidden />
                    {h.stats.currentStreak > 0 ? `${h.stats.currentStreak}-day streak` : "No streak yet"}
                  </span>
                  <span>Best {h.stats.bestStreak}</span>
                  <span className="inline-flex items-center gap-1">
                    30 days:{" "}
                    <strong className="font-medium text-foreground">
                      {h.stats.adherence === null ? "No data yet" : `${Math.round(h.stats.adherence * 100)}%`}
                    </strong>
                  </span>
                </div>
                <WeekStrip h={h} />
              </div>
              <div className="flex flex-wrap items-center gap-2 md:justify-end">
                {h.trackingType === "quantity" ? (
                  <Counter h={h} />
                ) : (
                  <CheckIn key={`${h.id}-${h.todayLog?.status ?? "none"}`} h={h} />
                )}
                <RowMenu
                  label={h.title}
                  actions={[
                    { label: "Delete", icon: Trash2, destructive: true, onSelect: () => setDeleting(h) },
                  ]}
                />
              </div>
            </li>
          ))}
        </ul>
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
