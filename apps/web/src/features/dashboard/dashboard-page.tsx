import { formatMoney, type HabitDto, type TaskDto } from "@lifeos/shared";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Circle, CircleCheck, Flame } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Meter } from "@/components/shared/meter";
import { ErrorState, PageHeader } from "@/components/shared/page";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthOptional } from "@/features/auth/auth-context";
import { getCalendar } from "@/features/calendar/calendar-api";
import { time as fmtTime, shortDate } from "@/features/calendar/format";
import { eventDates, addDays } from "@/lib/calendar";
import { getSummary, listCategories, listDebts, listRecurring } from "@/features/finance/finance-api";
import { listHabits } from "@/features/habits/habits-api";
import { listTasks } from "@/features/planning/planning-api";
import { isDebtOverdue, prettyDate } from "@/features/finance/overdue";
import { todayIn, todayRange } from "@/lib/tz";

const DEFAULT_TZ = "Asia/Dhaka";
const time = (iso: string, tz: string) =>
  new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone: tz }).format(
    new Date(iso),
  );

/** One dashboard section: title, optional count, a "view all" link, and loading / error / empty handled in one place. */
function Widget({
  title,
  to,
  linkLabel,
  count,
  state,
  empty,
  children,
}: {
  title: string;
  to: string;
  linkLabel: string;
  count?: number;
  state: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  empty: { when: boolean; title: string };
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="panel p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          {title}
          {count !== undefined && count > 0 && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
              {count}
            </span>
          )}
        </h2>
        <Link
          to={to}
          className="-mr-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:text-foreground md:min-h-8"
        >
          {linkLabel} <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      {state.isPending && (
        <div className="space-y-2" aria-busy="true">
          <Skeleton className="h-5" />
          <Skeleton className="h-5" />
        </div>
      )}
      {state.isError && <ErrorState error={state.error} onRetry={() => void state.refetch()} />}
      {!state.isPending && !state.isError && empty.when && (
        <p className="py-2 text-sm text-muted-foreground">{empty.title}</p>
      )}
      {!state.isPending && !state.isError && !empty.when && children}
    </section>
  );
}

/** One segment of the "Today" strip: a label, a plain-text fraction, and a thin bar. */
function Progress({
  label,
  done,
  total,
  unit,
  loading,
  to,
}: {
  label: string;
  done: number;
  total: number;
  unit: string;
  loading: boolean;
  to: string;
}) {
  return (
    <Link to={to} className="-m-1 block rounded-lg p-1 transition-colors hover:bg-muted/60">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{label}</span>
        {loading ? (
          <Skeleton className="h-4 w-16" />
        ) : (
          <span className="text-sm tabular-nums text-muted-foreground">
            {total === 0 ? `No ${unit} today` : `${done} / ${total}`}
          </span>
        )}
      </div>
      <Meter
        value={total === 0 ? 0 : done / total}
        tone={total > 0 && done === total ? "accent" : "muted"}
        label={`${label} progress`}
      />
    </Link>
  );
}

const PRIORITY_LABEL: Partial<Record<TaskDto["priority"], string>> = { urgent: "Urgent", high: "High" };

export function DashboardPage() {
  const auth = useAuthOptional();
  const tz = auth?.preferences?.timezone ?? DEFAULT_TZ;
  const range = todayRange(tz);

  const todayQ = useQuery({
    queryKey: ["tasks", "dashboard-today", range.from],
    queryFn: () => listTasks({ dueFrom: range.from, dueTo: range.to, sort: "dueAt" }),
  });
  const overdueQ = useQuery({
    queryKey: ["tasks", "dashboard-overdue"],
    queryFn: () => listTasks({ overdue: true, sort: "dueAt" }),
  });
  const debtsQ = useQuery({ queryKey: ["finance", "debts"], queryFn: listDebts });
  const habitsQ = useQuery({ queryKey: ["habits"], queryFn: listHabits });
  const todayDate = todayIn(tz);
  const weekEnd = addDays(todayDate, 6);
  const eventsQ = useQuery({
    queryKey: ["calendar", todayDate, weekEnd],
    queryFn: () => getCalendar(todayDate, weekEnd),
  });
  const upcoming = (eventsQ.data?.events ?? [])
    .flatMap((e) =>
      eventDates(e, tz)
        .filter((d) => d >= todayDate && d <= weekEnd)
        .map((d) => ({ e, d })),
    )
    .sort((a, b) => a.d.localeCompare(b.d) || (a.e.startsAt ?? "").localeCompare(b.e.startsAt ?? ""));
  const billsQ = useQuery({ queryKey: ["finance", "recurring"], queryFn: listRecurring });
  const dueBills = Array.isArray(billsQ.data) ? billsQ.data.filter((r) => r.due) : [];
  const month = todayDate.slice(0, 7);
  const moneyQ = useQuery({ queryKey: ["finance", "summary", month], queryFn: () => getSummary(month) });
  // Only used to name the budget bars; the widget still works (with a generic name) if this fails.
  const categoriesQ = useQuery({ queryKey: ["finance", "categories"], queryFn: () => listCategories() });
  const categoryName = (id: string) =>
    (Array.isArray(categoriesQ.data) ? categoriesQ.data : []).find((c) => c.id === id)?.name ?? "Budget";

  const overdueDebts = Array.isArray(debtsQ.data)
    ? debtsQ.data.filter((d) => isDebtOverdue(d, todayDate))
    : [];
  const overdueTasks = overdueQ.data?.items ?? [];
  // One state for the Overdue box: loading until both lists arrive, failed if either does.
  const overdueState = {
    isPending: overdueQ.isPending || debtsQ.isPending,
    isError: overdueQ.isError || debtsQ.isError,
    error: overdueQ.error ?? debtsQ.error,
    refetch: () => Promise.all([overdueQ.refetch(), debtsQ.refetch()]),
  };
  const overdueCount = overdueTasks.length + overdueDebts.length;

  const today: TaskDto[] = (todayQ.data?.items ?? []).filter((t) => t.status !== "cancelled");
  const doneToday = today.filter((t) => t.status === "completed").length;
  const scheduled: HabitDto[] = (habitsQ.data ?? []).filter((h) => h.todayScheduled);
  const habitsDone = scheduled.filter((h) => h.todayLog?.status === "completed").length;

  const name = auth?.user?.displayName;
  const dateLabel = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: tz,
  }).format(new Date());

  const budgets = [...(moneyQ.data?.budgets ?? [])].sort(
    (a, b) => (b.percentUsed ?? 0) - (a.percentUsed ?? 0),
  );

  return (
    <>
      <PageHeader title={name ? `Hello, ${name}` : "Dashboard"} description={dateLabel} />

      {/* Day at a glance: progress on today's tasks and habits, and whether anything needs attention. */}
      <section aria-label="Today at a glance" className="panel mb-4 grid gap-4 p-4 sm:grid-cols-3 sm:p-5">
        <Progress
          label="Tasks"
          done={doneToday}
          total={today.length}
          unit="tasks"
          loading={todayQ.isPending}
          to="/tasks"
        />
        <Progress
          label="Habits"
          done={habitsDone}
          total={scheduled.length}
          unit="habits"
          loading={habitsQ.isPending}
          to="/habits"
        />
        <Link
          to="/tasks?filter=overdue"
          className="-m-1 block rounded-lg p-1 transition-colors hover:bg-muted/60"
        >
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <span className="text-sm font-medium">Needs attention</span>
            {overdueState.isPending ? (
              <Skeleton className="h-4 w-16" />
            ) : (
              <span
                className={`text-sm tabular-nums ${overdueCount > 0 ? "font-medium text-destructive" : "text-muted-foreground"}`}
              >
                {overdueCount > 0 ? `${overdueCount} past due` : "All clear"}
              </span>
            )}
          </div>
          <Meter
            value={overdueCount > 0 ? 1 : 0}
            tone={overdueCount > 0 ? "danger" : "muted"}
            label="Items past due"
          />
        </Link>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="space-y-4">
          <Widget
            title="Overdue"
            to="/tasks?filter=overdue"
            linkLabel="Review"
            count={overdueCount}
            state={overdueState}
            empty={{ when: overdueCount === 0, title: "Nothing overdue" }}
          >
            <ul className="divide-y divide-border">
              {overdueTasks.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <span className="font-medium">{t.title}</span>
                  <span className="shrink-0 text-sm text-destructive">
                    Due{" "}
                    {new Intl.DateTimeFormat("en-US", {
                      month: "short",
                      day: "numeric",
                      timeZone: tz,
                    }).format(new Date(t.dueAt!))}
                  </span>
                </li>
              ))}
              {overdueDebts.map((d) => (
                <li key={d.id} className="py-2.5 first:pt-0 last:pb-0">
                  <Link to="/finance/debts" className="flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="font-medium">
                        {d.direction === "owe" ? "You owe" : "Owes you"} {d.counterparty}
                      </span>
                      <span className="block text-sm tabular-nums text-muted-foreground">
                        {formatMoney(d.outstandingMinor)}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm text-destructive">Due {prettyDate(d.dueDate!)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Widget>

          <Widget
            title="Today's tasks"
            to="/tasks"
            linkLabel="All tasks"
            count={today.length}
            state={todayQ}
            empty={{ when: today.length === 0, title: "Nothing due today" }}
          >
            <p className="mb-2 text-sm text-muted-foreground">
              {doneToday} of {today.length} done
            </p>
            <ul className="divide-y divide-border">
              {today.map((t) => {
                const done = t.status === "completed";
                const priority = PRIORITY_LABEL[t.priority];
                return (
                  <li key={t.id} className="flex items-center gap-3 py-2.5 first:pt-1.5 last:pb-0">
                    {done ? (
                      <CircleCheck className="size-4.5 shrink-0 text-primary" aria-label="Completed" />
                    ) : (
                      <Circle className="size-4.5 shrink-0 text-muted-foreground/60" aria-label="Open" />
                    )}
                    <span
                      className={`min-w-0 flex-1 ${done ? "text-muted-foreground line-through" : "font-medium"}`}
                    >
                      {t.title}
                    </span>
                    {priority && !done && (
                      <span className="shrink-0 rounded-full bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning">
                        {priority}
                      </span>
                    )}
                    {t.dueAt && (
                      <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                        {time(t.dueAt, tz)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Widget>

          <Widget
            title="Habits today"
            to="/habits"
            linkLabel="Check in"
            count={scheduled.length}
            state={habitsQ}
            empty={{ when: scheduled.length === 0, title: "No habits scheduled today" }}
          >
            <p className="mb-2 text-sm text-muted-foreground">
              {habitsDone} of {scheduled.length} done
            </p>
            <ul className="divide-y divide-border">
              {scheduled.map((h) => {
                const done = h.todayLog?.status === "completed";
                return (
                  <li key={h.id} className="flex items-center gap-3 py-2.5 first:pt-1.5 last:pb-0">
                    {done ? (
                      <CircleCheck className="size-4.5 shrink-0 text-primary" aria-label="Done today" />
                    ) : (
                      <Circle
                        className="size-4.5 shrink-0 text-muted-foreground/60"
                        aria-label="Not done yet"
                      />
                    )}
                    <span
                      className={`min-w-0 flex-1 ${done ? "text-muted-foreground line-through" : "font-medium"}`}
                    >
                      {h.title}
                    </span>
                    {h.stats.currentStreak > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-1 text-sm tabular-nums text-muted-foreground">
                        <Flame className="size-3.5" aria-hidden />
                        {h.stats.currentStreak}-day streak
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Widget>
        </div>

        <div className="space-y-4">
          <Widget
            title="Money this month"
            to="/finance/overview"
            linkLabel="Finance"
            state={moneyQ}
            empty={{
              when: (moneyQ.data?.transactionCount ?? 0) === 0,
              title: "No transactions recorded this month",
            }}
          >
            {moneyQ.data && moneyQ.data.transactionCount > 0 && (
              <dl className="grid grid-cols-3 gap-2 text-sm">
                {[
                  ["Income", moneyQ.data.incomeMinor, "text-success"],
                  ["Expenses", moneyQ.data.expensesMinor, ""],
                  [
                    "Net",
                    moneyQ.data.netCashFlowMinor,
                    moneyQ.data.netCashFlowMinor < 0 ? "text-destructive" : "",
                  ],
                ].map(([label, v, tone]) => (
                  <div key={label as string} className="min-w-0">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className={`truncate font-semibold tabular-nums ${tone}`}>
                      {formatMoney(v as number)}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {budgets.length > 0 && (
              <div className="mt-4 space-y-3 border-t border-border pt-4">
                <h3 className="text-sm font-medium">Budgets</h3>
                <ul className="space-y-3">
                  {budgets.slice(0, 4).map((b) => (
                    <li key={b.categoryId}>
                      <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate">{categoryName(b.categoryId)}</span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {b.percentUsed === null ? "No limit" : `${Math.round(b.percentUsed * 100)}% used`}
                        </span>
                      </div>
                      <Meter
                        value={b.percentUsed ?? 0}
                        tone={b.state === "over" ? "danger" : b.state === "warning" ? "warning" : "accent"}
                        label={`${categoryName(b.categoryId)} budget used`}
                      />
                      <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                        {formatMoney(b.spentMinor)} of {formatMoney(b.limitMinor)}
                        {b.remainingMinor < 0 ? ` · ${formatMoney(-b.remainingMinor)} over` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {moneyQ.data && moneyQ.data.budgets.some((b) => b.state === "over") && (
              <p className="mt-3 text-sm font-medium text-destructive">
                {moneyQ.data.budgets.filter((b) => b.state === "over").length} budget over limit
              </p>
            )}
            {moneyQ.data && moneyQ.data.budgets.some((b) => b.state === "warning") && (
              <p className="mt-1 text-sm font-medium text-warning">
                {moneyQ.data.budgets.filter((b) => b.state === "warning").length} budget near limit
              </p>
            )}
          </Widget>

          <Widget
            title="Upcoming events"
            to="/calendar"
            linkLabel="Calendar"
            state={eventsQ}
            empty={{ when: upcoming.length === 0, title: "No events in the next 7 days" }}
          >
            <ul className="divide-y divide-border">
              {upcoming.slice(0, 6).map(({ e, d }) => (
                <li
                  key={`${e.id}-${d}`}
                  className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <span className="min-w-0">
                    <span className="font-medium">{e.title}</span>
                    {e.location && (
                      <span className="block truncate text-sm text-muted-foreground">{e.location}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-right text-sm tabular-nums text-muted-foreground">
                    {shortDate(d)}
                    <br />
                    {e.allDay ? "All day" : fmtTime(e.startsAt!, tz, true)}
                  </span>
                </li>
              ))}
            </ul>
          </Widget>

          <Widget
            title="Bills and salary due"
            to="/finance/recurring"
            linkLabel="Recurring"
            count={dueBills.length}
            state={billsQ}
            empty={{ when: dueBills.length === 0, title: "Nothing due" }}
          >
            <ul className="divide-y divide-border">
              {dueBills.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <span className="min-w-0 truncate font-medium">{r.description}</span>
                  <span
                    className={`shrink-0 text-sm tabular-nums ${r.type === "income" ? "text-success" : "text-muted-foreground"}`}
                  >
                    {r.type === "income" ? "+" : "-"}
                    {formatMoney(r.amountMinor)}
                  </span>
                </li>
              ))}
            </ul>
          </Widget>
        </div>
      </div>
    </>
  );
}
