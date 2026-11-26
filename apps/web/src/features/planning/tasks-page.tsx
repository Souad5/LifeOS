import * as Dialog from "@radix-ui/react-dialog";
import type { TaskDto, TaskScope } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { Alert, Skeleton } from "@/components/ui/feedback";
import { Select } from "@/components/ui/field";
import { ConfirmDialog } from "./confirm-dialog";
import { deleteTask, listTasks, restoreTask, transitionTask } from "./planning-api";
import { TaskForm } from "./task-form";

const fmt = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

export function TasksPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState<TaskDto | "new" | null>(null);
  const [deleting, setDeleting] = useState<TaskDto | null>(null);
  const [undo, setUndo] = useState<TaskDto | null>(null);

  const q = useQuery({
    queryKey: ["tasks", { status }],
    queryFn: () => listTasks({ status: status || undefined, sort: "dueAt" }),
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["tasks"] });

  const move = useMutation({
    mutationFn: (v: { id: string; action: "complete" | "reopen" | "cancel" }) =>
      transitionTask(v.id, v.action),
    onSuccess: refresh,
  });
  const del = useMutation({
    mutationFn: (v: { t: TaskDto; scope?: TaskScope }) => deleteTask(v.t.id, v.scope),
    onSuccess: (_d, v) => {
      setDeleting(null);
      setUndo(v.t);
      refresh();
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
      <PageHeader
        title="Tasks"
        description="Everything on your plate, with what's overdue called out."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden /> New task
          </Button>
        }
      />
      <div className="mb-4 max-w-xs">
        <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option value="todo">To do</option>
          <option value="in_progress">In progress</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </Select>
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
                      ? "text-muted line-through"
                      : "font-medium"
                  }
                >
                  {t.title}
                </p>
                <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
                  <span className="capitalize">{t.priority}</span>
                  <span>{t.status.replace("_", " ")}</span>
                  {t.dueAt && <span>Due {fmt(t.dueAt)}</span>}
                  {t.overdue && (
                    <span className="inline-flex items-center gap-1 font-medium text-danger">
                      <AlertTriangle className="size-3.5" aria-hidden /> Overdue
                    </span>
                  )}
                  {t.seriesId && <span>Repeats</span>}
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

      <Dialog.Root open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-(--radius-panel) border border-border bg-surface p-5 shadow-lg">
            <Dialog.Title className="mb-1 text-lg font-semibold">
              {editing === "new" ? "New task" : "Edit task"}
            </Dialog.Title>
            <Dialog.Description className="mb-4 text-sm text-muted">
              Fields marked by a label are saved together.
            </Dialog.Description>
            {editing && (
              <TaskForm
                task={editing === "new" ? undefined : editing}
                onSaved={() => setEditing(null)}
                onClose={() => setEditing(null)}
              />
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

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
