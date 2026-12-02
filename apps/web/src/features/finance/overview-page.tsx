import { formatMoney, type BudgetLineDto } from "@lifeos/shared";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { ErrorState } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthOptional } from "@/features/auth/auth-context";
import { todayIn } from "@/lib/tz";
import { getSummary } from "./finance-api";
import { useCategories } from "./shared";

export const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
export const monthLabel = (month: string) =>
  new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01T00:00:00Z`),
  );

export function MonthPicker({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  return (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        size="icon"
        aria-label="Previous month"
        onClick={() => onChange(shiftMonth(month, -1))}
      >
        <ChevronLeft aria-hidden />
      </Button>
      <span className="min-w-36 text-center text-sm font-medium" aria-live="polite">
        {monthLabel(month)}
      </span>
      <Button
        variant="outline"
        size="icon"
        aria-label="Next month"
        onClick={() => onChange(shiftMonth(month, 1))}
      >
        <ChevronRight aria-hidden />
      </Button>
    </div>
  );
}

export function BudgetBar({ line, name }: { line: BudgetLineDto; name: string }) {
  const pct = line.percentUsed === null ? 0 : Math.max(0, Math.min(100, Math.round(line.percentUsed * 100)));
  const atLimit = line.state === "over" && line.remainingMinor === 0;
  const text =
    line.state === "over" && !atLimit
      ? `Over budget by ${formatMoney(-line.remainingMinor)}`
      : atLimit
        ? "At limit"
        : `${formatMoney(line.remainingMinor)} left`;
  // The bar changes colour with the state, and the state is also written out, so colour is never the only signal.
  const tone =
    line.state === "over" && !atLimit
      ? "[&>[data-slot=progress-indicator]]:bg-destructive"
      : line.state === "warning"
        ? "[&>[data-slot=progress-indicator]]:bg-warning"
        : "";
  return (
    <li className="space-y-1.5">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">
          {name}
          {line.repeats && (
            <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
              Every month
            </span>
          )}
        </span>
        <span
          className={
            line.state === "over" && !atLimit ? "font-medium text-destructive" : "text-muted-foreground"
          }
        >
          {text}
        </span>
      </div>
      <Progress className={tone} value={pct} aria-valuenow={pct} aria-label={`${name} budget used`} />
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>
          {formatMoney(line.spentMinor)} of {formatMoney(line.limitMinor)}
        </span>
        {line.state === "warning" && <span className="font-medium text-warning">Near limit</span>}
        {line.state === "over" && !atLimit && (
          <span className="font-medium text-destructive">Over limit</span>
        )}
      </div>
    </li>
  );
}

export function OverviewPage() {
  const tz = useAuthOptional()?.preferences?.timezone ?? "Asia/Dhaka";
  // One month at a time (this month first), or "all" for every month together.
  const [month, setMonth] = useState(() => todayIn(tz).slice(0, 7));
  const allTime = month === "all";
  const q = useQuery({ queryKey: ["finance", "summary", month], queryFn: () => getSummary(month) });
  const cats = useCategories();
  const catName = (id: string | null) =>
    id ? (cats.data?.find((c) => c.id === id)?.name ?? "Category") : "Uncategorised";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {allTime ? (
          <p className="text-sm font-medium">All time</p>
        ) : (
          <MonthPicker month={month} onChange={setMonth} />
        )}
        <Button variant="ghost" size="sm" onClick={() => setMonth(allTime ? todayIn(tz).slice(0, 7) : "all")}>
          {allTime ? "Back to this month" : "Show all time"}
        </Button>
      </div>
      {q.isPending && <Skeleton className="h-16" aria-busy="true" />}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && (
        <>
          {q.data.transactionCount === 0 ? (
            <p className="panel py-6 text-center text-sm text-muted-foreground">
              {allTime ? "No transactions recorded yet" : "No transactions recorded this month"}
            </p>
          ) : (
            <section aria-label="Money flow" className="panel p-4 sm:p-5">
              <h2 className="mb-3 text-sm font-semibold">Where the money went</h2>
              <dl className="divide-y text-sm">
                {[
                  { label: "Salary and other income", v: q.data.incomeMinor, sign: "+", note: "" },
                  { label: "Borrowed", v: q.data.borrowedMinor, sign: "+", note: "Cash in from loans, not income" },
                  { label: "Repaid to you", v: q.data.debtReceivedMinor, sign: "+", note: "" },
                  {
                    label: "Spending",
                    v: q.data.expensesMinor,
                    sign: "−",
                    note: `Purchases and debt repayments (repayments ${formatMoney(q.data.debtRepaidMinor)})`,
                  },
                ]
                  .filter((r) => r.v !== 0 || r.label.startsWith("Salary") || r.label === "Spending")
                  .map((r) => (
                    <div key={r.label} className="flex items-baseline justify-between gap-3 py-2">
                      <dt className="text-muted-foreground">
                        {r.label}
                        {r.note && <span className="block text-xs">{r.note}</span>}
                      </dt>
                      <dd className="flex gap-1.5 tabular-nums">
                        <span aria-hidden>{r.sign}</span>
                        <span>{formatMoney(r.v)}</span>
                      </dd>
                    </div>
                  ))}
                <div className="flex items-baseline justify-between gap-3 py-2.5">
                  <dt className="font-semibold">Left this month</dt>
                  <dd
                    className={`text-lg font-semibold tabular-nums ${q.data.netCashFlowMinor < 0 ? "text-destructive" : ""}`}
                  >
                    {formatMoney(q.data.netCashFlowMinor)}
                  </dd>
                </div>
              </dl>
              <p className="mt-2 text-xs text-muted-foreground">
                Balances: money left in your accounts is shown under Net worth. Repayments count here because they reduce
                what you have.
              </p>
            </section>
          )}
          {q.data.transactionCount > 0 && q.data.incomeMinor === 0 && (
            <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
              No income recorded {allTime ? "yet" : "this month"}. Add salary in Transactions as{" "}
              <strong>Income</strong>. An account's opening balance is not counted as income.
            </p>
          )}

          <div className={allTime ? "grid gap-4" : "grid gap-4 lg:grid-cols-2"}>
            <section aria-label="Accounts and net worth" className="panel p-4 sm:p-5">
              <h2 className="mb-2 text-sm font-semibold">Net worth</h2>
              <p className="text-xl font-semibold tabular-nums">{formatMoney(q.data.netWorthMinor)}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Accounts {formatMoney(q.data.assetsMinor)} + owed to you{" "}
                {formatMoney(q.data.receivablesMinor)} − you owe {formatMoney(q.data.liabilitiesMinor)}.
                Transfers between your accounts don't change it.
              </p>
              <ul className="mt-3 divide-y border-y text-sm">
                {q.data.accounts.map((a) => (
                  <li key={a.id} className="flex justify-between py-2">
                    <span>{a.name}</span>
                    <span className="font-medium tabular-nums">{formatMoney(a.balanceMinor)}</span>
                  </li>
                ))}
              </ul>
            </section>

            {!allTime && (
              <section aria-label="Budgets" className="panel p-4 sm:p-5">
                <h2 className="mb-2 text-sm font-semibold">Budgets</h2>
                {q.data.budgets.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No budgets for this month. Set them on the Budgets tab.
                  </p>
                ) : (
                  <ul className="space-y-4">
                    {q.data.budgets.map((b) => (
                      <BudgetBar key={b.categoryId} line={b} name={catName(b.categoryId)} />
                    ))}
                  </ul>
                )}
                {q.data.unbudgetedSpendMinor !== 0 && (
                  <p className="mt-4 border-t pt-3 text-sm text-muted-foreground">
                    Unbudgeted spending:{" "}
                    <strong className="font-medium text-foreground">
                      {formatMoney(q.data.unbudgetedSpendMinor)}
                    </strong>
                  </p>
                )}
              </section>
            )}
          </div>

          {q.data.expensesByCategory.length > 0 && (
            <section aria-label="Spending by category" className="panel p-4 sm:p-5">
              <h2 className="mb-2 text-sm font-semibold">Spending by category</h2>
              <ul className="divide-y border-y text-sm">
                {[...q.data.expensesByCategory]
                  .sort((a, b) => b.amountMinor - a.amountMinor)
                  .map((c) => (
                    <li key={c.categoryId ?? "none"} className="flex justify-between py-2">
                      <span>{catName(c.categoryId)}</span>
                      <span className="font-medium tabular-nums">{formatMoney(c.amountMinor)}</span>
                    </li>
                  ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
