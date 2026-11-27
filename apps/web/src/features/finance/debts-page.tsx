import { formatMoney, type DebtDto } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Undo2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { RowMenu } from "@/components/shared/row-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/field";
import { SelectField } from "@/components/ui/select-field";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/features/planning/confirm-dialog";
import { useAuthOptional } from "@/features/auth/auth-context";
import { ApiError } from "@/lib/api";
import { todayIn } from "@/lib/tz";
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
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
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
        hint="Pick an account to also move that money. A repayment is never income or an expense."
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
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          Save payment
        </Button>
      </div>
    </form>
  );
}

/** "2026-11-16" as "16 Nov 2026" (a plain calendar date, so no time zone shifting). */
const prettyDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
};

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

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden /> New debt
        </Button>
      </div>
      {q.isPending && <Skeleton className="h-20" />}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && q.data.length === 0 && (
        <EmptyState
          title="No debts or loans"
          description="Track money you owe and money owed to you, with repayments."
        />
      )}
      {q.data && q.data.length > 0 && (
        <ul className="divide-y border-y">
          {q.data.map((d) => (
            <li key={d.id} className="py-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{d.counterparty}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="font-medium text-foreground">
                      {d.direction === "owe" ? "You owe" : "Owes you"}
                    </span>
                    <span className="capitalize">{d.status}</span>
                    {d.dueDate && (
                      <span
                        className={
                          d.status === "open" && d.dueDate < today
                            ? "text-xs font-medium text-destructive"
                            : "text-xs text-muted-foreground"
                        }
                      >
                        {d.status === "open" && d.dueDate < today ? "overdue since" : "due"}{" "}
                        {prettyDate(d.dueDate)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-semibold">{formatMoney(d.outstandingMinor)} outstanding</p>
                  <p className="text-xs text-muted-foreground">
                    {formatMoney(d.paidMinor)} paid of {formatMoney(d.originalAmountMinor)}
                  </p>
                </div>
              </div>
              {d.payments.length > 0 && (
                <ul className="mt-3 divide-y rounded-lg border text-sm">
                  {d.payments.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
                      <span>
                        {formatMoney(p.amountMinor)}{" "}
                        <span className="text-xs text-muted-foreground">
                          on {new Date(p.paidAt).toLocaleDateString()}
                        </span>
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove payment of ${formatMoney(p.amountMinor)}`}
                        onClick={() => unpay.mutate({ id: d.id, pid: p.id })}
                      >
                        <Undo2 aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {d.status === "open" && (
                  <Button
                    size="sm"
                    aria-label={`Record payment for ${d.counterparty}`}
                    onClick={() => setPaying(d)}
                  >
                    Record payment
                  </Button>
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
                            onSelect: () => cancel.mutate(d),
                          },
                        ]),
                    {
                      label: "Delete",
                      icon: Trash2,
                      destructive: true,
                      separated: d.status !== "settled",
                      onSelect: () => setDeleting(d),
                    },
                  ]}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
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
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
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
