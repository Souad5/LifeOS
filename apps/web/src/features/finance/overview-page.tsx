import { formatMoney, type BudgetLineDto } from "@lifeos/shared";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { ErrorState } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  const text =
    line.state === "over"
      ? `Over budget by ${formatMoney(Math.max(0, -line.remainingMinor))}`
      : `${formatMoney(line.remainingMinor)} left`;
  return (
    <li className="space-y-1.5">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">{name}</span>
        <span className={line.state === "over" ? "font-medium text-destructive" : "text-muted-foreground"}>
          {text}
        </span>
      </div>
      <Progress value={pct} aria-valuenow={pct} aria-label={`${name} budget used`} />
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>
          {formatMoney(line.spentMinor)} of {formatMoney(line.limitMinor)}
        </span>
        {line.state === "warning" && <span className="font-medium text-warning">Near limit</span>}
        {line.state === "over" && <span className="font-medium text-destructive">Over limit</span>}
      </div>
    </li>
  );
}

export function OverviewPage() {
  const tz = useAuthOptional()?.preferences?.timezone ?? "Asia/Dhaka";
  const [month, setMonth] = useState(() => todayIn(tz).slice(0, 7));
  const q = useQuery({ queryKey: ["finance", "summary", month], queryFn: () => getSummary(month) });
  const cats = useCategories();
  const catName = (id: string | null) =>
    id ? (cats.data?.find((c) => c.id === id)?.name ?? "Category") : "Uncategorised";

  return (
    <div className="space-y-4">
      <MonthPicker month={month} onChange={setMonth} />
      {q.isPending && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      )}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && (
        <>
          {q.data.transactionCount === 0 ? (
            <p className="rounded-xl bg-muted/50 px-4 py-6 text-center text-sm text-muted-foreground">
              No transactions recorded this month
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Income", q.data.incomeMinor],
                ["Expenses", q.data.expensesMinor],
                ["Net cash flow", q.data.netCashFlowMinor],
              ].map(([label, v]) => (
                <Card key={label as string}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-2xl font-semibold">{formatMoney(v as number)}</CardContent>
                </Card>
              ))}
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Net worth</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-2xl font-semibold">{formatMoney(q.data.netWorthMinor)}</p>
                <p className="text-xs text-muted-foreground">
                  Accounts {formatMoney(q.data.assetsMinor)} + owed to you{" "}
                  {formatMoney(q.data.receivablesMinor)} − you owe {formatMoney(q.data.liabilitiesMinor)}.
                  Transfers between your accounts don't change it.
                </p>
                <ul className="divide-y text-sm">
                  {q.data.accounts.map((a) => (
                    <li key={a.id} className="flex justify-between py-1.5">
                      <span>{a.name}</span>
                      <span className="font-medium">{formatMoney(a.balanceMinor)}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Budgets</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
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
                  <p className="border-t pt-3 text-sm text-muted-foreground">
                    Unbudgeted spending:{" "}
                    <strong className="font-medium text-foreground">
                      {formatMoney(q.data.unbudgetedSpendMinor)}
                    </strong>
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          {q.data.expensesByCategory.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Spending by category</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y text-sm">
                  {[...q.data.expensesByCategory]
                    .sort((a, b) => b.amountMinor - a.amountMinor)
                    .map((c) => (
                      <li key={c.categoryId ?? "none"} className="flex justify-between py-1.5">
                        <span>{catName(c.categoryId)}</span>
                        <span className="font-medium">{formatMoney(c.amountMinor)}</span>
                      </li>
                    ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
