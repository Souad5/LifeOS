import { formatMoney, parseMoneyInput } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthOptional } from "@/features/auth/auth-context";
import { ApiError } from "@/lib/api";
import { todayIn } from "@/lib/tz";
import { listBudgets, removeBudget, setBudget } from "./finance-api";
import { BudgetBar, MonthPicker } from "./overview-page";
import { AMOUNT_ERROR, useCategories } from "./shared";

function CategoryRow({
  month,
  id,
  name,
  limitMinor,
}: {
  month: string;
  id: string;
  name: string;
  limitMinor: number | null;
}) {
  const qc = useQueryClient();
  const [text, setText] = useState(limitMinor === null ? "" : (limitMinor / 100).toFixed(2));
  const [error, setError] = useState<string | undefined>();
  const refresh = () => void qc.invalidateQueries({ queryKey: ["finance"] });
  const save = useMutation({
    mutationFn: (limit: number) => setBudget({ month, categoryId: id, limitMinor: limit }),
    onSuccess: () => {
      toast.success(`${name} budget saved`);
      refresh();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Couldn't save"),
  });
  const clear = useMutation({
    mutationFn: () => removeBudget(month, id),
    onSuccess: () => {
      setText("");
      refresh();
    },
  });
  return (
    <li className="grid gap-2 py-3 sm:grid-cols-[1fr_auto] sm:items-end">
      <div className="space-y-1.5">
        <Label htmlFor={`b-${id}`}>{`${name} budget (৳)`}</Label>
        <Input
          id={`b-${id}`}
          inputMode="decimal"
          placeholder="e.g. 5,000"
          aria-invalid={error ? true : undefined}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(undefined);
          }}
        />
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="flex gap-2">
        <Button
          variant="outline"
          aria-label={`Save ${name} budget`}
          loading={save.isPending}
          onClick={() => {
            const minor = parseMoneyInput(text);
            if (minor === null || minor < 0) return setError(AMOUNT_ERROR);
            save.mutate(minor);
          }}
        >
          Save
        </Button>
        {limitMinor !== null && (
          <Button
            variant="ghost"
            aria-label={`Remove ${name} budget`}
            loading={clear.isPending}
            onClick={() => clear.mutate()}
          >
            Remove
          </Button>
        )}
      </div>
    </li>
  );
}

export function BudgetsPage() {
  const tz = useAuthOptional()?.preferences?.timezone ?? "Asia/Dhaka";
  const [month, setMonth] = useState(() => todayIn(tz).slice(0, 7));
  const cats = useCategories();
  const q = useQuery({ queryKey: ["finance", "budgets", month], queryFn: () => listBudgets(month) });
  const expense = (cats.data ?? []).filter((c) => c.kind === "expense");

  return (
    <div className="space-y-4">
      <MonthPicker month={month} onChange={setMonth} />
      <p className="text-sm text-muted-foreground">
        A budget counts expenses minus refunds in a category for the month. You're warned at 80% and again at
        100%. Transfers are never counted.
      </p>
      {(q.isPending || cats.isPending) && <Skeleton className="h-24" />}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {cats.data && expense.length === 0 && (
        <p className="rounded-xl bg-muted/50 px-4 py-6 text-center text-sm text-muted-foreground">
          No expense categories yet. Add some under Transactions → Categories, then set budgets here.
        </p>
      )}
      {q.data && q.data.length > 0 && (
        <ul className="space-y-4 rounded-xl border bg-card p-4" aria-label="This month's budget usage">
          {q.data.map((l) => (
            <BudgetBar
              key={l.categoryId}
              line={l}
              name={expense.find((c) => c.id === l.categoryId)?.name ?? "Category"}
            />
          ))}
        </ul>
      )}
      {q.data && expense.length > 0 && (
        <ul className="divide-y rounded-xl border bg-card px-4">
          {expense.map((c) => {
            const line = q.data.find((l) => l.categoryId === c.id);
            return (
              <CategoryRow
                key={`${month}-${c.id}-${line?.limitMinor ?? "x"}`}
                month={month}
                id={c.id}
                name={c.name}
                limitMinor={line ? line.limitMinor : null}
              />
            );
          })}
        </ul>
      )}
      {q.data && q.data.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Total budgeted: {formatMoney(q.data.reduce((s, l) => s + l.limitMinor, 0))}
        </p>
      )}
    </div>
  );
}
