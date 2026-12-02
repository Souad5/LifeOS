import { formatMoney, type DebtDto } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Undo2, HandCoins } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageActions } from "@/components/shared/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RowMenu } from "@/components/shared/row-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/feedback";
import { Progress } from "@/components/ui/progress";
import { Field, Input } from "@/components/ui/field";
import { SelectField } from "@/components/ui/select-field";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/features/planning/confirm-dialog";
import { useAuthOptional } from "@/features/auth/auth-context";
import { ApiError } from "@/lib/api";
import { todayIn } from "@/lib/tz";
import { isDebtOverdue, prettyDate } from "./overdue";
import {
  addDebtPayment,
  createDebt,
  deleteDebt,
  listDebts,
  removeDebtPayment,
  updateDebt,
} from "./finance-api";
import { nowLocal, toIsoLocal, useAccounts, useMoneyField } from "./shared";

function DebtForm({ onSaved, onClose }: { onSaved: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const amount = useMoneyField();
  const accounts = useAccounts();
  const [accountId, setAccountId] = useState("none");
  const [direction, setDirection] = useState<"owe" | "owed">("owe");
  const [who, setWho] = useState("");
  const [due, setDue] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (originalAmountMinor: number) =>
      createDebt({
        direction,
        counterparty: who,
        originalAmountMinor,
        dueDate: due || null,
        note: note.trim() || null,
        // Only money you borrow can be received into an account.
        accountId: direction === "owe" && accountId !== "none" ? accountId : null,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["finance"] });
      onSaved();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      setFormError(e instanceof ApiError ? e.message : "Couldn't save.");
    },
  });
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setFormError(null);
        const minor = amount.parse();
        if (!who.trim()) return setErrors({ counterparty: "Required" });
        setErrors({});
        if (minor) save.mutate(minor);
      }}
    >
      {formError && <Alert tone="error">{formError}</Alert>}
      <Field label="Who is it with?" error={errors.counterparty}>
        {(p) => (
          <Input
            {...p}
            placeholder="e.g. Rahim, City Bank"
            value={who}
            onChange={(e) => setWho(e.target.value)}
          />
        )}
      </Field>
      <Field label="Direction">
        {(p) => (
          <SelectField
            {...p}
            value={direction}
            onValueChange={(v) => setDirection(v as typeof direction)}
            options={[
              { value: "owe", label: "I owe them" },
              { value: "owed", label: "They owe me" },
            ]}
          />
        )}
      </Field>
      {amount.field}
      {direction === "owe" && (
        <Field
          label="Money received into an account (optional)"
          hint="Adds the amount to that account as borrowed money. It is not income."
        >
          {(p) => (
            <SelectField
              {...p}
              value={accountId}
              onValueChange={setAccountId}
              options={[
                { value: "none", label: "Don't add it to any account" },
                ...(accounts.data ?? []).map((a) => ({ value: a.id, label: a.name })),
              ]}
            />
          )}
        </Field>
      )}
      <Field label="Due date (optional)" error={errors.dueDate}>
        {(p) => <Input {...p} type="date" value={due} onChange={(e) => setDue(e.target.value)} />}
      </Field>
      <Field label="Note (optional)">
        {(p) => (
          <Input
            {...p}
            placeholder="e.g. For the laptop"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        )}
      </Field>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="raised" type="submit" loading={save.isPending}>
          Save debt
        </Button>
      </div>
    </form>
  );
}

function PaymentForm({
  debt,
  onSaved,
  onClose,
}: {
  debt: DebtDto;
  onSaved: () => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const key = useRef(crypto.randomUUID()).current;
  const accounts = useAccounts();
  const amount = useMoneyField();
  const [accountId, setAccountId] = useState("none");
  const [when, setWhen] = useState(nowLocal());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (amountMinor: number) =>
      addDebtPayment(
        debt.id,
        { amountMinor, paidAt: toIsoLocal(when), accountId: accountId === "none" ? null : accountId },
        key,
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["finance"] });
      onSaved();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.fields?.amountMinor) amount.setError(e.fields.amountMinor);
      else if (e instanceof ApiError && e.fields) setErrors(e.fields);
      else setFormError(e instanceof ApiError ? e.message : "Couldn't save.");
    },
  });
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setFormError(null);
        setErrors({});
        const minor = amount.parse();
        if (minor) save.mutate(minor);
      }}
    >
      {formError && <Alert tone="error">{formError}</Alert>}
      <p className="text-sm text-muted-foreground">
        {formatMoney(debt.outstandingMinor)} still outstanding. Paying more than that isn't allowed.
      </p>
      {amount.field}
      <Field
        label="Account (optional)"
        error={errors.accountId}
        hint="Pick an account to also move that money. A repayment you make counts as spending."
      >
        {(p) => (
          <SelectField
            {...p}
            value={accountId}
            onValueChange={setAccountId}
            options={[
              { value: "none", label: "Don't change any account" },
              ...(accounts.data ?? []).map((a) => ({ value: a.id, label: a.name })),
            ]}
          />
        )}
      </Field>
      <Field label="Date and time">
        {(p) => <Input {...p} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />}
      </Field>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="raised" type="submit" loading={save.isPending}>
          Save payment
        </Button>
      </div>
    </form>
  );
}

type Handlers = {
  onPay: (d: DebtDto) => void;
  onCancel: (d: DebtDto) => void;
  onDelete: (d: DebtDto) => void;
  onUnpay: (d: DebtDto, paymentId: string) => void;
};

function Stat({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="panel px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`mt-0.5 text-lg font-semibold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

function DebtCard({ d, today, h }: { d: DebtDto; today: string; h: Handlers }) {
  const overdue = isDebtOverdue(d, today);
  const pct = d.originalAmountMinor > 0 ? Math.round((d.paidMinor / d.originalAmountMinor) * 100) : 0;
  const status = d.status === "open" ? (overdue ? "Overdue" : "Open") : d.status === "settled" ? "Settled" : "Cancelled";
  return (
    <li className="py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-medium">{d.counterparty}</p>
            <Badge variant={overdue ? "destructive" : d.status === "open" ? "outline" : "secondary"}>{status}</Badge>
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            <span>{d.direction === "owe" ? "You owe" : "Owes you"}</span>
            {d.dueDate && (
              <span className={overdue ? "font-medium text-destructive" : ""}>
                · {overdue ? "overdue since" : "due"} {prettyDate(d.dueDate)}
              </span>
            )}
            {d.note && <span className="truncate">· {d.note}</span>}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-semibold tabular-nums">{formatMoney(d.outstandingMinor)} outstanding</p>
          <p className="text-xs text-muted-foreground tabular-nums">of {formatMoney(d.originalAmountMinor)}</p>
        </div>
      </div>

      <Progress className="mt-3" value={pct} aria-label={`${d.counterparty}: ${pct}% repaid`} />
      <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
        {formatMoney(d.paidMinor)} paid · {pct}%
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {d.status === "open" ? (
          <Button size="sm" aria-label={`Record payment for ${d.counterparty}`} onClick={() => h.onPay(d)}>
            Record payment
          </Button>
        ) : (
          <span />
        )}
        <RowMenu
          label={d.counterparty}
          actions={[
            ...(d.status === "settled"
              ? []
              : [
                  {
                    label: d.status === "cancelled" ? "Reopen" : "Cancel debt",
                    icon: Undo2,
                    onSelect: () => h.onCancel(d),
                  },
                ]),
            {
              label: "Delete",
              icon: Trash2,
              destructive: true,
              separated: d.status !== "settled",
              onSelect: () => h.onDelete(d),
            },
          ]}
        />
      </div>

      {d.payments.length > 0 && (
        <details className="group mt-3 rounded-lg border">
          <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
            <span>
              {d.payments.length} {d.payments.length === 1 ? "payment" : "payments"}
            </span>
            <span aria-hidden className="transition-transform group-open:rotate-180">
              ▾
            </span>
          </summary>
          <ul className="divide-y border-t text-sm">
            {d.payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
                <span className="tabular-nums">
                  {formatMoney(p.amountMinor)}{" "}
                  <span className="text-xs text-muted-foreground">
                    · {new Date(p.paidAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove payment of ${formatMoney(p.amountMinor)}`}
                  onClick={() => h.onUnpay(d, p.id)}
                >
                  <Undo2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function DebtGroup({
  title,
  debts,
  today,
  h,
  empty,
}: {
  title: string;
  debts: DebtDto[];
  today: string;
  h: Handlers;
  empty: string;
}) {
  const open = debts.filter((d) => d.status === "open");
  const closed = debts.filter((d) => d.status !== "open");
  const total = open.reduce((s, d) => s + d.outstandingMinor, 0);
  return (
    <section aria-label={title} className="panel px-4 sm:px-5">
      <div className="flex items-baseline justify-between gap-3 border-b py-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-sm tabular-nums text-muted-foreground">
          {open.length > 0 ? `${formatMoney(total)} outstanding` : ""}
        </p>
      </div>
      {open.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>}
      {open.length > 0 && (
        <ul className="divide-y">
          {open.map((d) => (
            <DebtCard key={d.id} d={d} today={today} h={h} />
          ))}
        </ul>
      )}
      {closed.length > 0 && (
        <details className="group border-t py-2">
          <summary className="cursor-pointer list-none py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
            Settled or cancelled ({closed.length})
          </summary>
          <ul className="divide-y">
            {closed.map((d) => (
              <DebtCard key={d.id} d={d} today={today} h={h} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

export function DebtsPage() {
  const qc = useQueryClient();
  const today = todayIn(useAuthOptional()?.preferences?.timezone ?? "Asia/Dhaka");
  const q = useQuery({ queryKey: ["finance", "debts"], queryFn: listDebts });
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState<DebtDto | null>(null);
  const [deleting, setDeleting] = useState<DebtDto | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["finance"] });
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Something went wrong");
  const cancel = useMutation({
    mutationFn: (d: DebtDto) => updateDebt(d.id, { cancelled: d.status !== "cancelled" }),
    onSuccess: refresh,
    onError: fail,
  });
  const unpay = useMutation({
    mutationFn: (v: { id: string; pid: string }) => removeDebtPayment(v.id, v.pid),
    onSuccess: refresh,
    onError: fail,
  });
  const del = useMutation({
    mutationFn: (id: string) => deleteDebt(id),
    onSuccess: () => {
      setDeleting(null);
      toast.success("Deleted");
      refresh();
    },
    onError: fail,
  });

  const handlers: Handlers = {
    onPay: setPaying,
    onCancel: (d) => cancel.mutate(d),
    onDelete: setDeleting,
    onUnpay: (d, pid) => unpay.mutate({ id: d.id, pid }),
  };

  const data = q.data ?? [];
  const openOwe = data.filter((d) => d.direction === "owe" && d.status === "open");
  const openOwed = data.filter((d) => d.direction === "owed" && d.status === "open");
  const totalOwe = openOwe.reduce((s, d) => s + d.outstandingMinor, 0);
  const totalOwed = openOwed.reduce((s, d) => s + d.outstandingMinor, 0);
  const overdueCount = data.filter((d) => isDebtOverdue(d, today)).length;

  return (
    <div className="space-y-4">
      <PageActions>
        <Button variant="raised" onClick={() => setCreating(true)}>
          <Plus aria-hidden /> New debt
        </Button>
      </PageActions>
      {q.isPending && <Skeleton className="h-20" />}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && q.data.length === 0 && (
        <EmptyState
          icon={HandCoins}
          title="No debts or loans"
          description="Track money you owe and money owed to you, with repayments."
        />
      )}
      {q.data && q.data.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Total you owe" value={formatMoney(totalOwe)} />
            <Stat label="Total owed to you" value={formatMoney(totalOwed)} />
            <Stat
              label="Net position"
              value={formatMoney(totalOwed - totalOwe)}
              tone={totalOwed - totalOwe < 0 ? "text-destructive" : ""}
            />
            <Stat label="Overdue" value={String(overdueCount)} tone={overdueCount > 0 ? "text-destructive" : ""} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <DebtGroup
              title="You owe"
              debts={data.filter((d) => d.direction === "owe")}
              today={today}
              h={handlers}
              empty="You don't owe anyone right now."
            />
            <DebtGroup
              title="Owed to you"
              debts={data.filter((d) => d.direction === "owed")}
              today={today}
              h={handlers}
              empty="Nobody owes you right now."
            />
          </div>
        </>
      )}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New debt</DialogTitle>
            <DialogDescription>Money you owe, or money someone owes you.</DialogDescription>
          </DialogHeader>
          <DebtForm
            onSaved={() => {
              toast.success("Saved");
              setCreating(false);
            }}
            onClose={() => setCreating(false)}
          />
        </DialogContent>
      </Dialog>
      <Dialog open={paying !== null} onOpenChange={(o) => !o && setPaying(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record payment</DialogTitle>
            <DialogDescription>
              {paying
                ? `${paying.direction === "owe" ? "Repayment to" : "Repayment from"} ${paying.counterparty}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          {paying && (
            <PaymentForm
              debt={paying}
              onSaved={() => {
                toast.success("Payment recorded");
                setPaying(null);
              }}
              onClose={() => setPaying(null)}
            />
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this debt?"
        description="It disappears from your lists and net worth. Cash movements already recorded stay in your transactions."
        confirmLabel="Delete"
        loading={del.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && del.mutate(deleting.id)}
      />
    </div>
  );
}
