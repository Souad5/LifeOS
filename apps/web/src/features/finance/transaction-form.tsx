import type { AccountDto, FinanceCategoryDto, TransactionDto } from "@lifeos/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/field";
import { SelectField } from "@/components/ui/select-field";
import { ApiError } from "@/lib/api";
import { createTransaction, createTransfer, updateTransaction } from "./finance-api";
import { nowLocal, toIsoLocal, useMoneyField } from "./shared";

type Kind = "expense" | "income" | "refund" | "transfer";
const KIND_OPTIONS = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "refund", label: "Refund (reduces an expense)" },
  { value: "transfer", label: "Transfer between accounts" },
];
const NONE = "none";
const LAST_ACCOUNT = "skl.finance.lastAccount";
const readLastAccount = () => {
  try {
    return localStorage.getItem(LAST_ACCOUNT) ?? "";
  } catch {
    return "";
  }
};
const rememberAccount = (id: string) => {
  try {
    localStorage.setItem(LAST_ACCOUNT, id);
  } catch {
    /* private mode: just don't remember */
  }
};
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function TransactionForm({
  edit,
  accounts,
  categories,
  onSaved,
  onSavedAgain,
  onClose,
}: {
  edit?: TransactionDto;
  accounts: AccountDto[];
  categories: FinanceCategoryDto[];
  onSaved: () => void;
  /** New entries only: called after "Save & add another" so the page can confirm the save. */
  onSavedAgain?: () => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const keyRef = useRef(crypto.randomUUID()); // a retry after a failure can't record twice; renewed after each success
  const again = useRef(false);
  const amount = useMoneyField({ initial: edit ? (edit.amountMinor / 100).toFixed(2) : "", autoFocus: true });
  const [kind, setKind] = useState<Kind>((edit?.type as Kind) ?? "expense");
  const [accountId, setAccountId] = useState(() => {
    if (edit) return edit.accountId ?? "";
    const last = readLastAccount();
    if (accounts.some((a) => a.id === last)) return last;
    return accounts.length === 1 ? accounts[0]!.id : "";
  });
  const [toAccountId, setToAccountId] = useState("");
  const [categoryId, setCategoryId] = useState(edit?.categoryId ?? NONE);
  const [when, setWhen] = useState(edit ? toLocalInput(edit.occurredAt) : nowLocal());
  const [description, setDescription] = useState(edit?.description ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async (amountMinor: number) => {
      const occurredAt = toIsoLocal(when);
      const desc = description.trim() || null;
      if (kind === "transfer") {
        return createTransfer(
          { fromAccountId: accountId, toAccountId, amountMinor, occurredAt, description: desc },
          keyRef.current,
        );
      }
      const body = {
        accountId,
        amountMinor,
        occurredAt,
        description: desc,
        categoryId: categoryId === NONE ? null : categoryId,
      };
      return edit
        ? updateTransaction(edit.id, body)
        : createTransaction({ ...body, type: kind }, keyRef.current);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["finance"] });
      if (!edit && kind !== "transfer") rememberAccount(accountId);
      if (again.current && !edit) {
        // Keep type, account and category (daily entries repeat); clear what changes every time.
        keyRef.current = crypto.randomUUID();
        amount.setText("");
        setDescription("");
        setWhen(nowLocal());
        setErrors({});
        onSavedAgain?.();
        return;
      }
      onSaved();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      setFormError(e instanceof ApiError ? e.message : "Couldn't save. Your input is kept; try again.");
    },
  });

  const submit = (ev: React.FormEvent, addAnother = false) => {
    ev.preventDefault();
    again.current = addAnother;
    setFormError(null);
    const next: Record<string, string> = {};
    const minor = amount.parse();
    if (kind === "transfer") {
      if (!accountId) next.fromAccountId = "Choose an account";
      if (!toAccountId) next.toAccountId = "Choose an account";
      else if (accountId && accountId === toAccountId) next.toAccountId = "Choose two different accounts";
    } else if (!accountId) next.accountId = "Choose an account";
    if (!when) next.occurredAt = "Choose a date";
    setErrors(next);
    if (minor === null || minor === undefined || Object.keys(next).length > 0) return;
    save.mutate(minor);
  };

  const accountOptions = accounts.map((a) => ({ value: a.id, label: a.name }));
  const catOptions = [
    { value: NONE, label: "No category" },
    ...categories
      .filter((c) => c.kind === (kind === "income" ? "income" : "expense"))
      .map((c) => ({ value: c.id, label: c.name })),
  ];

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      {!edit && (
        <Field label="Type">
          {(p) => (
            <SelectField
              {...p}
              value={kind}
              onValueChange={(v) => setKind(v as Kind)}
              options={KIND_OPTIONS}
            />
          )}
        </Field>
      )}
      {amount.field}
      {kind === "transfer" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="From account" error={errors.fromAccountId}>
            {(p) => (
              <SelectField
                {...p}
                value={accountId}
                onValueChange={setAccountId}
                options={accountOptions}
                placeholder="Choose…"
              />
            )}
          </Field>
          <Field label="To account" error={errors.toAccountId}>
            {(p) => (
              <SelectField
                {...p}
                value={toAccountId}
                onValueChange={setToAccountId}
                options={accountOptions}
                placeholder="Choose…"
              />
            )}
          </Field>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Account" error={errors.accountId}>
            {(p) => (
              <SelectField
                {...p}
                value={accountId}
                onValueChange={setAccountId}
                options={accountOptions}
                placeholder="Choose…"
              />
            )}
          </Field>
        </div>
      )}
      {kind !== "transfer" && (
        <Field label="Category" error={errors.categoryId}>
          {() => (
            <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
              {catOptions.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={categoryId === o.value}
                  onClick={() => setCategoryId(o.value)}
                  className="rounded-full border px-3 py-1.5 text-sm transition-colors hover:bg-accent aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                >
                  {o.value === NONE ? "None" : o.label}
                </button>
              ))}
            </div>
          )}
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date and time" error={errors.occurredAt}>
          {(p) => (
            <Input {...p} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          )}
        </Field>
        <Field label="Description" error={errors.description}>
          {(p) => (
            <Input
              {...p}
              placeholder="e.g. Lunch"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          )}
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        {!edit && kind !== "transfer" && (
          <Button type="button" variant="outline" disabled={save.isPending} onClick={(e) => submit(e, true)}>
            Save &amp; add another
          </Button>
        )}
        <Button variant="raised" type="submit" className="w-full sm:w-auto" loading={save.isPending}>
          Save transaction
        </Button>
      </div>
    </form>
  );
}
