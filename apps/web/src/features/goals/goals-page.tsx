import type { GoalDto } from "@lifeos/shared";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Plus, Settings2, Trash2, Target } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { useOpenNew } from "@/hooks/use-open-new";
import { RowMenu } from "@/components/shared/row-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { SelectField } from "@/components/ui/select-field";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/features/planning/confirm-dialog";
import { ApiError } from "@/lib/api";
import { CATEGORY_LABEL, GoalForm } from "./goal-form";
import { GoalDetail } from "./goal-detail";
import { deleteGoal, listGoals } from "./goals-api";

const STATUS_LABEL: Record<GoalDto["status"], string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
  paused: "Paused",
  cancelled: "Cancelled",
};
const STATUS_FILTER = [
  { value: "all", label: "All goals" },
  ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label })),
];

const todayLocal = () => new Date().toLocaleDateString("en-CA");

export function GoalsPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState("all");
  const [creating, setCreating] = useState(false);
  useOpenNew(useCallback(() => setCreating(true), []));
  const [managingId, setManagingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<GoalDto | null>(null);

  const q = useQuery({
    queryKey: ["goals", { status }],
    queryFn: () => listGoals(status),
    placeholderData: keepPreviousData,
  });
  const managing = q.data?.items.find((g) => g.id === managingId) ?? null;

  const del = useMutation({
    mutationFn: (id: string) => deleteGoal(id),
    onSuccess: () => {
      setDeleting(null);
      toast.success("Goal deleted");
      void qc.invalidateQueries({ queryKey: ["goals"] });
    },
    onError: (e) => {
      setDeleting(null);
      toast.error(e instanceof ApiError ? e.message : "Couldn't delete the goal");
    },
  });

  return (
    <>
      <PageHeader
        title="Goals & Milestones"
        description="A goal is only completed when you say so."
        actions={
          <Button variant="raised" onClick={() => setCreating(true)}>
            <Plus aria-hidden /> New goal
          </Button>
        }
      />
      <div className="mb-4 max-w-xs">
        <SelectField
          aria-label="Filter by status"
          value={status}
          onValueChange={setStatus}
          options={STATUS_FILTER}
        />
      </div>

      {q.isPending && (
        <div data-testid="goals-loading" className="space-y-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      )}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && q.data.items.length === 0 && (
        <EmptyState
          icon={Target}
          title="No goals yet"
          description="Add a goal with the New goal button, then break it into milestones."
        />
      )}
      {q.data && q.data.items.length > 0 && (
        <ul className="panel divide-y px-4">
          {q.data.items.map((g) => {
            const pastDue =
              g.targetDate &&
              g.targetDate < todayLocal() &&
              g.status !== "completed" &&
              g.status !== "cancelled";
            return (
              <li key={g.id} className="py-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1.5">
                    <p className="font-medium">{g.title}</p>
                    <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                      <span>
                        {g.category === "custom"
                          ? (g.customCategory ?? "Custom")
                          : CATEGORY_LABEL[g.category]}
                      </span>
                      <span>{STATUS_LABEL[g.status]}</span>
                      <span className="capitalize">{g.priority} priority</span>
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`Manage ${g.title}`}
                      onClick={() => setManagingId(g.id)}
                    >
                      <Settings2 aria-hidden /> Manage
                    </Button>
                    <RowMenu
                      label={g.title}
                      actions={[
                        { label: "Delete", icon: Trash2, destructive: true, onSelect: () => setDeleting(g) },
                      ]}
                    />
                  </div>
                </div>

                <div className="mt-3 space-y-1.5">
                  {g.progress.percent === null ? (
                    <p className="text-sm text-muted-foreground">{g.progress.label}</p>
                  ) : (
                    <>
                      <Progress
                        value={g.progress.percent}
                        aria-valuenow={g.progress.percent}
                        aria-label={`${g.title} progress`}
                      />
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">{g.progress.label}</span>
                        <span className="font-medium">{g.progress.percent}%</span>
                      </div>
                    </>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  {g.nextAction && <span>Next: {g.nextAction.title}</span>}
                  <span>
                    {g.linkedTasks.open} open · {g.linkedTasks.completed} done
                  </span>
                  {g.targetDate && (
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock className="size-3.5" aria-hidden /> Target {g.targetDate}
                      {pastDue && (
                        <strong className="font-medium text-destructive"> · Past target date</strong>
                      )}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New goal</DialogTitle>
            <DialogDescription>
              An outcome you want, and how you'll know you're getting there.
            </DialogDescription>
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

      <Dialog open={managing !== null} onOpenChange={(o) => !o && setManagingId(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          {managing && (
            <>
              <DialogHeader>
                <DialogTitle>{managing.title}</DialogTitle>
                <DialogDescription>{managing.progress.label}</DialogDescription>
              </DialogHeader>
              <GoalDetail goal={managing} />
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this goal?"
        description="Its milestones go with it. Tasks you linked stay, but lose the link's goal view."
        confirmLabel="Delete"
        loading={del.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && del.mutate(deleting.id)}
      />
    </>
  );
}
