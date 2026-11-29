import { formatMoney, type RecurringDto } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Pause, Play, Plus, SkipForward, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageActions } from "@/components/shared/page";
import { RowMenu } from "@/components/shared/row-menu";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { SelectField } from "@/components/ui/select-field";
import { ConfirmDialog } from "@/features/planning/confirm-dialog";
import { ApiError } from "@/lib/api";
import {
  createRecurring,
  deleteRecurring,
  listRecurring,
  postRecurring,
  skipRecurring,
  updateRecurring,
} from "./finance-api";
import { parseMoneyInput } from "@lifeos/shared";
import { AMOUNT_ERROR, useAccounts, useCategories } from "./shared";

const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Something went wrong");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDay = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
const ORDINAL = (n: number) => {
  const r = n % 100;
  if (r >= 11 && r <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10 > 3 ? 0 : n % 10]}`;
};

function DueRow({ r, accountName }: { r: RecurringDto; accountName: string }) {
  const qc = useQueryClient();
  const [amount, setAmount] = useState((r.amountMinor / 100).toFixed(2));
  const [error, setError] = useState<string | undefined>();
  const refresh = () => void qc.invalidateQueries({ queryKey: ["finance"] });
  const post = useMutation({
    mutationFn: (minor: number) =>
      postRecurring(r.id, { dueDate: r.nextDue, ...(minor !== r.amountMinor ? { amountMinor: minor } : {}) }),
    onSuccess: () => {
      toast.success(`${r.description} recorded`);
      refresh();
    },
    onError: fail,
  });
  const skip = useMutation({
    mutationFn: () => skipRecurring(r.id, r.nextDue),
    onSuccess: () => {
      toast.success(`${r.description} skipped for ${shortDay(r.nextDue)}`);
      refresh();
    },
    onError: fail,
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const minor = parseMoneyInput(amount);
    if (minor === null || minor <= 0) return setError(AMOUNT_ERROR);
    setError(undefined);
    post.mutate(minor);
  };
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <p className="font-medium">{r.description}</p>
        <p className="text-sm text-muted-foreground">
          {r.type === "income" ? "Income" : "Expense"} · due {shortDay(r.nextDue)} · {accountName}
        </p>
      </div>
      <form onSubmit={submit} className="flex flex-wrap items-start gap-2" noValidate>
        <Field label={`${r.description} amount (৳)`} error={error}>
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              className="w-36"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setError(undefined);
              }}
            />
          )}
        </Field>
        <Button
          variant="raised"
          type="submit"
          className="mt-6"
          loading={post.isPending}
          disabled={skip.isPending}
        >
          Record {r.type === "income" ? "income" : "expense"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="mt-6"
          aria-label={`Skip ${r.description} for ${shortDay(r.nextDue)}`}
          loading={skip.isPending}
          disabled={post.isPending}
          onClick={() => skip.mutate()}
        >
          <SkipForward aria-hidden /> Skip this month
        </Button>
      </form>
    </li>
  );
}

function RecurringForm({ onSaved, onClose }: { onSaved: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const key = useRef(crypto.randomUUID()).current;
  const accounts = useAccounts();
  const categories = useCategories();
  const [type, setType] = useState<"expense" | "income">("expense");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("none");
  const [day, setDay] = useState("1");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (minor: number) =>
      createRecurring(
        {
          type,
          description,
          amountMinor: minor,
          accountId,
          categoryId: categoryId === "none" ? null : categoryId,
          dayOfMonth: Number(day),
        },
        key,
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["finance"] });
      onSaved();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      else fail(e);
    },
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const minor = parseMoneyInput(amount);
    if (!description.trim()) next.description = "Required";
    if (minor === null || minor <= 0) next.amountMinor = AMOUNT_ERROR;
    if (!accountId) next.accountId = "Choose an account";
    const d = Number(day);
    if (!Number.isInteger(d) || d < 1 || d > 31) next.dayOfMonth = "Enter a day from 1 to 31";
    setErrors(next);
    if (Object.keys(next).length === 0) save.mutate(minor!);
  };
  const cats = (categories.data ?? []).filter((c) => c.kind === type);
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Type">
        {(p) => (
          <SelectField
            {...p}
            value={type}
            onValueChange={(v) => {
              setType(v as typeof type);
              setCategoryId("none");
            }}
            options={[
              { value: "expense", label: "Expense (rent, bills, subscriptions)" },
              { value: "income", label: "Income (salary)" },
            ]}
          />
        )}
      </Field>
      <Field label="Name" error={errors.description}>
        {(p) => (
          <Input
            {...p}
            placeholder="e.g. House rent"
            value={description}
            maxLength={200}
            onChange={(e) => setDescription(e.target.value)}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount (৳)" error={errors.amountMinor}>
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              placeholder="e.g. 15,000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          )}
        </Field>
        <Field
          label="Day of the month"
          error={errors.dayOfMonth}
          hint="29 to 31 mean the last day in shorter months."
        >
          {(p) => (
            <Input
              {...p}
              type="number"
              min={1}
              max={31}
              value={day}
              onChange={(e) => setDay(e.target.value)}
            />
          )}
        </Field>
        <Field label="Account" error={errors.accountId}>
          {(p) => (
            <SelectField
              {...p}
              value={accountId}
              onValueChange={setAccountId}
              placeholder="Choose…"
              options={(accounts.data ?? []).map((a) => ({ value: a.id, label: a.name }))}
            />
          )}
        </Field>
        <Field label="Category" error={errors.categoryId}>
          {(p) => (
            <SelectField
              {...p}
              value={categoryId}
              onValueChange={setCategoryId}
              options={[
                { value: "none", label: "No category" },
                ...cats.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          )}
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="raised" type="submit" loading={save.isPending}>
          Save
        </Button>
      </div>
    </form>
  );
}

export function RecurringPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["finance", "recurring"], queryFn: listRecurring });
  const accounts = useAccounts(true);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<RecurringDto | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["finance"] });
  const toggle = useMutation({
    mutationFn: (r: RecurringDto) => updateRecurring(r.id, { active: !r.active }),
    onSuccess: refresh,
    onError: fail,
  });
  const del = useMutation({
    mutationFn: (r: RecurringDto) => deleteRecurring(r.id),
    onSuccess: () => {
      setDeleting(null);
      toast.success("Removed. Past transactions are kept.");
      refresh();
    },
    onError: (e) => {
      setDeleting(null);
      fail(e);
    },
  });
  const accountName = (id: string) => accounts.data?.find((a) => a.id === id)?.name ?? "Account";
  const due = q.data?.filter((r) => r.due) ?? [];
  const rest = q.data?.filter((r) => !r.due) ?? [];

  return (
    <div className="space-y-6">
      <PageActions>
        <Button
          variant="raised"
          onClick={() => setCreating(true)}
          disabled={!accounts.data || accounts.data.length === 0}
        >
          <Plus aria-hidden /> New monthly item
        </Button>
      </PageActions>
      <p className="max-w-xl text-sm text-muted-foreground">
        Monthly rent, bills and salary. Nothing is recorded by itself: when one is due, confirm the amount and
        it becomes a normal transaction.
      </p>

      {q.isPending && <Skeleton className="h-24" />}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && q.data.length === 0 && (
        <EmptyState
          icon={CalendarClock}
          title="No monthly items yet"
          description="Add rent, utilities, subscriptions or your salary once, and confirm them each month."
        />
      )}

      {due.length > 0 && (
        <section aria-label="Due now">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <CalendarClock className="size-4" aria-hidden /> Due now
          </h2>
          <ul className="panel divide-y px-4">
            {due.map((r) => (
              <DueRow key={`${r.id}-${r.nextDue}`} r={r} accountName={accountName(r.accountId)} />
            ))}
          </ul>
        </section>
      )}

      {rest.length > 0 && (
        <section aria-label="Upcoming">
          <h2 className="mb-2 text-sm font-semibold">Upcoming and paused</h2>
          <ul className="panel divide-y px-4">
            {rest.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{r.description}</p>
                  <p className="text-sm text-muted-foreground">
                    {formatMoney(r.amountMinor, { symbol: true })} ·{" "}
                    {r.type === "income" ? "Income" : "Expense"} · every {ORDINAL(r.dayOfMonth)}
                    {r.active ? ` · next ${shortDay(r.nextDue)}` : " · paused"}
                  </p>
                </div>
                <RowMenu
                  label={r.description}
                  actions={[
                    {
                      label: r.active ? "Pause" : "Resume",
                      icon: r.active ? Pause : Play,
                      onSelect: () => toggle.mutate(r),
                    },
                    {
                      label: "Delete",
                      icon: Trash2,
                      destructive: true,
                      separated: true,
                      onSelect: () => setDeleting(r),
                    },
                  ]}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New monthly item</DialogTitle>
            <DialogDescription>It repeats every month on the day you choose.</DialogDescription>
          </DialogHeader>
          <RecurringForm
            onSaved={() => {
              toast.success("Saved");
              setCreating(false);
            }}
            onClose={() => setCreating(false)}
          />
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        title="Remove this monthly item?"
        description="Transactions you already recorded from it stay as they are."
        confirmLabel="Remove"
        loading={del.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && del.mutate(deleting)}
      />
    </div>
  );
}
