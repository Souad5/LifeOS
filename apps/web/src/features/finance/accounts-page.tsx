import { ACCOUNT_TYPES, formatMoney, type AccountDto, type AccountType } from "@lifeos/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageActions } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/field";
import { SelectField } from "@/components/ui/select-field";
import { TableToolbar } from "@/components/shared/table-toolbar";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/shared/data-table";
import type { ColumnDef } from "@tanstack/react-table";
import { RowMenu } from "@/components/shared/row-menu";
import { ApiError } from "@/lib/api";
import { createAccount, deleteAccount, updateAccount } from "./finance-api";
import { useAccounts, useMoneyField } from "./shared";
import { moneyWords } from "./search";

const TYPE_LABEL: Record<AccountType, string> = {
  cash: "Cash",
  bank: "Bank",
  mobile_wallet: "Mobile wallet",
  other: "Other",
};

function AccountForm({
  edit,
  onSaved,
  onClose,
}: {
  edit?: AccountDto;
  onSaved: () => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const opening = useMoneyField({
    label: "Opening balance (৳)",
    allowNegative: true,
    optional: true,
    initial: edit ? (edit.openingBalanceMinor / 100).toFixed(2) : "",
  });
  const [name, setName] = useState(edit?.name ?? "");
  const [type, setType] = useState<AccountType>(edit?.type ?? "cash");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (openingBalanceMinor: number | undefined) => {
      const opening = openingBalanceMinor === undefined ? {} : { openingBalanceMinor };
      return edit
        ? updateAccount(edit.id, { name: name.trim(), type, ...opening })
        : createAccount({ name, type, ...opening });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["finance"] });
      onSaved();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      setFormError(e instanceof ApiError ? e.message : "Couldn't save the account.");
    },
  });
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setFormError(null);
        const minor = opening.parse();
        if (!name.trim()) return setErrors({ name: "Required" });
        setErrors({});
        if (minor === null) return;
        save.mutate(minor);
      }}
    >
      {formError && <Alert tone="error">{formError}</Alert>}
      <Field label="Name" error={errors.name}>
        {(p) => (
          <Input
            {...p}
            placeholder="e.g. bKash, City Bank, Wallet"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </Field>
      <Field label="Type">
        {(p) => (
          <SelectField
            {...p}
            value={type}
            onValueChange={(v) => setType(v as AccountType)}
            options={ACCOUNT_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))}
          />
        )}
      </Field>
      {opening.field}
      <p className="-mt-2 text-xs text-muted-foreground">
        Money already in this account when you start tracking. Salary and other income go in Transactions as
        Income, not here.
      </p>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="raised" type="submit" loading={save.isPending}>
          {edit ? "Save changes" : "Save account"}
        </Button>
      </div>
    </form>
  );
}

export function AccountsPage() {
  const qc = useQueryClient();
  const q = useAccounts(true);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AccountDto | null>(null);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("all");
  const shown = (q.data ?? []).filter((a) => kind === "all" || a.type === kind);
  const total = (q.data ?? []).filter((a) => !a.archived).reduce((sum, a) => sum + a.balanceMinor, 0);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["finance"] });
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Something went wrong");
  const archive = useMutation({
    mutationFn: (a: AccountDto) => updateAccount(a.id, { archived: !a.archived }),
    onSuccess: refresh,
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteAccount(id),
    onSuccess: () => {
      toast.success("Account deleted");
      refresh();
    },
    onError: fail,
  });

  const columns: ColumnDef<AccountDto, unknown>[] = [
    {
      id: "account",
      header: "Account",
      accessorFn: (a) => a.name.toLowerCase(),
      meta: { className: "w-full" },
      cell: ({ row }) => {
        const a = row.original;
        return (
          <>
            <p className="font-medium">{a.name}</p>
            <p className="text-xs text-muted-foreground">
              {TYPE_LABEL[a.type]}
              {a.archived && " · Archived"}
            </p>
            <p className="text-xs whitespace-normal text-muted-foreground">
              Started with {formatMoney(a.openingBalanceMinor)} · since then{" "}
              {a.balanceMinor - a.openingBalanceMinor >= 0 ? "+" : "-"}
              {formatMoney(Math.abs(a.balanceMinor - a.openingBalanceMinor))}
            </p>
          </>
        );
      },
    },
    {
      id: "balance",
      header: "Balance",
      accessorFn: (a) => a.balanceMinor,
      meta: { className: "text-right" },
      cell: ({ row }) => (
        <span
          className={`font-semibold tabular-nums ${row.original.balanceMinor < 0 ? "text-destructive" : ""}`}
        >
          {formatMoney(row.original.balanceMinor)}
        </span>
      ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      enableSorting: false,
      meta: { className: "w-10 text-right", fixed: true },
      cell: ({ row }) => {
        const a = row.original;
        return (
          <RowMenu
            label={a.name}
            actions={[
              { label: "Edit", icon: Pencil, onSelect: () => setEditing(a) },
              {
                label: a.archived ? "Unarchive" : "Archive",
                icon: a.archived ? ArchiveRestore : Archive,
                onSelect: () => archive.mutate(a),
              },
              {
                label: "Delete",
                icon: Trash2,
                destructive: true,
                separated: true,
                onSelect: () => remove.mutate(a.id),
              },
            ]}
          />
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">Total across your accounts</p>
          <p className="text-2xl font-semibold tabular-nums">{formatMoney(total)}</p>
        </div>
      </div>
      <PageActions>
        <Button variant="raised" onClick={() => setCreating(true)}>
          <Plus aria-hidden /> New account
        </Button>
      </PageActions>
      {q.isPending && <Skeleton className="h-16" />}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && q.data.length === 0 && (
        <EmptyState
          icon={Wallet}
          title="No accounts yet"
          description="Add the places your money lives: cash, a bank, bKash, Nagad. Balances are tracked by hand, nothing is connected."
        />
      )}
      {q.data && q.data.length > 0 && (
        <TableToolbar
          search={search}
          onSearch={setSearch}
          label="Search account name, type or balance"
          placeholder="Search accounts"
          activeFilters={kind === "all" ? 0 : 1}
          onClearFilters={() => setKind("all")}
          filters={
            <div className="w-full sm:w-40">
              <SelectField
                aria-label="Filter by type"
                value={kind}
                onValueChange={setKind}
                options={[
                  { value: "all", label: "All types" },
                  ...ACCOUNT_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] })),
                ]}
              />
            </div>
          }
        />
      )}
      {q.data && q.data.length > 0 && shown.length === 0 && kind !== "all" && search === "" && (
        <p className="text-sm text-muted-foreground">No accounts of this type.</p>
      )}
      {q.data && q.data.length > 0 && (
        <DataTable
          data={shown}
          columns={columns}
          label="Accounts"
          getRowId={(a) => a.id}
          search={search}
          searchText={(a) =>
            [a.name, TYPE_LABEL[a.type], a.archived ? "archived" : "", moneyWords(a.balanceMinor)].join(" ")
          }
        />
      )}
      <div className="panel space-y-1 p-4 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">How accounts work</p>
        <p>
          An account is one wallet or bank account. Its balance is what it started with, plus what changed
          since.
        </p>
        <ul className="list-disc space-y-0.5 pl-5">
          <li>Money you already have: enter it once as the opening balance.</li>
          <li>Money you earn or spend: add it in Transactions (Income or Expense).</li>
          <li>Moving money between your own accounts: add a Transfer.</li>
        </ul>
        <p className="text-xs">
          An account with history can't be deleted; archive it instead. Archived accounts take no new entries.
        </p>
      </div>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit account</DialogTitle>
            <DialogDescription>
              Changing the opening balance changes the current balance by the same amount.
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <AccountForm
              key={editing.id}
              edit={editing}
              onSaved={() => {
                toast.success("Account updated");
                setEditing(null);
              }}
              onClose={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New account</DialogTitle>
            <DialogDescription>
              You maintain the balance yourself. Nothing is connected to a bank or wallet.
            </DialogDescription>
          </DialogHeader>
          <AccountForm
            onSaved={() => {
              toast.success("Account created");
              setCreating(false);
            }}
            onClose={() => setCreating(false)}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
