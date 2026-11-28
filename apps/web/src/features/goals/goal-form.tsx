import {
  createGoalSchema,
  GOAL_CATEGORIES,
  TASK_PRIORITIES,
  type CreateGoalInput,
  type GoalCategory,
  type GoalMethod,
} from "@lifeos/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/field";
import { SelectField } from "@/components/ui/select-field";
import { ApiError } from "@/lib/api";
import { createGoal } from "./goals-api";

export const CATEGORY_LABEL: Record<GoalCategory, string> = {
  career: "Career",
  financial: "Financial",
  learning: "Learning",
  wellness: "Wellness",
  personal: "Personal",
  custom: "Custom",
};
const METHOD_OPTIONS: { value: GoalMethod; label: string }[] = [
  { value: "manual", label: "I'll set the percentage myself" },
  { value: "milestones", label: "By completed milestones" },
  { value: "measurable", label: "A number to reach (e.g. save ৳50,000)" },
];

export function GoalForm({ onSaved, onClose }: { onSaved: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const key = useRef(crypto.randomUUID()).current; // a retry can't create a duplicate
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<GoalCategory>("personal");
  const [custom, setCustom] = useState("");
  const [priority, setPriority] = useState("medium");
  const [targetDate, setTargetDate] = useState("");
  const [method, setMethod] = useState<GoalMethod>("manual");
  const [percent, setPercent] = useState("0");
  const [target, setTarget] = useState("");
  const [current, setCurrent] = useState("0");
  const [unit, setUnit] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const build = (): CreateGoalInput => ({
    title,
    category,
    ...(category === "custom" ? { customCategory: custom.trim() || null } : {}),
    priority: priority as CreateGoalInput["priority"],
    targetDate: targetDate || null,
    progressMethod: method,
    ...(method === "manual" ? { manualPercent: Number(percent || 0) } : {}),
    ...(method === "measurable"
      ? {
          targetValue: target ? Number(target) : null,
          currentValue: Number(current || 0),
          unit: unit.trim() || null,
        }
      : {}),
  });

  const save = useMutation({
    mutationFn: (body: CreateGoalInput) => createGoal(body, key),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["goals"] });
      onSaved();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      setFormError(e instanceof ApiError ? e.message : "Couldn't save the goal.");
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = createGoalSchema.safeParse(build());
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0] ?? "form"), i.message])));
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <Field label="Title" error={errors.title}>
        {(p) => (
          <Input
            {...p}
            placeholder="e.g. Learn conversational Spanish"
            value={title}
            maxLength={200}
            onChange={(e) => {
              setTitle(e.target.value);
              setErrors((x) => ({ ...x, title: e.target.value.trim() ? "" : "Required" }));
            }}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category">
          {(p) => (
            <SelectField
              {...p}
              value={category}
              onValueChange={(v) => setCategory(v as GoalCategory)}
              options={GOAL_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
            />
          )}
        </Field>
        <Field label="Priority">
          {(p) => (
            <SelectField
              {...p}
              value={priority}
              onValueChange={setPriority}
              options={TASK_PRIORITIES.map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) }))}
            />
          )}
        </Field>
      </div>
      {category === "custom" && (
        <Field label="Custom category name" error={errors.customCategory}>
          {(p) => (
            <Input
              {...p}
              placeholder="e.g. Faith"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
            />
          )}
        </Field>
      )}
      <Field
        label="Target date (optional)"
        error={errors.targetDate}
        hint="A date never completes the goal. You decide when it's done."
      >
        {(p) => (
          <Input {...p} type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
        )}
      </Field>
      <Field label="How do you measure progress?" hint="Pick one. Methods are never mixed.">
        {(p) => (
          <SelectField
            {...p}
            value={method}
            onValueChange={(v) => setMethod(v as GoalMethod)}
            options={METHOD_OPTIONS}
          />
        )}
      </Field>
      {method === "manual" && (
        <Field label="Progress so far (%)" error={errors.manualPercent}>
          {(p) => (
            <Input
              {...p}
              type="number"
              min={0}
              max={100}
              value={percent}
              onChange={(e) => setPercent(e.target.value)}
            />
          )}
        </Field>
      )}
      {method === "measurable" && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Target" error={errors.targetValue}>
            {(p) => (
              <Input
                {...p}
                type="number"
                min={1}
                placeholder="e.g. 50000"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            )}
          </Field>
          <Field label="Current" error={errors.currentValue}>
            {(p) => (
              <Input
                {...p}
                type="number"
                min={0}
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
              />
            )}
          </Field>
          <Field label="Unit" error={errors.unit}>
            {(p) => (
              <Input {...p} placeholder="e.g. BDT" value={unit} onChange={(e) => setUnit(e.target.value)} />
            )}
          </Field>
        </div>
      )}
      {method === "milestones" && (
        <p className="text-sm text-muted-foreground">You'll add milestones after creating the goal.</p>
      )}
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
