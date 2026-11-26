import type { TaskDto, TaskScope } from "@lifeos/shared";
import { PlanTabs } from "./plan-tabs";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/feedback";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SelectField } from "@/components/ui/select-field";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { ConfirmDialog } from "./confirm-dialog";
import { listGoals } from "@/features/goals/goals-api";
import { deleteTask, listTasks, restoreTask, transitionTask } from "./planning-api";
import { TaskForm } from "./task-form";

const fmt = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

export function TasksPage() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState("all");
  const [editing, setEditing] = useState<TaskDto | "new" | null>(null);
  const [deleting, setDeleting] = useState<TaskDto | null>(null);
  const [undo, setUndo] = useState<TaskDto | null>(null);

  const q = useQuery({
    queryKey: ["tasks", { status }],
    queryFn: () => listTasks({ status: status === "all" ? undefined : status, sort: "dueAt" }),
  });
  // The navbar's quick-add button links here with ?new=1; open the form once, then tidy the URL.
  useEffect(() => {
    if (params.get("new") === "1") {
      setEditing("new");
      setParams({}, { replace: true });
    }
  }, [params, setParams]);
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
    onSuccess: (_t, v) => {
      toast.success(
        v.action === "complete"
          ? "Task completed"
          : v.action === "reopen"
            ? "Task reopened"
            : "Task cancelled",
      );
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't update the task"),
  });
  const del = useMutation({
    mutationFn: (v: { t: TaskDto; scope?: TaskScope }) => deleteTask(v.t.id, v.scope),
    onSuccess: (_d, v) => {
      setDeleting(null);
      setUndo(v.t);
      toast.success(`Deleted “${v.t.title}”`);
      refresh();
    },
    onError: (e) => {
      setDeleting(null);
      toast.error(e instanceof Error ? e.message : "Couldn't delete the task");
    },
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
      <PageHeader title="Tasks" description="Everything on your plate, with what's overdue called out." />
      <div className="mb-4 max-w-xs">
        <SelectField
          aria-label="Filter by status"
          value={status}
          onValueChange={setStatus}
          options={[
            { value: "all", label: "All statuses" },
            { value: "todo", label: "To do" },
            { value: "in_progress", label: "In progress" },
            { value: "completed", label: "Completed" },
            { value: "cancelled", label: "Cancelled" },
          ]}
        />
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
      {q.data && q.data.items.length === 0 && (
        <EmptyState
          title="No tasks yet"
          description="Add your first task to start planning your day."
          action={<Button onClick={() => setEditing("new")}>New task</Button>}
        />
      )}
      {q.data && q.data.items.length > 0 && (
        <ul className="divide-y divide-border rounded-(--radius-panel) border border-border bg-surface">
          {q.data.items.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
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
                <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                  <Badge
                    variant={t.priority === "urgent" || t.priority === "high" ? "default" : "secondary"}
                    className="capitalize"
                  >
                    {t.priority}
                  </Badge>
                  <Badge variant="outline" className="capitalize">
                    {t.status.replace("_", " ")}
                  </Badge>
                  {t.dueAt && <span>Due {fmt(t.dueAt)}</span>}
                  {t.overdue && (
                    <span className="inline-flex items-center gap-1 font-medium text-destructive">
                      <AlertTriangle className="size-3.5" aria-hidden /> Overdue
                    </span>
                  )}
                  {t.seriesId && <Badge variant="outline">Repeats</Badge>}
                </p>
              </div>
              <div className="flex gap-1">
                {t.status === "completed" || t.status === "cancelled" ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Reopen ${t.title}`}
                    onClick={() => move.mutate({ id: t.id, action: "reopen" })}
                  >
                    <RotateCcw className="size-4" aria-hidden />
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Complete ${t.title}`}
                    onClick={() => move.mutate({ id: t.id, action: "complete" })}
                  >
                    <Check className="size-4" aria-hidden />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${t.title}`}
                  onClick={() => setEditing(t)}
                >
                  <Pencil className="size-4" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete ${t.title}`}
                  onClick={() => setDeleting(t)}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </div>
            </li>
          ))}
        </ul>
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
