import { formatMoney, type TransactionDto } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Tags, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SelectField } from "@/components/ui/select-field";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RowMenu, type RowAction } from "@/components/shared/row-menu";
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

const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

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
        <div className="w-[calc(50%-0.25rem)] sm:w-44">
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
        <div className="w-[calc(50%-0.25rem)] sm:w-44">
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
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="hidden w-28 md:table-cell">Date</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="hidden md:table-cell">Account</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="w-10">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {q.data.items.map((t) => {
              const actions: RowAction[] = [
                ...(!t.transferGroupId && !t.type.startsWith("debt")
                  ? [{ label: "Edit", icon: Pencil, onSelect: () => setForm(t) }]
                  : []),
                ...(!t.type.startsWith("debt")
                  ? [
                      {
                        label: t.transferGroupId ? "Delete transfer" : "Delete",
                        icon: Trash2,
                        destructive: true,
                        separated: true,
                        onSelect: () => setDeleting(t),
                      },
                    ]
                  : []),
              ];
              const secondary = [catName(t.categoryId), t.type.startsWith("debt") ? "Debt payment" : null]
                .filter(Boolean)
                .join(" · ");
              return (
                <TableRow key={t.id}>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">
                    {new Date(t.occurredAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                  </TableCell>
                  <TableCell className="max-w-0">
                    <p className="truncate font-medium">{label(t)}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      <span className="md:hidden">
                        {[shortDay(t.occurredAt), acctName(t.accountId), secondary]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      <span className="hidden md:inline">{secondary}</span>
                    </p>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">
                    {acctName(t.accountId)}
                  </TableCell>
                  <TableCell
                    className={`text-right font-medium tabular-nums ${t.type === "income" || t.type === "refund" ? "text-success" : ""}`}
                  >
                    {OUT.has(t.type) ? "-" : "+"}
                    {formatMoney(t.amountMinor)}
                  </TableCell>
                  <TableCell className="text-right">
                    {actions.length > 0 && <RowMenu label={label(t)} actions={actions} />}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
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
              onSavedAgain={() => toast.success("Saved. Add the next one")}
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
