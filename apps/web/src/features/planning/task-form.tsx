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
import { Field, Input } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SelectField } from "@/components/ui/select-field";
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
  goals,
  onSaved,
  onClose,
}: {
  task?: TaskDto;
  /** When provided (and not empty), the form offers an optional goal to link the task to. */
  goals?: { id: string; title: string }[];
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
  const [goalId, setGoalId] = useState(task?.goalId ?? "none");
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
        ...(goals && goals.length > 0 ? { goalId: goalId === "none" ? null : goalId } : {}),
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
            <SelectField
              {...p}
              value={priority}
              onValueChange={(v) => setPriority(v as typeof priority)}
              options={TASK_PRIORITIES.map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) }))}
            />
          )}
        </Field>
        <Field label="Due" error={errors.dueAt}>
          {(p) => (
            <Input {...p} type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
          )}
        </Field>
      </div>
      {goals && goals.length > 0 && (
        <Field label="Goal (optional)">
          {(p) => (
            <SelectField
              {...p}
              value={goalId}
              onValueChange={setGoalId}
              options={[
                { value: "none", label: "No goal" },
                ...goals.map((g) => ({ value: g.id, label: g.title })),
              ]}
            />
          )}
        </Field>
      )}
      {!isEdit && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Repeat">
            {(p) => (
              <SelectField
                {...p}
                value={repeat}
                onValueChange={(v) => setRepeat(v as typeof repeat)}
                options={REPEAT.map((v) => ({ value: v, label: REPEAT_LABEL[v] }))}
              />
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
        <fieldset className="space-y-2 rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">Apply changes to</legend>
          <RadioGroup value={scope} onValueChange={(v) => setScope(v as TaskScope)}>
            {SCOPES.map((s) => (
              <div key={s.value} className="flex min-h-11 items-center gap-2 md:min-h-0">
                <RadioGroupItem value={s.value} id={`scope-${s.value}`} />
                <Label htmlFor={`scope-${s.value}`} className="font-normal">
                  {s.label}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </fieldset>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="raised" type="submit" loading={save.isPending}>
          {askScope ? "Apply" : "Save task"}
        </Button>
      </div>
    </form>
  );
}
