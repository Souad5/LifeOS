import type { TaskDto, TaskScope } from "@lifeos/shared";
import { PlanTabs } from "./plan-tabs";
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { AlertTriangle, Ban, Pencil, Plus, RotateCcw, Trash2, ListChecks } from "lucide-react";
import { useCallback, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { useOpenNew } from "@/hooks/use-open-new";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RowMenu } from "@/components/shared/row-menu";
import { Alert } from "@/components/ui/feedback";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SelectField } from "@/components/ui/select-field";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { applyOptimistic, mapList } from "@/lib/optimistic";
import { ConfirmDialog } from "./confirm-dialog";
import { listGoals } from "@/features/goals/goals-api";
import { deleteTask, listTasks, restoreTask, transitionTask } from "./planning-api";
import { TaskForm } from "./task-form";

const fmt = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

export function TasksPage() {
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const [status, setStatus] = useState(params.get("filter") === "overdue" ? "overdue" : "all");
  const [allRepeats, setAllRepeats] = useState(false);
  const [editing, setEditing] = useState<TaskDto | "new" | null>(null);
  const [deleting, setDeleting] = useState<TaskDto | null>(null);
  const [undo, setUndo] = useState<TaskDto | null>(null);

  const q = useInfiniteQuery({
    queryKey: ["tasks", { status, allRepeats }],
    placeholderData: keepPreviousData,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      listTasks({
        status: status === "all" || status === "overdue" ? undefined : status,
        overdue: status === "overdue" ? true : undefined,
        sort: "dueAt",
        groupRepeats: allRepeats ? undefined : true,
        cursor: pageParam,
      }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  // The navbar's quick-add menu links here with ?new=1.
  useOpenNew(useCallback(() => setEditing("new"), []));
  // Goals are only fetched once the task form is open, to offer an optional goal link.
  const goalsQ = useQuery({
    queryKey: ["goals", "options"],
    queryFn: () => listGoals(),
    enabled: editing !== null,
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["tasks"] });

  const move = useMutation({
    mutationFn: (v: { id: string; action: "complete" | "reopen" | "cancel" }) =>
      transitionTask(v.id, v.action),
    // The row changes at once. A finished task also leaves the "overdue" lists; the server confirms afterwards.
    onMutate: async (v) => {
      const status: TaskDto["status"] =
        v.action === "complete" ? "completed" : v.action === "cancel" ? "cancelled" : "todo";
      const undoAll = await applyOptimistic(qc, ["tasks"], (d) =>
        mapList<TaskDto>(d, (all) =>
          all.map((t) =>
            t.id === v.id ? { ...t, status, overdue: status === "todo" ? t.overdue : false } : t,
          ),
        ),
      );
      if (status === "todo") return undoAll;
      const undoOverdue = await Promise.all(
        [
          ["tasks", "dashboard-overdue"],
          ["tasks", "calendar-overdue"],
        ].map((key) =>
          applyOptimistic(qc, key, (d) => mapList<TaskDto>(d, (all) => all.filter((t) => t.id !== v.id))),
        ),
      );
      return () => {
        undoAll();
        undoOverdue.forEach((u) => u());
      };
    },
    onSuccess: (_t, v) => {
      toast.success(
        v.action === "complete"
          ? "Task completed"
          : v.action === "reopen"
            ? "Task reopened"
            : "Task cancelled",
      );
    },
    onError: (e, _v, rollback) => {
      rollback?.();
      toast.error(e instanceof Error ? e.message : "Couldn't update the task");
    },
    onSettled: refresh,
  });
  const del = useMutation({
    mutationFn: (v: { t: TaskDto; scope?: TaskScope }) => deleteTask(v.t.id, v.scope),
    // Deleted tasks disappear at once (a repeating series can drop several rows; the refetch shows exactly which).
    onMutate: (v) =>
      applyOptimistic(qc, ["tasks"], (d) => mapList<TaskDto>(d, (all) => all.filter((t) => t.id !== v.t.id))),
    onSuccess: (_d, v) => {
      setDeleting(null);
      setUndo(v.t);
      toast.success(`Deleted “${v.t.title}”`);
    },
    onError: (e, _v, rollback) => {
      rollback?.();
      setDeleting(null);
      toast.error(e instanceof Error ? e.message : "Couldn't delete the task");
    },
    onSettled: refresh,
  });
  const restore = useMutation({
    mutationFn: (id: string) => restoreTask(id),
    onSuccess: () => {
      setUndo(null);
      refresh();
    },
  });

  return (
    <>
      <PlanTabs />
      <PageHeader
        srOnlyTitle
        title="Tasks"
        actions={
          <Button variant="raised" onClick={() => setEditing("new")}>
            <Plus aria-hidden /> New task
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="w-44">
          <SelectField
            aria-label="Filter by status"
            value={status}
            onValueChange={setStatus}
            options={[
              { value: "all", label: "All statuses" },
              { value: "overdue", label: "Overdue" },
              { value: "todo", label: "To do" },
              { value: "in_progress", label: "In progress" },
              { value: "completed", label: "Completed" },
              { value: "cancelled", label: "Cancelled" },
            ]}
          />
        </div>
        <div className="flex min-h-11 items-center gap-2 md:min-h-0">
          <Checkbox
            id="all-repeats"
            checked={allRepeats}
            onCheckedChange={(c) => setAllRepeats(c === true)}
          />
          <Label htmlFor="all-repeats" className="text-sm font-normal">
            Show every upcoming repeat
          </Label>
        </div>
      </div>

      {undo && (
        <Alert tone="info" className="mb-4">
          Deleted “{undo.title}”.{" "}
          <button className="font-medium underline" onClick={() => restore.mutate(undo.id)}>
            Undo
          </button>
        </Alert>
      )}

      {q.isPending && (
        <div data-testid="tasks-loading" className="space-y-3">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      )}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && items.length === 0 && (
        <EmptyState
          icon={ListChecks}
          title="No tasks yet"
          description="Add your first task with New task at the top right."
        />
      )}
      {q.data && items.length > 0 && (
        <ul className="panel divide-y px-4">
          {items.map((t) => (
            <li key={t.id} className="flex items-start gap-3 py-3">
              <Checkbox
                className="mt-0.5"
                checked={t.status === "completed"}
                aria-label={t.status === "completed" ? `Reopen ${t.title}` : `Complete ${t.title}`}
                disabled={t.status === "cancelled"}
                onCheckedChange={() =>
                  move.mutate({ id: t.id, action: t.status === "completed" ? "reopen" : "complete" })
                }
              />
              <div className="min-w-0 flex-1">
                <p
                  className={
                    t.status === "completed" || t.status === "cancelled"
                      ? "text-muted-foreground line-through"
                      : "font-medium"
                  }
                >
                  {t.title}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                  {t.dueAt && <span>Due {fmt(t.dueAt)}</span>}
                  {t.overdue && (
                    <span className="inline-flex items-center gap-1 font-medium text-destructive">
                      <AlertTriangle className="size-3" aria-hidden /> Overdue
                    </span>
                  )}
                  {(t.priority === "urgent" || t.priority === "high") && (
                    <span className="font-medium text-foreground">
                      {t.priority[0]!.toUpperCase() + t.priority.slice(1)} priority
                    </span>
                  )}
                  {t.status === "in_progress" && <span>In progress</span>}
                  {t.status === "cancelled" && <span>Cancelled</span>}
                  {t.seriesId && <span>{t.seriesSummary ? `Repeats · ${t.seriesSummary}` : "Repeats"}</span>}
                </p>
              </div>
              <RowMenu
                label={t.title}
                actions={[
                  { label: "Edit", icon: Pencil, onSelect: () => setEditing(t) },
                  ...(t.status === "cancelled"
                    ? [
                        {
                          label: "Reopen",
                          icon: RotateCcw,
                          onSelect: () => move.mutate({ id: t.id, action: "reopen" }),
                        },
                      ]
                    : t.status === "completed"
                      ? []
                      : [
                          {
                            label: "Cancel task",
                            icon: Ban,
                            onSelect: () => move.mutate({ id: t.id, action: "cancel" }),
                          },
                        ]),
                  {
                    label: "Delete",
                    icon: Trash2,
                    destructive: true,
                    separated: true,
                    onSelect: () => setDeleting(t),
                  },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
      {q.hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
            Load more tasks
          </Button>
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "New task" : "Edit task"}</DialogTitle>
            <DialogDescription>Fields are saved together when you press Save.</DialogDescription>
          </DialogHeader>
          {editing && (
            <TaskForm
              task={editing === "new" ? undefined : editing}
              goals={goalsQ.data?.items.filter((g) => g.status !== "completed" && g.status !== "cancelled")}
              onSaved={() => {
                toast.success(editing === "new" ? "Task created" : "Task updated");
                setEditing(null);
              }}
              onClose={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this task?"
        description="You can undo right after, or restore it later."
        confirmLabel="Delete"
        loading={del.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() =>
          deleting && del.mutate({ t: deleting, scope: deleting.seriesId ? "this" : undefined })
        }
      />
    </>
  );
}
