import { formatMoney, type HabitDto, type TaskDto } from "@lifeos/shared";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarDays,
  Circle,
  CircleCheck,
  Flame,
  ListChecks,
  Receipt,
  Repeat,
  RotateCw,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Meter } from "@/components/shared/meter";
import { Button } from "@/components/ui/button";
import { hardRefresh } from "@/lib/hard-refresh";
import { ErrorState, PageHeader } from "@/components/shared/page";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthOptional } from "@/features/auth/auth-context";
import { getCalendar } from "@/features/calendar/calendar-api";
import { time as fmtTime, shortDate } from "@/features/calendar/format";
import { eventDates, addDays } from "@/lib/calendar";
import { getSummary, listCategories, listDebts, listRecurring } from "@/features/finance/finance-api";
import { listHabits } from "@/features/habits/habits-api";
import { getOfficeMonth, officeKey } from "@/features/office/office-api";
import { listTasks } from "@/features/planning/planning-api";
import { isDebtOverdue, prettyDate } from "@/features/finance/overdue";
import { todayIn, todayRange } from "@/lib/tz";

const DEFAULT_TZ = "Asia/Dhaka";
const time = (iso: string, tz: string) =>
  new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone: tz }).format(
    new Date(iso),
  );

/**
 * One dashboard module: a heading, an optional count, a "view all" link, and loading / error / empty in one place.
 * Modules are separated by hairlines rather than boxed, so the page reads as one calm column of information.
 */
function Widget({
  title,
  icon: Icon,
  to,
  linkLabel,
  count,
  state,
  empty,
  children,
}: {
  title: string;
  icon: LucideIcon;
  to: string;
  linkLabel: string;
  count?: number;
  state: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  empty: { when: boolean; title: string };
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="rounded-2xl border border-border bg-surface p-5 shadow-[0_1px_2px_rgb(28_27_25/0.04)]">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="flex items-center gap-2.5 text-base font-semibold tracking-tight">
          <span className="grid size-7 place-items-center rounded-lg bg-primary/10 text-primary" aria-hidden>
            <Icon className="size-3.5" />
          </span>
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
        <div className="space-y-2.5" aria-busy="true">
          <Skeleton className="h-5" />
          <Skeleton className="h-5" />
        </div>
      )}
      {state.isError && <ErrorState error={state.error} onRetry={() => void state.refetch()} />}
      {!state.isPending && !state.isError && empty.when && (
        <p className="py-1 text-sm text-muted-foreground">{empty.title}</p>
      )}
      {!state.isPending && !state.isError && !empty.when && children}
    </section>
  );
}

/** One figure in the top strip: a label, the number, and a thin bar. The whole figure links to its module. */
function Glance({
  label,
  icon: Icon,
  value,
  meter,
  tone = "accent",
  loading,
  to,
  alert,
  delay,
}: {
  label: string;
  icon: LucideIcon;
  value: string;
  meter: number;
  tone?: "accent" | "muted" | "danger";
  loading: boolean;
  to: string;
  alert?: boolean;
  delay: number;
}) {
  return (
    <Link
      to={to}
      style={{ animationDelay: `${delay}ms` }}
      className="group flex min-w-0 animate-[fade-in_500ms_ease-out_both] flex-col gap-3 rounded-2xl border border-border bg-surface p-4 shadow-[0_1px_2px_rgb(28_27_25/0.04)] transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-0.5 hover:border-border hover:shadow-[0_8px_24px_-12px_rgb(28_27_25/0.18)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:p-5"
    >
      <span
        className={`grid size-8 place-items-center rounded-xl ${alert ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"}`}
        aria-hidden
      >
        <Icon className="size-4" />
      </span>
      <span className="-mt-2 text-sm font-medium text-muted-foreground">{label}</span>
      {loading ? (
        <Skeleton className="h-8 w-24" />
      ) : (
        <span className={`text-3xl font-semibold tracking-tight tabular-nums ${alert ? "text-destructive" : ""}`}>
          {value}
        </span>
      )}
      <Meter value={loading ? 0 : meter} tone={loading ? "muted" : tone} label={`${label} progress`} />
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
  const officeQ = useQuery({ queryKey: officeKey(month), queryFn: () => getOfficeMonth(month) });
  // A module that can't read its data shows nothing rather than breaking the whole page.
  const office = officeQ.data?.thisWeek && officeQ.data.summary ? officeQ.data : undefined;

  const overdueDebts = Array.isArray(debtsQ.data)
    ? debtsQ.data.filter((d) => isDebtOverdue(d, todayDate))
    : [];
  const overdueTasks = overdueQ.data?.items ?? [];
  // One state for the Overdue module: loading until both lists arrive, failed if either does.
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
      <PageHeader
        title={name ? `Hello, ${name}` : "Dashboard"}
        description={dateLabel}
        actions={
          <Button variant="outline" size="sm" onClick={() => void hardRefresh()}>
            <RotateCw aria-hidden />
            Refresh
          </Button>
        }
      />

      {/* At a glance: how today is going, and what is past due. */}
      <section aria-label="Today at a glance" className="mb-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Glance
          label="Tasks today"
          icon={ListChecks}
          delay={0}
          value={today.length === 0 ? "None" : `${doneToday} of ${today.length}`}
          meter={today.length === 0 ? 0 : doneToday / today.length}
          loading={todayQ.isPending}
          to="/tasks"
        />
        <Glance
          label="Habits today"
          icon={Repeat}
          delay={60}
          value={scheduled.length === 0 ? "None" : `${habitsDone} of ${scheduled.length}`}
          meter={scheduled.length === 0 ? 0 : habitsDone / scheduled.length}
          loading={habitsQ.isPending}
          to="/habits"
        />
        <Glance
          label="Office this week"
          icon={Building2}
          delay={120}
          value={office ? `${office.thisWeek.office} of ${office.thisWeek.target}` : "—"}
          meter={office && office.thisWeek.target > 0 ? office.thisWeek.office / office.thisWeek.target : 0}
          loading={officeQ.isPending}
          to="/attendance"
        />
        <Glance
          label="Past due"
          icon={AlertTriangle}
          delay={180}
          value={overdueState.isPending ? "—" : overdueCount === 0 ? "None" : String(overdueCount)}
          meter={overdueCount > 0 ? 1 : 0}
          tone={overdueCount > 0 ? "danger" : "muted"}
          alert={overdueCount > 0}
          loading={overdueState.isPending}
          to="/tasks?filter=overdue"
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-6">
        <div className="space-y-4">
          <Widget
            title="Overdue"
            icon={AlertTriangle}
            to="/tasks?filter=overdue"
            linkLabel="Review"
            count={overdueCount}
            state={overdueState}
            empty={{ when: overdueCount === 0, title: "Nothing overdue" }}
          >
            <ul className="divide-y divide-border">
              {overdueTasks.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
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
            icon={ListChecks}
            to="/tasks"
            linkLabel="All tasks"
            count={today.length}
            state={todayQ}
            empty={{ when: today.length === 0, title: "Nothing due today" }}
          >
            <p className="mb-1 text-sm text-muted-foreground">
              {doneToday} of {today.length} done
            </p>
            <ul className="divide-y divide-border">
              {today.map((t) => {
                const done = t.status === "completed";
                const priority = PRIORITY_LABEL[t.priority];
                return (
                  <li key={t.id} className="flex items-center gap-3 py-2.5 first:pt-1 last:pb-0">
                    {done ? (
                      <CircleCheck className="size-4.5 shrink-0 text-primary" aria-label="Completed" />
                    ) : (
                      <Circle className="size-4.5 shrink-0 text-muted-foreground/60" aria-label="Open" />
                    )}
                    <span className={`min-w-0 flex-1 ${done ? "text-muted-foreground line-through" : "font-medium"}`}>
                      {t.title}
                    </span>
                    {priority && !done && (
                      <span className="shrink-0 rounded-full bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning">
                        {priority}
                      </span>
                    )}
                    {t.dueAt && (
                      <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{time(t.dueAt, tz)}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Widget>

          <Widget
            title="Habits today"
            icon={Repeat}
            to="/habits"
            linkLabel="Check in"
            count={scheduled.length}
            state={habitsQ}
            empty={{ when: scheduled.length === 0, title: "No habits scheduled today" }}
          >
            <p className="mb-1 text-sm text-muted-foreground">
              {habitsDone} of {scheduled.length} done
            </p>
            <ul className="divide-y divide-border">
              {scheduled.map((h) => {
                const done = h.todayLog?.status === "completed";
                return (
                  <li key={h.id} className="flex items-center gap-3 py-2.5 first:pt-1 last:pb-0">
                    {done ? (
                      <CircleCheck className="size-4.5 shrink-0 text-primary" aria-label="Done today" />
                    ) : (
                      <Circle className="size-4.5 shrink-0 text-muted-foreground/60" aria-label="Not done yet" />
                    )}
                    <span className={`min-w-0 flex-1 ${done ? "text-muted-foreground line-through" : "font-medium"}`}>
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
            title="Office attendance"
            icon={Building2}
            to="/attendance"
            linkLabel="Open"
            state={officeQ}
            empty={{ when: false, title: "" }}
          >
            {office && (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  {office.thisWeek.office === 1 ? "1 office day" : `${office.thisWeek.office} office days`} this week
                  {office.thisWeek.office < office.thisWeek.target &&
                    ` · ${office.thisWeek.target - office.thisWeek.office} to reach ${office.thisWeek.target}`}
                </p>
                <dl className="grid grid-cols-3 gap-2 text-sm">
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">This month</dt>
                    <dd className="font-semibold tabular-nums">{office.summary.officeDays} office</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">On target</dt>
                    <dd className="font-semibold tabular-nums">
                      {office.summary.weeksMet} of {office.summary.weeksCounted}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Home</dt>
                    <dd className="font-semibold tabular-nums">{office.summary.homeDays}</dd>
                  </div>
                </dl>
              </div>
            )}
          </Widget>

          <Widget
            title="Money this month"
            icon={Wallet}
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
                  ["Net", moneyQ.data.netCashFlowMinor, moneyQ.data.netCashFlowMinor < 0 ? "text-destructive" : ""],
                ].map(([label, v, tone]) => (
                  <div key={label as string} className="min-w-0">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className={`truncate font-semibold tabular-nums ${tone}`}>{formatMoney(v as number)}</dd>
                  </div>
                ))}
              </dl>
            )}
            {budgets.length > 0 && (
              <div className="mt-5 space-y-3">
                <h3 className="text-sm font-medium">Budgets</h3>
                <ul className="space-y-3">
                  {budgets.slice(0, 4).map((b) => (
                    <li key={b.categoryId}>
                      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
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
                      <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
                        {formatMoney(b.spentMinor)} of {formatMoney(b.limitMinor)}
                        {b.remainingMinor < 0 ? ` · ${formatMoney(-b.remainingMinor)} over` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {moneyQ.data && moneyQ.data.budgets.some((b) => b.state === "over") && (
              <p className="mt-4 text-sm font-medium text-destructive">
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
            icon={CalendarDays}
            to="/calendar"
            linkLabel="Calendar"
            state={eventsQ}
            empty={{ when: upcoming.length === 0, title: "No events in the next 7 days" }}
          >
            <ul className="divide-y divide-border">
              {upcoming.slice(0, 6).map(({ e, d }) => (
                <li key={`${e.id}-${d}`} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="min-w-0">
                    <span className="font-medium">{e.title}</span>
                    {e.location && <span className="block truncate text-sm text-muted-foreground">{e.location}</span>}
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
            icon={Receipt}
            to="/finance/recurring"
            linkLabel="Recurring"
            count={dueBills.length}
            state={billsQ}
            empty={{ when: dueBills.length === 0, title: "Nothing due" }}
          >
            <ul className="divide-y divide-border">
              {dueBills.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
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
