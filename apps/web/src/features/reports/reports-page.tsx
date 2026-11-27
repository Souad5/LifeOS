import { formatMoney, type ReportsDto } from "@lifeos/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState, PageHeader } from "@/components/shared/page";
import { Skeleton } from "@/components/ui/skeleton";
import { SelectField } from "@/components/ui/select-field";
import { api } from "@/lib/api";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(2, 4)}`;
const dayLabel = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const pct = (n: number | null) => (n === null ? "No data yet" : `${Math.round(n * 100)}%`);

/** A bar that is also written out as a number beside it, so the value never depends on colour or size alone. */
function Bar({ value, max, className = "bg-primary" }: { value: number; max: number; className?: string }) {
  const width = max > 0 ? Math.max(value > 0 ? 2 : 0, Math.round((Math.max(value, 0) / max) * 100)) : 0;
  return (
    <div className="h-2.5 w-full rounded-full bg-muted" aria-hidden>
      <div className={`h-full rounded-full ${className}`} style={{ width: `${width}%` }} />
    </div>
  );
}

function Section({ title, children, hint }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border p-4" aria-label={title}>
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function MoneyByMonth({ r }: { r: ReportsDto }) {
  const max = Math.max(1, ...r.months.flatMap((m) => [m.incomeMinor, m.expensesMinor]));
  const hasData = r.months.some((m) => m.incomeMinor > 0 || m.expensesMinor > 0);
  if (!hasData)
    return (
      <p className="text-sm text-muted-foreground">No income or spending recorded in these months yet.</p>
    );
  return (
    <ul className="space-y-4">
      {r.months.map((m) => (
        <li key={m.month} className="space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="font-medium">{monthLabel(m.month)}</span>
            <span className="text-muted-foreground">
              Net{" "}
              <strong
                className={m.netMinor < 0 ? "font-medium text-destructive" : "font-medium text-foreground"}
              >
                {formatMoney(m.netMinor, { symbol: true })}
              </strong>
              {m.savingsRate !== null && ` · saved ${Math.round(m.savingsRate * 100)}% of income`}
            </span>
          </div>
          <div className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-2 text-xs">
            <span>Income</span>
            <Bar value={m.incomeMinor} max={max} />
            <span className="tabular-nums">{formatMoney(m.incomeMinor, { symbol: true })}</span>
            <span>Spent</span>
            <Bar value={m.expensesMinor} max={max} className="bg-destructive/70" />
            <span className="tabular-nums">{formatMoney(m.expensesMinor, { symbol: true })}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ReportsPage() {
  const [months, setMonths] = useState("6");
  const q = useQuery({
    queryKey: ["reports", months],
    queryFn: () => api<ReportsDto>(`/reports?months=${months}`),
  });
  return (
    <>
      <PageHeader
        title="Analytics & Reports"
        description="How your money, tasks and habits are going. Uses the same numbers as the other pages."
        actions={
          <div className="w-44">
            <SelectField
              aria-label="Months of money"
              value={months}
              onValueChange={setMonths}
              options={[
                { value: "3", label: "Last 3 months" },
                { value: "6", label: "Last 6 months" },
                { value: "12", label: "Last 12 months" },
              ]}
            />
          </div>
        }
      />
      {q.isPending && (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      )}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="lg:col-span-2">
            <Section
              title="Income and spending"
              hint="Refunds reduce spending. Transfers and debt payments are not counted."
            >
              <MoneyByMonth r={q.data} />
            </Section>
          </div>

          <Section title="Where the money went" hint={`Spending by category over the last ${months} months.`}>
            {q.data.topCategories.length === 0 ? (
              <p className="text-sm text-muted-foreground">No spending in these months yet.</p>
            ) : (
              <ul className="space-y-3">
                {q.data.topCategories.slice(0, 8).map((c) => (
                  <li key={c.categoryId ?? "none"} className="space-y-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="truncate">{c.name}</span>
                      <span className="tabular-nums">{formatMoney(c.amountMinor, { symbol: true })}</span>
                    </div>
                    <Bar value={c.amountMinor} max={q.data.topCategories[0]!.amountMinor} />
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Tasks completed" hint="Per week, last 8 weeks.">
            <p className="text-sm">
              <strong className="font-medium">{q.data.tasks.totalCompleted}</strong> completed ·{" "}
              <span
                className={
                  q.data.tasks.overdueNow > 0 ? "font-medium text-destructive" : "text-muted-foreground"
                }
              >
                {q.data.tasks.overdueNow} overdue now
              </span>
            </p>
            <ul className="space-y-2">
              {q.data.tasks.completedByWeek.map((w) => (
                <li key={w.weekStart} className="grid grid-cols-[5rem_1fr_2rem] items-center gap-2 text-xs">
                  <span>Week of {dayLabel(w.weekStart)}</span>
                  <Bar
                    value={w.completed}
                    max={Math.max(1, ...q.data.tasks.completedByWeek.map((x) => x.completed))}
                  />
                  <span className="text-right tabular-nums">{w.completed}</span>
                </li>
              ))}
            </ul>
          </Section>

          <div className="lg:col-span-2">
            <Section
              title="Habit consistency"
              hint="Last 30 days. Skipped and unscheduled days don't count against you."
            >
              {q.data.habits.length === 0 ? (
                <p className="text-sm text-muted-foreground">No habits yet.</p>
              ) : (
                <ul className="divide-y">
                  {q.data.habits.map((h) => (
                    <li
                      key={h.id}
                      className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-2 sm:grid-cols-[1fr_12rem_auto]"
                    >
                      <span className="truncate text-sm font-medium">{h.title}</span>
                      <div className="order-last col-span-2 sm:order-none sm:col-span-1">
                        <Bar value={Math.round((h.adherence ?? 0) * 100)} max={100} />
                      </div>
                      <span className="text-right text-sm text-muted-foreground">
                        <strong className="font-medium text-foreground">{pct(h.adherence)}</strong> · streak{" "}
                        {h.currentStreak} (best {h.bestStreak})
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
        </div>
      )}
    </>
  );
}
