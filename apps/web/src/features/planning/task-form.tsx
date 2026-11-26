import {
  createTaskSchema,
  taskTitleSchema,
  TASK_PRIORITIES,
  type CreateTaskInput,
  type RecurrenceRule,
  type TaskDto,
  type TaskScope,
} from "@lifeos/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Field, Input, Select } from "@/components/ui/field";
import { ApiError } from "@/lib/api";
import { createTask, updateTask } from "./planning-api";

const REPEAT = ["none", "daily", "every_n_days", "weekdays", "monthly_day"] as const;
const REPEAT_LABEL: Record<(typeof REPEAT)[number], string> = {
  none: "Doesn't repeat",
  daily: "Every day",
  every_n_days: "Every N days",
  weekdays: "Every weekday (Mon–Fri)",
  monthly_day: "Monthly on the due day",
};
const SCOPES: { value: TaskScope; label: string }[] = [
  { value: "this", label: "This occurrence only" },
  { value: "future", label: "This and future occurrences" },
  { value: "series", label: "The entire series" },
];

const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function TaskForm({
  task,
  onSaved,
  onClose,
}: {
  task?: TaskDto;
  onSaved: (t: TaskDto) => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const isEdit = !!task;
  // One key per form open: a retry after a failed request can't create a duplicate.
  const idempotencyKey = useRef(crypto.randomUUID()).current;

  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [priority, setPriority] = useState(task?.priority ?? "medium");
  const [dueAt, setDueAt] = useState(toLocalInput(task?.dueAt ?? null));
  const [repeat, setRepeat] = useState<(typeof REPEAT)[number]>("none");
  const [n, setN] = useState(2);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [askScope, setAskScope] = useState(false);
  const [scope, setScope] = useState<TaskScope>("this");

  // Validate as the user types, using the same schema the server uses.
  const changeTitle = (v: string) => {
    setTitle(v);
    const r = taskTitleSchema.safeParse(v);
    setErrors((e) => {
      const rest = { ...e };
      delete rest.title;
      return r.success ? rest : { ...rest, title: r.error.issues[0]!.message };
    });
  };

  const rule = (): RecurrenceRule | undefined => {
    if (repeat === "none") return undefined;
    if (repeat === "every_n_days") return { kind: "every_n_days", n };
    if (repeat === "weekdays") return { kind: "weekdays", days: [1, 2, 3, 4, 5] };
    if (repeat === "monthly_day") return { kind: "monthly_day", day: dueAt ? new Date(dueAt).getDate() : 1 };
    return { kind: "daily" };
  };

  const save = useMutation({
    mutationFn: (s?: TaskScope) => {
      const base = {
        title,
        description: description.trim() ? description : null,
        priority: priority as CreateTaskInput["priority"],
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
      };
      if (task) return updateTask(task.id, base, s);
      const r = rule();
      const localTime = dueAt ? dueAt.slice(11, 16) : "09:00";
      return createTask(r ? { ...base, recurrence: { rule: r, localTime } } : base, idempotencyKey);
    },
    onSuccess: (t) => {
      void qc.invalidateQueries({ queryKey: ["tasks"] });
      onSaved(t);
    },
    onError: (e) => {
      setAskScope(false);
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      setFormError(e instanceof ApiError ? e.message : "Couldn't save the task.");
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = createTaskSchema.safeParse({
      title,
      description: description.trim() ? description : null,
      priority,
      dueAt: dueAt ? new Date(dueAt).toISOString() : null,
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0] ?? "form"), i.message])));
      return;
    }
    setErrors({});
    if (task?.seriesId && !askScope) return setAskScope(true);
    save.mutate(task?.seriesId ? scope : undefined);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <Field label="Title" error={errors.title}>
        {(p) => (
          <Input
            {...p}
            placeholder="e.g. Pay electricity bill"
            value={title}
            onChange={(e) => changeTitle(e.target.value)}
            maxLength={200}
          />
        )}
      </Field>
      <Field label="Description" error={errors.description}>
        {(p) => (
          <Input
            {...p}
            placeholder="Add details (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Priority">
          {(p) => (
            <Select {...p} value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)}>
              {TASK_PRIORITIES.map((v) => (
                <option key={v} value={v}>
                  {v[0]!.toUpperCase() + v.slice(1)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Due" error={errors.dueAt}>
          {(p) => (
            <Input {...p} type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
          )}
        </Field>
      </div>
      {!isEdit && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Repeat">
            {(p) => (
              <Select {...p} value={repeat} onChange={(e) => setRepeat(e.target.value as typeof repeat)}>
                {REPEAT.map((v) => (
                  <option key={v} value={v}>
                    {REPEAT_LABEL[v]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {repeat === "every_n_days" && (
            <Field label="Every how many days?">
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  min={1}
                  max={365}
                  placeholder="e.g. 2"
                  value={n}
                  onChange={(e) => setN(Number(e.target.value))}
                />
              )}
            </Field>
          )}
        </div>
      )}
      {askScope && (
        <fieldset className="space-y-2 rounded-(--radius-control) border border-border p-3">
          <legend className="px-1 text-sm font-medium">Apply changes to</legend>
          {SCOPES.map((s) => (
            <label key={s.value} className="flex min-h-11 items-center gap-2 text-sm md:min-h-0">
              <input
                type="radio"
                name="scope"
                checked={scope === s.value}
                onChange={() => setScope(s.value)}
              />
              {s.label}
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          {askScope ? "Apply" : "Save task"}
        </Button>
      </div>
    </form>
  );
}
