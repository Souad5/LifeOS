import { formatMoney, type ReportsDto } from "@lifeos/shared";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ErrorState, PageHeader } from "@/components/shared/page";
import { SelectField } from "@/components/ui/select-field";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Nov 2026" for text. */
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
/** "Nov ’26" for the cramped chart axis (a bare "Nov 26" reads like a day). */
const axisMonthLabel = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ’${m.slice(2, 4)}`;
const dayLabel = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const pct = (n: number | null) => (n === null ? "No data yet" : `${Math.round(n * 100)}%`);
const taka = (minor: number) => formatMoney(minor, { symbol: true });
/** Short axis labels: 50k, 1.2L (lakh) is avoided on purpose; plain thousands read the same everywhere. */
const axisTaka = (minor: number) => {
  const t = Math.abs(minor) / 100;
  const sign = minor < 0 ? "-" : "";
  return t >= 1000 ? `${sign}${Math.round(t / 100) / 10}k` : `${sign}${Math.round(t)}`;
};

// Colours come from the theme so charts follow light and dark mode.
const INCOME = "var(--success)";
const SPENT = "var(--danger)";
const ACCENT = "var(--accent)";
const MUTED = "var(--text-muted)";
const GRID = "var(--border)";
const SLICES = ["var(--accent)", "#d98a2b", "#4f8fd1", "#b0629f", "#4aa88a", "#c9605f", "#8a8f98"];

function Section({ title, children, hint }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="panel space-y-3 p-4" aria-label={title}>
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: "bad" | "good" }) {
  return (
    <div className="panel p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={`mt-0.5 text-lg font-semibold tabular-nums sm:text-xl ${
          tone === "bad" ? "text-destructive" : tone === "good" ? "text-success" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}

/** The chart's numbers as plain text, for screen readers and anyone who prefers to read them. */
function DataTableToggle({ children }: { children: ReactNode }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
        Show the numbers
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}

const tooltipStyle = {
  background: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  fontSize: 12,
};

function MoneyByMonth({ r }: { r: ReportsDto }) {
  const hasData = r.months.some((m) => m.incomeMinor > 0 || m.expensesMinor > 0);
  if (!hasData)
    return (
      <p className="text-sm text-muted-foreground">No income or spending recorded in these months yet.</p>
    );
  const rows = r.months.map((m) => ({ ...m, label: axisMonthLabel(m.month) }));
  return (
    <>
      <div className="h-64 w-full" role="img" aria-label="Chart of income, spending and net by month">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={{ fill: MUTED, fontSize: 12 }} tickLine={false} axisLine={false} />
            <YAxis
              tickFormatter={axisTaka}
              tick={{ fill: MUTED, fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              width={44}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(v: number, name: string) => [taka(v), name]}
              cursor={{ fill: "var(--surface-muted)" }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="incomeMinor" name="Income" fill={INCOME} radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Bar dataKey="expensesMinor" name="Spent" fill={SPENT} radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Line
              dataKey="netMinor"
              name="Net"
              stroke={ACCENT}
              strokeWidth={2}
              dot={{ r: 3 }}
              type="monotone"
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <DataTableToggle>
        <ul className="divide-y">
          {r.months.map((m) => (
            <li key={m.month} className="flex flex-wrap items-baseline justify-between gap-x-4 py-1.5">
              <span className="font-medium">{monthLabel(m.month)}</span>
              <span className="text-muted-foreground">
                Income {taka(m.incomeMinor)} · Spent {taka(m.expensesMinor)} · Net{" "}
                <strong
                  className={m.netMinor < 0 ? "font-medium text-destructive" : "font-medium text-foreground"}
                >
                  {taka(m.netMinor)}
                </strong>
                {m.savingsRate !== null && ` · saved ${Math.round(m.savingsRate * 100)}% of income`}
              </span>
            </li>
          ))}
        </ul>
      </DataTableToggle>
    </>
  );
}

function Categories({ r }: { r: ReportsDto }) {
  if (r.topCategories.length === 0)
    return <p className="text-sm text-muted-foreground">No spending in these months yet.</p>;
  const top = r.topCategories.slice(0, 6);
  const rest = r.topCategories.slice(6).reduce((s, c) => s + c.amountMinor, 0);
  const slices = [
    ...top.map((c) => ({ name: c.name, value: c.amountMinor })),
    ...(rest > 0 ? [{ name: "Other", value: rest }] : []),
  ];
  const total = slices.reduce((s, c) => s + c.value, 0);
  return (
    // Donut beside the legend when the card is wide enough, above it when it isn't (the card is half the page on desktop).
    <div className="@container">
      <div className="grid items-center gap-4 @md:grid-cols-[11rem_minmax(0,1fr)]">
        <div className="mx-auto h-44 w-44" role="img" aria-label="Donut chart of spending by category">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={slices}
                dataKey="value"
                nameKey="name"
                innerRadius={48}
                outerRadius={80}
                paddingAngle={2}
                stroke="none"
              >
                {slices.map((s, i) => (
                  <Cell key={s.name} fill={SLICES[i % SLICES.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} formatter={(v: number, n: string) => [taka(v), n]} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul className="space-y-2">
          {slices.map((s, i) => (
            <li key={s.name} className="flex items-center gap-2 text-sm">
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: SLICES[i % SLICES.length] }}
              />
              <span className="min-w-0 flex-1 truncate">{s.name}</span>
              <span className="shrink-0 tabular-nums">{taka(s.value)}</span>
              <span className="w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {total > 0 ? Math.round((s.value / total) * 100) : 0}%
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function TasksChart({ r }: { r: ReportsDto }) {
  const rows = r.tasks.completedByWeek.map((w) => ({ ...w, label: dayLabel(w.weekStart) }));
  return (
    <>
      <p className="text-sm">
        <strong className="font-medium">{r.tasks.totalCompleted}</strong> completed ·{" "}
        <span className={r.tasks.overdueNow > 0 ? "font-medium text-destructive" : "text-muted-foreground"}>
          {r.tasks.overdueNow} overdue now
        </span>
      </p>
      <div className="h-44 w-full" role="img" aria-label="Chart of tasks completed per week">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={{ fill: MUTED, fontSize: 11 }} tickLine={false} axisLine={false} />
            <YAxis
              allowDecimals={false}
              tick={{ fill: MUTED, fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              width={28}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(v: number) => [v, "Completed"]}
              labelFormatter={(l) => `Week of ${l}`}
              cursor={{ fill: "var(--surface-muted)" }}
            />
            <Bar dataKey="completed" name="Completed" fill={ACCENT} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <DataTableToggle>
        <ul className="divide-y">
          {rows.map((w) => (
            <li key={w.weekStart} className="flex justify-between py-1.5">
              <span>Week of {w.label}</span>
              <span className="tabular-nums">{w.completed}</span>
            </li>
          ))}
        </ul>
      </DataTableToggle>
    </>
  );
}

function HabitsChart({ r }: { r: ReportsDto }) {
  if (r.habits.length === 0) return <p className="text-sm text-muted-foreground">No habits yet.</p>;
  const rows = r.habits.map((h) => ({ ...h, name: h.title, percent: Math.round((h.adherence ?? 0) * 100) }));
  return (
    <>
      <div
        className="w-full"
        style={{ height: Math.max(120, rows.length * 38 + 24) }}
        role="img"
        aria-label="Chart of habit consistency over the last 30 days"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={GRID} horizontal={false} />
            <XAxis
              type="number"
              domain={[0, 100]}
              unit="%"
              tick={{ fill: MUTED, fontSize: 12 }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={96}
              tick={{ fill: "var(--text)", fontSize: 12 }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(v: number) => [`${v}%`, "Done"]}
              cursor={{ fill: "var(--surface-muted)" }}
            />
            <Bar dataKey="percent" name="Done" fill={INCOME} radius={[0, 4, 4, 0]} barSize={16} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="divide-y">
        {r.habits.map((h) => (
          <li key={h.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2 text-sm">
            <span className="font-medium">{h.title}</span>
            <span className="text-muted-foreground">
              <strong className="font-medium text-foreground">{pct(h.adherence)}</strong> · streak{" "}
              {h.currentStreak} (best {h.bestStreak})
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function ReportsPage() {
  const [months, setMonths] = useState("6");
  const q = useQuery({
    queryKey: ["reports", months],
    queryFn: () => api<ReportsDto>(`/reports?months=${months}`),
  });
  const now = q.data?.months.at(-1);
  const income = q.data?.months.reduce((s, m) => s + m.incomeMinor, 0) ?? 0;
  const spent = q.data?.months.reduce((s, m) => s + m.expensesMinor, 0) ?? 0;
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
          <Skeleton className="h-20" />
          <Skeleton className="h-64" />
        </div>
      )}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && now && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="Summary">
            <Kpi label={`Income, ${monthLabel(now.month)}`} value={taka(now.incomeMinor)} tone="good" />
            <Kpi label={`Spent, ${monthLabel(now.month)}`} value={taka(now.expensesMinor)} />
            <Kpi
              label={`Net, ${monthLabel(now.month)}`}
              value={taka(now.netMinor)}
              tone={now.netMinor < 0 ? "bad" : undefined}
            />
            <Kpi
              label={`Saved over ${months} months`}
              value={income > 0 ? pct((income - spent) / income) : "No income yet"}
              tone={income > 0 && spent > income ? "bad" : undefined}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="lg:col-span-2">
              <Section
                title="Income and spending"
                hint="Refunds reduce spending. Transfers and debt payments are not counted."
              >
                <MoneyByMonth r={q.data} />
              </Section>
            </div>
            <Section
              title="Where the money went"
              hint={`Spending by category over the last ${months} months.`}
            >
              <Categories r={q.data} />
            </Section>
            <Section title="Tasks completed" hint="Per week, last 8 weeks.">
              <TasksChart r={q.data} />
            </Section>
            <div className="lg:col-span-2">
              <Section
                title="Habit consistency"
                hint="Last 30 days. Skipped and unscheduled days don't count against you."
              >
                <HabitsChart r={q.data} />
              </Section>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
