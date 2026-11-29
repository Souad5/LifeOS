import { formatMoney, type SavingsGoalDto } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PiggyBank, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageActions } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { RowMenu } from "@/components/shared/row-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/field";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/features/planning/confirm-dialog";
import { ApiError } from "@/lib/api";
import { addContribution, createSavings, deleteSavings, listSavings } from "./finance-api";
import { nowLocal, toIsoLocal, useMoneyField } from "./shared";

function GoalForm({ onSaved, onClose }: { onSaved: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const target = useMoneyField({ label: "Target amount (৳)" });
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (t: number) => createSavings({ name, targetAmountMinor: t, targetDate: date || null }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["finance"] });
      onSaved();
    },
    onError: (e) => setFormError(e instanceof ApiError ? e.message : "Couldn't save."),
  });
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setFormError(null);
        const minor = target.parse();
        if (!name.trim()) return setError("Required");
        setError(undefined);
        if (minor) save.mutate(minor);
      }}
    >
      {formError && <Alert tone="error">{formError}</Alert>}
      <Field label="Name" error={error}>
        {(p) => (
          <Input
            {...p}
            placeholder="e.g. Emergency fund"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </Field>
      {target.field}
      <Field label="Target date (optional)">
        {(p) => <Input {...p} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}
      </Field>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="raised" type="submit" loading={save.isPending}>
          Save goal
        </Button>
      </div>
    </form>
  );
}

function ContributionForm({
  goal,
  onSaved,
  onClose,
}: {
  goal: SavingsGoalDto;
  onSaved: () => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const amount = useMoneyField();
  const [when, setWhen] = useState(nowLocal());
  const [formError, setFormError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (amountMinor: number) =>
      addContribution(goal.id, { amountMinor, contributedAt: toIsoLocal(when) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["finance"] });
      onSaved();
    },
    onError: (e) => setFormError(e instanceof ApiError ? e.message : "Couldn't save."),
  });
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setFormError(null);
        const minor = amount.parse();
        if (minor) save.mutate(minor);
      }}
    >
      {formError && <Alert tone="error">{formError}</Alert>}
      {amount.field}
      <Field label="Date and time">
        {(p) => <Input {...p} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />}
      </Field>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="raised" type="submit" loading={save.isPending}>
          Save contribution
        </Button>
      </div>
    </form>
  );
}

export function SavingsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["finance", "savings"], queryFn: listSavings });
  const [creating, setCreating] = useState(false);
  const [adding, setAdding] = useState<SavingsGoalDto | null>(null);
  const [deleting, setDeleting] = useState<SavingsGoalDto | null>(null);
  const del = useMutation({
    mutationFn: (id: string) => deleteSavings(id),
    onSuccess: () => {
      setDeleting(null);
      toast.success("Deleted");
      void qc.invalidateQueries({ queryKey: ["finance"] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Couldn't delete"),
  });
  return (
    <div className="space-y-4">
      <PageActions>
        <Button variant="raised" onClick={() => setCreating(true)}>
          <Plus aria-hidden /> New savings goal
        </Button>
      </PageActions>
      <p className="text-sm text-muted-foreground">
        Saved is what you record as contributed. It is never worked out from income minus expenses.
      </p>
      {q.isPending && <Skeleton className="h-24" />}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && q.data.length === 0 && (
        <EmptyState
          icon={PiggyBank}
          title="No savings goals"
          description="Set a target, then record each contribution."
        />
      )}
      {q.data && q.data.length > 0 && (
        <ul className="panel divide-y px-4">
          {q.data.map((g) => (
            <li key={g.id} className="py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 font-medium">
                  <PiggyBank className="size-4 text-muted-foreground" aria-hidden /> {g.name}
                </p>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`Add to ${g.name}`}
                    onClick={() => setAdding(g)}
                  >
                    Add money
                  </Button>
                  <RowMenu
                    label={g.name}
                    actions={[
                      { label: "Delete", icon: Trash2, destructive: true, onSelect: () => setDeleting(g) },
                    ]}
                  />
                </div>
              </div>
              <Progress
                className="mt-3"
                value={g.percent}
                aria-valuenow={g.percent}
                aria-label={`${g.name} progress`}
              />
              <div className="mt-1.5 flex justify-between text-sm">
                <span className="text-muted-foreground">
                  {formatMoney(g.savedMinor)} of {formatMoney(g.targetAmountMinor)}
                </span>
                <span className="font-medium">{g.percent}%</span>
              </div>
              {g.targetDate && (
                <p className="mt-1 text-xs text-muted-foreground">Target date {g.targetDate}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New savings goal</DialogTitle>
            <DialogDescription>What you're saving for and how much you need.</DialogDescription>
          </DialogHeader>
          <GoalForm
            onSaved={() => {
              toast.success("Goal created");
              setCreating(false);
            }}
            onClose={() => setCreating(false)}
          />
        </DialogContent>
      </Dialog>
      <Dialog open={adding !== null} onOpenChange={(o) => !o && setAdding(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add to savings</DialogTitle>
            <DialogDescription>{adding?.name}</DialogDescription>
          </DialogHeader>
          {adding && (
            <ContributionForm
              goal={adding}
              onSaved={() => {
                toast.success("Contribution recorded");
                setAdding(null);
              }}
              onClose={() => setAdding(null)}
            />
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this savings goal?"
        description="Its contributions are removed from your lists."
        confirmLabel="Delete"
        loading={del.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && del.mutate(deleting.id)}
      />
    </div>
  );
}
