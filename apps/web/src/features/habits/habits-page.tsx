import type { HabitDto, HabitLogStatus } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Flame, History, Minus, Plus, SkipForward, Trash2, Undo2, X, Repeat } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { useOpenNew } from "@/hooks/use-open-new";
import { Checkbox } from "@/components/ui/checkbox";
import { RowMenu } from "@/components/shared/row-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/features/planning/confirm-dialog";
import { ApiError } from "@/lib/api";
import { applyOptimistic, mapList, settle } from "@/lib/optimistic";
import { withLog } from "./habit-log";
import { HabitForm } from "./habit-form";
import { HabitHistory } from "./habit-history";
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

const unitOf = (h: HabitDto) => h.unit ?? (h.trackingType === "duration" ? "min" : "times");
const countToday = (h: HabitDto) => (h.todayLog?.status === "skipped" ? 0 : (h.todayLog?.value ?? 0));
/** The amount that counts as "done" when you tick a counted habit without typing a number. */
const doneValue = (h: HabitDto) => h.targetValue ?? 1;
/** Small goals (up to 7, like 5 prayers) get one checkbox each; bigger ones keep a counter. */
const boxGoal = (h: HabitDto) =>
  h.trackingType === "quantity" && h.targetValue && h.targetValue <= 7 ? h.targetValue : 0;

const PRAYERS = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"] as const;
/** A five-a-day habit named like a prayer gets the five prayers by name, each ticked on its own. */
const isPrayerHabit = (h: HabitDto) =>
  boxGoal(h) === PRAYERS.length && /namaz|salah|salat|prayer|নামাজ|সালাত/i.test(`${h.title} ${h.unit ?? ""}`);
/**
 * Which prayers are done today. The count lives in the log's value (so "done" works like any counted habit) and
 * the names in its note. A log with a count but no names (older, or from tapping a past day) counts the first N.
 */
function donePrayers(h: HabitDto): Set<string> {
  if (h.todayLog?.status === "skipped") return new Set();
  const named = (h.todayLog?.note ?? "")
    .split(",")
    .map((n) => n.trim())
    .filter((n): n is (typeof PRAYERS)[number] => (PRAYERS as readonly string[]).includes(n));
  if (named.length > 0) return new Set(named);
  return new Set(PRAYERS.slice(0, Math.min(countToday(h), PRAYERS.length)));
}

/** Logs or removes a check-in for any day (today by default). */
function useLogDay(h: HabitDto, date?: string) {
  const qc = useQueryClient();
  const day = date ?? h.recent[h.recent.length - 1]!.date;
  // Optimistic: the tick shows at once; if the server refuses it is put back and an error is shown.
  const patch = (body: Parameters<typeof logHabit>[2] | null) =>
    applyOptimistic(qc, ["habits"], (d) =>
      mapList<HabitDto>(d, (all) => all.map((x) => (x.id === h.id ? withLog(x, day, body) : x))),
    );
  const log = useMutation({
    mutationKey: ["habits", "log"],
    mutationFn: (body: Parameters<typeof logHabit>[2]) => logHabit(h.id, day, body),
    onMutate: (body) => patch(body),
    onError: (e, _body, rollback) => {
      rollback?.();
      fail(e);
    },
    onSettled: () => settle(qc, ["habits", "log"], ["habits"]),
  });
  const unlog = useMutation({
    mutationKey: ["habits", "log"],
    mutationFn: () => unlogHabit(h.id, day),
    onMutate: () => patch(null),
    onError: (e, _v, rollback) => {
      rollback?.();
      fail(e);
    },
    onSettled: () => settle(qc, ["habits", "log"], ["habits"]),
  });
  // Not disabled while saving: a tap is already on screen, and the next tap should work straight away.
  return { log, unlog, busy: false };
}

const WEEKDAY = ["S", "M", "T", "W", "T", "F", "S"];
const weekdayOf = (iso: string) => WEEKDAY[new Date(`${iso}T00:00:00Z`).getUTCDay()]!;

/** One past day in the week strip. Tapping a missed or skipped day marks it done; tapping a done day undoes it. */
function PastDay({ h, d }: { h: HabitDto; d: HabitDto["recent"][number] }) {
  const { log, unlog, busy } = useLogDay(h, d.date);
  const today = h.recent[h.recent.length - 1]!.date;
  const kind = d.status ?? (!d.scheduled ? "off" : d.date < today ? "missed" : "pending");
  const { icon: Icon, label, cls } = SYMBOL[kind];
  const cell = `flex size-7 items-center justify-center rounded-md sm:size-8 ${cls}`;
  const ring = d.date === today ? " ring-2 ring-primary/40" : "";
  const editable =
    d.date < today &&
    h.trackingType !== "duration" &&
    (d.scheduled || d.status !== null) &&
    d.status !== "incomplete";
  const content = (
    <>
      <Icon className="size-4" aria-hidden />
      <span className="sr-only">{`${d.date}: ${label}`}</span>
    </>
  );
  if (!editable)
    return (
      <span className={cell + ring} title={`${d.date}: ${label}`}>
        {content}
      </span>
    );
  const done = d.status === "completed";
  return (
    <button
      type="button"
      disabled={busy}
      aria-label={`${done ? "Undo" : "Mark done"}: ${h.title} on ${d.date} (${label})`}
      title={done ? `${d.date}: done. Tap to undo` : `${d.date}: ${label}. Tap to mark done`}
      className={`${cell} cursor-pointer transition-opacity hover:opacity-80 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50`}
      onClick={() =>
        done
          ? unlog.mutate()
          : log.mutate(h.trackingType === "quantity" ? { value: doneValue(h) } : { status: "completed" })
      }
    >
      {content}
    </button>
  );
}

/** The last 7 days with weekday letters. Past days can be fixed with a tap; every cell has an icon and hidden text. */
function WeekStrip({ h }: { h: HabitDto }) {
  return (
    <ol className="flex gap-1 sm:gap-1.5" aria-label={`${h.title}: last 7 days`}>
      {h.recent.map((d) => (
        <li key={d.date} className="flex flex-col items-center gap-1">
          <span
            className={`text-[11px] leading-none ${d.date === h.recent[h.recent.length - 1]!.date ? "font-semibold text-foreground" : "text-muted-foreground"}`}
            aria-hidden
          >
            {weekdayOf(d.date)}
          </span>
          <PastDay h={h} d={d} />
        </li>
      ))}
    </ol>
  );
}

/** A big, easy-to-hit checkbox (the tap area is 40-44px; the box itself is 24px), with an optional name under it. */
function Tick({
  checked,
  label,
  caption,
  busy,
  onChange,
}: {
  checked: boolean;
  label: string;
  caption?: string;
  busy?: boolean;
  onChange: () => void;
}) {
  const box = (
    <span className="flex size-10 shrink-0 items-center justify-center sm:size-11 md:size-9">
      <Checkbox
        checked={checked}
        disabled={busy}
        aria-label={label}
        className="size-6 rounded-md border-2 [&_svg]:size-4"
        onCheckedChange={onChange}
      />
    </span>
  );
  if (!caption) return box;
  return (
    <span className="flex cursor-pointer flex-col items-center">
      {box}
      <span className={`-mt-1 text-xs ${checked ? "font-medium text-foreground" : "text-muted-foreground"}`}>
        {caption}
      </span>
    </span>
  );
}

/** Today's check-in: a checkbox, one checkbox per count for small goals, or a counter / minutes box for the rest. */
function TodayControl({ h }: { h: HabitDto }) {
  const { log, unlog, busy } = useLogDay(h);
  const [minutes, setMinutes] = useState("");
  const status = h.todayLog?.status;
  if (!h.todayScheduled) return <p className="text-sm text-muted-foreground">Not scheduled today</p>;
  if (status === "skipped")
    return (
      <div className="flex items-center gap-2">
        <p className="text-sm text-muted-foreground">Skipped today</p>
        <Button variant="outline" size="sm" onClick={() => unlog.mutate()}>
          <Undo2 aria-hidden /> Undo
        </Button>
      </div>
    );

  if (h.trackingType === "yes_no") {
    const done = status === "completed";
    return (
      <Tick
        checked={done}
        busy={busy}
        label={h.title}
        onChange={() => (done ? unlog.mutate() : log.mutate({ status: "completed" }))}
      />
    );
  }

  if (h.trackingType === "quantity") {
    const count = countToday(h);
    const boxes = boxGoal(h);
    if (boxes === 1)
      return (
        <Tick
          checked={count >= 1}
          busy={busy}
          label={h.title}
          onChange={() => (count >= 1 ? unlog.mutate() : log.mutate({ value: 1 }))}
        />
      );
    if (isPrayerHabit(h)) {
      const done = donePrayers(h);
      const toggle = (name: string) => {
        const next = new Set(done);
        if (!next.delete(name)) next.add(name);
        if (next.size === 0) return unlog.mutate();
        log.mutate({ value: next.size, note: PRAYERS.filter((p) => next.has(p)).join(",") });
      };
      return (
        <div>
          <div className="grid max-w-sm grid-cols-5">
            {PRAYERS.map((name) => (
              <label key={name} className="contents">
                <Tick
                  checked={done.has(name)}
                  busy={busy}
                  label={`${h.title}: ${name}`}
                  caption={name}
                  onChange={() => toggle(name)}
                />
              </label>
            ))}
          </div>
          <p className="mt-1 text-sm text-muted-foreground tabular-nums" aria-live="polite">
            {done.size} of {PRAYERS.length} {unitOf(h)} today
          </p>
        </div>
      );
    }
    if (boxes > 1)
      return (
        <div>
          <div className="flex flex-wrap items-center">
            {Array.from({ length: boxes }, (_, i) => (
              <Tick
                key={i}
                checked={i < count}
                busy={busy}
                label={`${h.title}: ${i + 1} of ${boxes}`}
                // Tick up to this box; tapping the last ticked box takes one away.
                onChange={() => {
                  const next = i + 1 === count ? i : i + 1;
                  return next === 0 ? unlog.mutate() : log.mutate({ value: next });
                }}
              />
            ))}
          </div>
          <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
            {Math.min(count, boxes)} of {boxes} {unitOf(h)} today
          </p>
        </div>
      );
    // Bigger or open-ended counts: add one at a time.
    const goal = h.targetValue;
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Button
            variant={status === "completed" ? "default" : "outline"}
            size="icon"
            aria-label={`Add one to ${h.title}`}
            onClick={() => log.mutate({ value: count + 1 })}
          >
            {status === "completed" ? <Check aria-hidden /> : <Plus aria-hidden />}
          </Button>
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

  // duration: type the minutes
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
        className="h-9 w-28"
        value={minutes}
        onChange={(e) => setMinutes(e.target.value)}
      />
      <Button type="submit" size="sm" aria-label={`Save ${h.title}`} loading={busy} disabled={minutes === ""}>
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

function HabitRow({ h, onDelete }: { h: HabitDto; onDelete: () => void }) {
  const { log, busy } = useLogDay(h);
  const [historyOpen, setHistoryOpen] = useState(false);
  const canSkip = h.todayScheduled && !h.todayLog;
  // One checkbox sits inline beside the title, like a to-do; several go on their own line below it.
  const inline =
    h.todayScheduled && h.todayLog?.status !== "skipped" && (h.trackingType === "yes_no" || boxGoal(h) === 1);
  return (
    <li className="space-y-3 py-4">
      <div className="flex items-start gap-1">
        {inline && <TodayControl h={h} />}
        <div className="min-w-0 flex-1 space-y-1 pt-0.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 md:min-h-9">
            <p className="font-medium">{h.title}</p>
            {h.stats.currentStreak > 0 && (
              <span
                className="inline-flex items-center gap-1 text-sm text-muted-foreground"
                title="Current streak"
              >
                <Flame className="size-4 text-warning" aria-hidden />
                {h.stats.currentStreak}-day streak
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            {scheduleLabel(h)}
            {h.targetValue && h.targetValue > 1 ? ` · Goal ${h.targetValue} ${unitOf(h)} a day` : ""}
          </p>
          <p className="text-xs text-muted-foreground/80">
            Started{" "}
            {new Date(`${h.startDate}T00:00:00`).toLocaleDateString(undefined, {
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
          </p>
          {!inline && <TodayControl h={h} />}
        </div>
        <RowMenu
          label={h.title}
          actions={[
            { label: "View history", icon: History, onSelect: () => setHistoryOpen(true) },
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
      <HabitHistory h={h} open={historyOpen} onOpenChange={setHistoryOpen} />
      <div className={inline ? "sm:pl-12 md:pl-10" : ""}>
        <WeekStrip h={h} />
        <p className="mt-2 text-sm text-muted-foreground">
          Best streak {h.stats.bestStreak} · Last 30 days:{" "}
          <strong className="font-medium text-foreground">
            {h.stats.adherence === null ? "No data yet" : `${Math.round(h.stats.adherence * 100)}%`}
          </strong>
        </p>
      </div>
    </li>
  );
}

/** "3 of 7 done today" plus how the week went. Skipped and unscheduled days never count against you. */
function TodaySummary({ habits }: { habits: HabitDto[] }) {
  const due = habits.filter((h) => h.todayScheduled && h.todayLog?.status !== "skipped");
  const today = habits[0]?.recent[habits[0].recent.length - 1]?.date;
  // This week: every scheduled, unskipped day so far (today counts only once it's done).
  let weekDone = 0;
  let weekDue = 0;
  for (const h of habits)
    for (const d of h.recent) {
      if (!d.scheduled || d.status === "skipped") continue;
      if (d.date === today && d.status !== "completed") continue;
      weekDue += 1;
      if (d.status === "completed") weekDone += 1;
    }
  if (due.length === 0 && weekDue === 0) return null;
  const done = due.filter((h) => h.todayLog?.status === "completed").length;
  return (
    <div className="panel mb-4 space-y-3 p-4">
      {due.length > 0 && (
        <div className="space-y-2">
          <p className="font-medium" aria-live="polite">
            {done === due.length ? "All done for today" : `${done} of ${due.length} done today`}
          </p>
          <Progress value={(done / due.length) * 100} aria-label="Today's habits" />
        </div>
      )}
      {weekDue > 0 && (
        <p className="text-sm text-muted-foreground">
          This week: {weekDone} of {weekDue} check-ins ({Math.round((weekDone / weekDue) * 100)}%)
        </p>
      )}
    </div>
  );
}

export function HabitsPage() {
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  useOpenNew(useCallback(() => setCreating(true), []));
  const [deleting, setDeleting] = useState<HabitDto | null>(null);
  const q = useQuery({ queryKey: ["habits"], queryFn: listHabits });
  const del = useMutation({
    mutationFn: (id: string) => deleteHabit(id),
    // The habit leaves the list at once; it comes back if the server says no.
    onMutate: (id) =>
      applyOptimistic(qc, ["habits"], (d) => mapList<HabitDto>(d, (all) => all.filter((x) => x.id !== id))),
    onSuccess: () => {
      setDeleting(null);
      toast.success("Habit deleted");
    },
    onError: (e, _id, rollback) => {
      rollback?.();
      setDeleting(null);
      fail(e);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: ["habits"] }),
  });

  return (
    <>
      <PageHeader
        title="Habits"
        description="Count things like 5 prayers a day, or tick off a daily run. Skipped and unscheduled days never count against you."
        actions={
          <Button variant="raised" onClick={() => setCreating(true)}>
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
          icon={Repeat}
          title="No habits yet"
          description="Add a habit with the New habit button to start tracking."
        />
      )}
      {q.data && q.data.length > 0 && (
        <>
          <TodaySummary habits={q.data} />
          <ul className="panel divide-y px-4">
            {q.data.map((h) => (
              <HabitRow key={h.id} h={h} onDelete={() => setDeleting(h)} />
            ))}
          </ul>
        </>
      )}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-lg">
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
