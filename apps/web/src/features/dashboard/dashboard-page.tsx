import { formatMoney, type HabitDto, type TaskDto } from "@lifeos/shared";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ErrorState, PageHeader } from "@/components/shared/page";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthOptional } from "@/features/auth/auth-context";
import { getCalendar } from "@/features/calendar/calendar-api";
import { time as fmtTime, shortDate } from "@/features/calendar/format";
import { eventDates, addDays } from "@/lib/calendar";
import { getSummary, listRecurring } from "@/features/finance/finance-api";
import { listHabits } from "@/features/habits/habits-api";
import { listTasks } from "@/features/planning/planning-api";
import { todayIn, todayRange } from "@/lib/tz";

const DEFAULT_TZ = "Asia/Dhaka";
const time = (iso: string, tz: string) =>
  new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone: tz }).format(
    new Date(iso),
  );

function Widget({
  title,
  to,
  linkLabel,
  state,
  empty,
  children,
}: {
  title: string;
  to: string;
  linkLabel: string;
  state: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  empty: { when: boolean; title: string };
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="py-5 first:pt-0 last:pb-0">
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        <Link
          to={to}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          {linkLabel} <ArrowRight className="size-3" aria-hidden />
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
        <p className="text-sm text-muted-foreground">{empty.title}</p>
      )}
      {!state.isPending && !state.isError && !empty.when && children}
    </section>
  );
}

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

  return (
    <>
      <PageHeader title={name ? `Hello, ${name}` : "Dashboard"} description={dateLabel} />
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="divide-y">
          <Widget
            title="Overdue"
            to="/tasks"
            linkLabel="Review"
            state={overdueQ}
            empty={{ when: (overdueQ.data?.items.length ?? 0) === 0, title: "Nothing overdue" }}
          >
            <ul className="space-y-2">
              {overdueQ.data?.items.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-medium">{t.title}</span>
                  <span className="shrink-0 text-xs text-destructive">
                    Due{" "}
                    {new Intl.DateTimeFormat("en-US", {
                      month: "short",
                      day: "numeric",
                      timeZone: tz,
                    }).format(new Date(t.dueAt!))}
                  </span>
                </li>
              ))}
            </ul>
          </Widget>
          <Widget
            title="Today's tasks"
            to="/tasks"
            linkLabel="All tasks"
            state={todayQ}
            empty={{ when: today.length === 0, title: "Nothing due today" }}
          >
            <p className="mb-3 text-sm text-muted-foreground">
              {doneToday} of {today.length} done
            </p>
            <ul className="space-y-2">
              {today.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 text-sm">
                  <span
                    className={
                      t.status === "completed" ? "text-muted-foreground line-through" : "font-medium"
                    }
                  >
                    {t.title}
                  </span>
                  {t.dueAt && (
                    <span className="shrink-0 text-xs text-muted-foreground">{time(t.dueAt, tz)}</span>
                  )}
                </li>
              ))}
            </ul>
          </Widget>
          <Widget
            title="Habits today"
            to="/habits"
            linkLabel="Check in"
            state={habitsQ}
            empty={{ when: scheduled.length === 0, title: "No habits scheduled today" }}
          >
            <p className="mb-3 text-sm text-muted-foreground">
              {habitsDone} of {scheduled.length} done
            </p>
            <ul className="space-y-2">
              {scheduled.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-2 text-sm">
                  <span
                    className={
                      h.todayLog?.status === "completed"
                        ? "text-muted-foreground line-through"
                        : "font-medium"
                    }
                  >
                    {h.title}
                  </span>
                  {h.stats.currentStreak > 0 && (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {h.stats.currentStreak}-day streak
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Widget>
        </div>
        <div className="divide-y lg:border-l lg:pl-10">
          <Widget
            title="Upcoming events"
            to="/calendar"
            linkLabel="Calendar"
            state={eventsQ}
            empty={{ when: upcoming.length === 0, title: "No events in the next 7 days" }}
          >
            <ul className="space-y-2">
              {upcoming.slice(0, 6).map(({ e, d }) => (
                <li key={`${e.id}-${d}`} className="flex items-start justify-between gap-2 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium">{e.title}</span>
                    {e.location && (
                      <span className="block truncate text-xs text-muted-foreground">{e.location}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-right text-xs text-muted-foreground">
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
            state={billsQ}
            empty={{ when: dueBills.length === 0, title: "Nothing due" }}
          >
            <ul className="space-y-2">
              {dueBills.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate font-medium">{r.description}</span>
                  <span
                    className={`shrink-0 text-xs tabular-nums ${r.type === "income" ? "text-success" : "text-muted-foreground"}`}
                  >
                    {r.type === "income" ? "+" : "-"}
                    {formatMoney(r.amountMinor)}
                  </span>
                </li>
              ))}
            </ul>
          </Widget>
          <Widget
            title="Money this month"
            to="/finance"
            linkLabel="Finance"
            state={moneyQ}
            empty={{
              when: (moneyQ.data?.transactionCount ?? 0) === 0,
              title: "No transactions recorded this month",
            }}
          >
            {moneyQ.data && moneyQ.data.transactionCount > 0 && (
              <dl className="grid gap-2 text-sm sm:grid-cols-3">
                {[
                  ["Income", moneyQ.data.incomeMinor],
                  ["Expenses", moneyQ.data.expensesMinor],
                  ["Net", moneyQ.data.netCashFlowMinor],
                ].map(([label, v]) => (
                  <div key={label as string} className="flex items-baseline justify-between gap-3 sm:block">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="font-semibold">{formatMoney(v as number)}</dd>
                  </div>
                ))}
              </dl>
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
        </div>
      </div>
    </>
  );
}
