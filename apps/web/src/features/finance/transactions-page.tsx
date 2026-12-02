import { formatMoney, type TransactionDto } from "@lifeos/shared";
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Pencil, Plus, Tags, Trash2, Receipt } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageActions } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { useOpenNew } from "@/hooks/use-open-new";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SelectField } from "@/components/ui/select-field";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/shared/data-table";
import { TableToolbar } from "@/components/shared/table-toolbar";
import type { ColumnDef } from "@tanstack/react-table";
import { RowMenu, type RowAction } from "@/components/shared/row-menu";
import { ConfirmDialog } from "@/features/planning/confirm-dialog";
import { useAuthOptional } from "@/features/auth/auth-context";
import { ApiError } from "@/lib/api";
import { applyOptimistic, mapList } from "@/lib/optimistic";
import { startOfDay, todayIn } from "@/lib/tz";
import { CategoriesManager } from "./categories-dialog";
import { deleteTransaction, deleteTransfer, getSummary, listTransactions } from "./finance-api";
import { MonthPicker, monthLabel } from "./overview-page";
import { useAccounts, useCategories } from "./shared";
import { dateWords, moneyWords } from "./search";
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
  borrowed: "Borrowed",
};
const TYPE_FILTER = [
  { value: "all", label: "All types" },
  { value: "expense", label: "Expenses" },
  { value: "income", label: "Income" },
  { value: "refund", label: "Refunds" },
  { value: "transfer", label: "Transfers" },
  { value: "debt_payment", label: "Debt payments" },
  { value: "borrowed", label: "Borrowed" },
];

/** Instants for the start of a month and the start of the next, in the user's time zone. */
function monthBounds(month: string, tz: string) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const next = new Date(Date.UTC(y, m, 1));
  const nextMonth = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
  return {
    from: startOfDay(`${month}-01`, tz).toISOString(),
    to: startOfDay(`${nextMonth}-01`, tz).toISOString(),
  };
}

const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export function TransactionsPage() {
  const qc = useQueryClient();
  const accounts = useAccounts();
  const categories = useCategories();
  const [accountId, setAccountId] = useState("all");
  const [type, setType] = useState("all");
  const preferences = useAuthOptional()?.preferences;
  const tz = preferences?.timezone ?? "Asia/Dhaka";
  // Transactions are browsed one month at a time (this month first); "all" shows every month.
  const [month, setMonth] = useState(() => todayIn(tz).slice(0, 7));
  const [search, setSearch] = useState("");
  const activeFilters = [accountId, type].filter((v) => v !== "all").length;
  const [form, setForm] = useState<"new" | TransactionDto | null>(null);
  // From the navbar's quick-add menu; waits for accounts, since a transaction needs one.
  useOpenNew(
    useCallback(() => setForm("new"), []),
    (accounts.data?.length ?? 0) > 0,
  );
  const [cats, setCats] = useState(false);
  const [deleting, setDeleting] = useState<TransactionDto | null>(null);

  const range = month === "all" ? {} : monthBounds(month, tz);
  const q = useInfiniteQuery({
    queryKey: ["finance", "transactions", { accountId, type, month }],
    placeholderData: keepPreviousData,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      listTransactions({
        accountId: accountId === "all" ? undefined : accountId,
        type: type === "all" ? undefined : type,
        ...range,
        cursor: pageParam ?? undefined,
      }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  // Same figures as the dashboard and Overview (transfers excluded), straight from the server.
  const summary = useQuery({
    queryKey: ["finance", "summary", month],
    queryFn: () => getSummary(month),
    enabled: month !== "all",
  });
  const acctName = (id: string | null) =>
    id === null ? "No account" : (accounts.data?.find((a) => a.id === id)?.name ?? "Account");
  const catName = (id: string | null) => categories.data?.find((c) => c.id === id)?.name;

  const del = useMutation({
    mutationFn: (t: TransactionDto) =>
      t.transferGroupId ? deleteTransfer(t.transferGroupId) : deleteTransaction(t.id),
    // The row (both halves of a transfer) leaves the list at once; it returns if the server says no.
    onMutate: (t) =>
      applyOptimistic(qc, ["finance", "transactions"], (d) =>
        mapList<TransactionDto>(d, (all) =>
          all.filter((x) => (t.transferGroupId ? x.transferGroupId !== t.transferGroupId : x.id !== t.id)),
        ),
      ),
    onSuccess: () => {
      setDeleting(null);
      toast.success("Deleted");
    },
    onError: (e, _t, rollback) => {
      rollback?.();
      setDeleting(null);
      toast.error(e instanceof ApiError ? e.message : "Couldn't delete");
    },
    // Balances, budgets and summaries change too, so refresh all of finance from the server.
    onSettled: () => void qc.invalidateQueries({ queryKey: ["finance"] }),
  });

  const label = (t: TransactionDto) => {
    if (t.type === "transfer_out") return `Transfer to ${acctName(t.counterAccountId)}`;
    if (t.type === "transfer_in") return `Transfer from ${acctName(t.counterAccountId)}`;
    return t.description || catName(t.categoryId) || TYPE_LABEL[t.type]!;
  };

  const signed = (t: TransactionDto) => (OUT.has(t.type) ? -t.amountMinor : t.amountMinor);
  const columns: ColumnDef<TransactionDto, unknown>[] = [
    {
      id: "date",
      header: "Date",
      accessorFn: (t) => t.occurredAt,
      meta: { className: "hidden w-28 md:table-cell" },
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-muted-foreground">
          {new Date(row.original.occurredAt).toLocaleDateString(undefined, {
            day: "numeric",
            month: "short",
          })}
        </span>
      ),
    },
    {
      id: "description",
      header: "Description",
      accessorFn: (t) => label(t).toLowerCase(),
      meta: { className: "max-w-0 w-full" },
      cell: ({ row }) => {
        const t = row.original;
        const secondary = [catName(t.categoryId), t.type.startsWith("debt") ? "Debt payment" : null]
          .filter(Boolean)
          .join(" · ");
        return (
          <>
            <p className="truncate font-medium">{label(t)}</p>
            <p className="truncate text-xs text-muted-foreground">
              <span className="md:hidden">
                {[shortDay(t.occurredAt), t.accountId ? acctName(t.accountId) : null, secondary].filter(Boolean).join(" · ")}
              </span>
              <span className="hidden md:inline">{secondary}</span>
            </p>
          </>
        );
      },
    },
    {
      id: "account",
      header: "Account",
      accessorFn: (t) => acctName(t.accountId).toLowerCase(),
      meta: { className: "hidden md:table-cell" },
      cell: ({ row }) => <span className="text-muted-foreground">{acctName(row.original.accountId)}</span>,
    },
    {
      id: "amount",
      header: "Amount",
      accessorFn: signed,
      meta: { className: "text-right" },
      cell: ({ row }) => {
        const t = row.original;
        return (
          <span
            className={`font-medium tabular-nums ${t.type === "income" || t.type === "refund" ? "text-success" : ""}`}
          >
            {OUT.has(t.type) ? "-" : "+"}
            {formatMoney(t.amountMinor)}
          </span>
        );
      },
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      enableSorting: false,
      meta: { className: "w-10 text-right", fixed: true },
      cell: ({ row }) => {
        const t = row.original;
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
        return actions.length > 0 ? <RowMenu label={label(t)} actions={actions} /> : null;
      },
    },
  ];

  return (
    <div className="space-y-4">
      <PageActions>
        <Button variant="outline" aria-label="Categories" onClick={() => setCats(true)}>
          <Tags aria-hidden /> <span className="hidden sm:inline">Categories</span>
        </Button>
        <Button
          variant="raised"
          onClick={() => setForm("new")}
          disabled={!accounts.data || accounts.data.length === 0}
          title={accounts.data?.length === 0 ? "Add an account first" : undefined}
        >
          <Plus aria-hidden /> Add transaction
        </Button>
      </PageActions>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {month === "all" ? (
          <p className="text-sm font-medium">All time</p>
        ) : (
          <MonthPicker month={month} onChange={setMonth} />
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setMonth(month === "all" ? todayIn(tz).slice(0, 7) : "all")}
        >
          {month === "all" ? "Back to this month" : "Show all time"}
        </Button>
      </div>
      {month !== "all" && summary.data && summary.data.transactionCount > 0 && (
        <dl className="panel grid grid-cols-3 gap-3 p-4 text-sm" aria-label={`${monthLabel(month)} totals`}>
          {(
            [
              ["Income", summary.data.incomeMinor, "text-success"],
              ["Expenses", summary.data.expensesMinor, ""],
              [
                "Left this month",
                summary.data.netCashFlowMinor,
                summary.data.netCashFlowMinor < 0 ? "text-destructive" : "",
              ],
            ] as const
          ).map(([label, v, tone]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className={`truncate font-semibold tabular-nums ${tone}`}>{formatMoney(v)}</dd>
            </div>
          ))}
        </dl>
      )}
      {(rows.length > 0 || activeFilters > 0 || search !== "") && (
        <TableToolbar
          search={search}
          onSearch={setSearch}
          label="Search description, category, account, amount or date"
          placeholder="Search transactions"
          activeFilters={activeFilters}
          onClearFilters={() => {
            setAccountId("all");
            setType("all");
          }}
          filters={
            <>
              <div className="w-[calc(50%-0.25rem)] sm:w-36">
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
              <div className="w-[calc(50%-0.25rem)] sm:w-36">
                <SelectField
                  aria-label="Filter by type"
                  value={type}
                  onValueChange={setType}
                  options={TYPE_FILTER}
                />
              </div>
            </>
          }
        />
      )}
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
      {q.data && rows.length === 0 && (
        <EmptyState
          icon={Receipt}
          title={
            activeFilters === 0 && search === ""
              ? month === "all"
                ? "No transactions yet"
                : `Nothing recorded in ${monthLabel(month)}`
              : "No transactions match these filters"
          }
          description={
            activeFilters === 0 && search === ""
              ? month === "all"
                ? "Record an expense, income or transfer with Add transaction."
                : "Use the arrows to browse other months, or add a transaction."
              : "Try a different search, or clear the filters."
          }
        />
      )}
      {q.data && rows.length > 0 && (
        <DataTable
          data={rows}
          columns={columns}
          label="Transactions"
          getRowId={(t) => t.id}
          search={search}
          searchText={(t) =>
            [
              label(t),
              catName(t.categoryId),
              acctName(t.accountId),
              t.type.replace("_", " "),
              moneyWords(t.amountMinor),
              dateWords(t.occurredAt),
            ].join(" ")
          }
        />
      )}
      {q.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outline" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
            Load older transactions
          </Button>
        </div>
      )}

      <Dialog open={form !== null} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="sm:max-w-lg">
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
        <DialogContent className="sm:max-w-lg">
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
