import { formatMoney, type TransactionDto } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Tags, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState } from "@/components/shared/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SelectField } from "@/components/ui/select-field";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/features/planning/confirm-dialog";
import { ApiError } from "@/lib/api";
import { CategoriesManager } from "./categories-dialog";
import { deleteTransaction, deleteTransfer, listTransactions } from "./finance-api";
import { useAccounts, useCategories } from "./shared";
import { TransactionForm } from "./transaction-form";

const OUT = new Set(["expense", "transfer_out", "debt_payment_out"]);
const TYPE_LABEL: Record<string, string> = {
  income: "Income",
  expense: "Expense",
  refund: "Refund",
  transfer_out: "Transfer",
  transfer_in: "Transfer",
  debt_payment_out: "Debt payment",
  debt_payment_in: "Debt payment",
};
const TYPE_FILTER = [
  { value: "all", label: "All types" },
  { value: "expense", label: "Expenses" },
  { value: "income", label: "Income" },
  { value: "refund", label: "Refunds" },
  { value: "transfer", label: "Transfers" },
  { value: "debt_payment", label: "Debt payments" },
];

export function TransactionsPage() {
  const qc = useQueryClient();
  const accounts = useAccounts();
  const categories = useCategories();
  const [accountId, setAccountId] = useState("all");
  const [type, setType] = useState("all");
  const [form, setForm] = useState<"new" | TransactionDto | null>(null);
  const [cats, setCats] = useState(false);
  const [deleting, setDeleting] = useState<TransactionDto | null>(null);

  const q = useQuery({
    queryKey: ["finance", "transactions", { accountId, type }],
    queryFn: () =>
      listTransactions({
        accountId: accountId === "all" ? undefined : accountId,
        type: type === "all" ? undefined : type,
      }),
  });
  const acctName = (id: string | null) => accounts.data?.find((a) => a.id === id)?.name ?? "Account";
  const catName = (id: string | null) => categories.data?.find((c) => c.id === id)?.name;

  const del = useMutation({
    mutationFn: (t: TransactionDto) =>
      t.transferGroupId ? deleteTransfer(t.transferGroupId) : deleteTransaction(t.id),
    onSuccess: () => {
      setDeleting(null);
      toast.success("Deleted");
      void qc.invalidateQueries({ queryKey: ["finance"] });
    },
    onError: (e) => {
      setDeleting(null);
      toast.error(e instanceof ApiError ? e.message : "Couldn't delete");
    },
  });

  const label = (t: TransactionDto) => {
    if (t.type === "transfer_out") return `Transfer to ${acctName(t.counterAccountId)}`;
    if (t.type === "transfer_in") return `Transfer from ${acctName(t.counterAccountId)}`;
    return t.description || catName(t.categoryId) || TYPE_LABEL[t.type]!;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-44">
          <SelectField
            aria-label="Filter by account"
            value={accountId}
            onValueChange={setAccountId}
            options={[
              { value: "all", label: "All accounts" },
              ...(accounts.data ?? []).map((a) => ({ value: a.id, label: a.name })),
            ]}
          />
        </div>
        <div className="w-44">
          <SelectField
            aria-label="Filter by type"
            value={type}
            onValueChange={setType}
            options={TYPE_FILTER}
          />
        </div>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={() => setCats(true)}>
            <Tags aria-hidden /> Categories
          </Button>
          <Button
            onClick={() => setForm("new")}
            disabled={!accounts.data || accounts.data.length === 0}
            title={accounts.data?.length === 0 ? "Add an account first" : undefined}
          >
            <Plus aria-hidden /> Add transaction
          </Button>
        </div>
      </div>
      {accounts.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Add an account on the Accounts tab before recording transactions.
        </p>
      )}

      {q.isPending && (
        <div className="space-y-2" aria-busy="true">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      )}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && q.data.items.length === 0 && (
        <EmptyState
          title="No transactions yet"
          description="Record an expense, income or transfer with Add transaction."
        />
      )}
      {q.data && q.data.items.length > 0 && (
        <ul className="divide-y rounded-xl border bg-card">
          {q.data.items.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{label(t)}</p>
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <span>
                    {new Date(t.occurredAt).toLocaleDateString(undefined, {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </span>
                  <span>{acctName(t.accountId)}</span>
                  {catName(t.categoryId) && <Badge variant="secondary">{catName(t.categoryId)}</Badge>}
                  {(t.type.startsWith("transfer") || t.type.startsWith("debt")) && (
                    <Badge variant="outline">{TYPE_LABEL[t.type]}</Badge>
                  )}
                </p>
              </div>
              <span className={`font-medium tabular-nums ${OUT.has(t.type) ? "" : "text-success"}`}>
                {OUT.has(t.type) ? "-" : "+"}
                {formatMoney(t.amountMinor)}
              </span>
              <div className="flex gap-1">
                {!t.transferGroupId && !t.type.startsWith("debt") && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${label(t)}`}
                    onClick={() => setForm(t)}
                  >
                    <Pencil aria-hidden />
                  </Button>
                )}
                {!t.type.startsWith("debt") && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${label(t)}`}
                    onClick={() => setDeleting(t)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={form !== null} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{form === "new" ? "Add transaction" : "Edit transaction"}</DialogTitle>
            <DialogDescription>
              Amounts are in taka (৳). Transfers move money between your own accounts and never count as
              income or expense.
            </DialogDescription>
          </DialogHeader>
          {form && accounts.data && (
            <TransactionForm
              edit={form === "new" ? undefined : form}
              accounts={accounts.data}
              categories={categories.data ?? []}
              onSaved={() => {
                toast.success("Saved");
                setForm(null);
              }}
              onClose={() => setForm(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={cats} onOpenChange={setCats}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Categories</DialogTitle>
            <DialogDescription>Used for transactions and budgets.</DialogDescription>
          </DialogHeader>
          <CategoriesManager />
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        title={deleting?.transferGroupId ? "Delete this transfer?" : "Delete this transaction?"}
        description={
          deleting?.transferGroupId
            ? "Both sides of the transfer are removed and the balances go back."
            : "The account balance and monthly totals are recalculated."
        }
        confirmLabel="Delete"
        loading={del.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && del.mutate(deleting)}
      />
    </div>
  );
}
