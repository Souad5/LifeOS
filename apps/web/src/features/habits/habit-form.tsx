import { createHabitSchema, HABIT_TRACKING, type CreateHabitInput, type HabitSchedule } from "@lifeos/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Input } from "@/components/ui/field";
import { Alert } from "@/components/ui/feedback";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select-field";
import { ApiError } from "@/lib/api";
import { createHabit } from "./habits-api";

const TYPE_LABEL: Record<(typeof HABIT_TRACKING)[number], string> = {
  yes_no: "Yes / no (did it or not)",
  quantity: "Count per day (e.g. 5 prayers, 8 glasses of water)",
  duration: "Duration (minutes)",
};
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function HabitForm({ onSaved, onClose }: { onSaved: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const key = useRef(crypto.randomUUID()).current; // retries can't create a duplicate
  const [title, setTitle] = useState("");
  // Local calendar day (YYYY-MM-DD). Set it earlier to start a habit from a past date.
  const [startDate, setStartDate] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [type, setType] = useState<(typeof HABIT_TRACKING)[number]>("yes_no");
  const [target, setTarget] = useState("");
  const [unit, setUnit] = useState("");
  const [kind, setKind] = useState<HabitSchedule["kind"]>("daily");
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [n, setN] = useState("2");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const build = (): CreateHabitInput => ({
    title,
    startDate,
    trackingType: type,
    ...(type !== "yes_no" && target ? { targetValue: Number(target) } : {}),
    ...(type === "quantity" ? { unit: unit.trim() || "times" } : {}),
    ...(type === "duration" ? { unit: "min" } : {}),
    schedule:
      kind === "daily"
        ? { kind: "daily" }
        : kind === "weekdays"
          ? { kind: "weekdays", days }
          : { kind: "every_n_days", n: Number(n) },
  });

  const save = useMutation({
    mutationFn: (body: CreateHabitInput) => createHabit(body, key),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["habits"] });
      onSaved();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      setFormError(e instanceof ApiError ? e.message : "Couldn't save the habit.");
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = createHabitSchema.safeParse(build());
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
      <Field label="Name" error={errors.title}>
        {(p) => (
          <Input
            {...p}
            placeholder="e.g. Read 20 pages"
            value={title}
            maxLength={200}
            onChange={(e) => {
              setTitle(e.target.value);
              setErrors((x) => ({ ...x, title: e.target.value.trim() ? "" : "Required" }));
            }}
          />
        )}
      </Field>
      <Field
        label="Start date"
        error={errors.startDate}
        hint="Pick an earlier date to add a habit you already do and see its history from then."
      >
        {(p) => (
          <Input
            {...p}
            type="date"
            value={startDate}
            max={new Date().toLocaleDateString("en-CA")}
            onChange={(e) => setStartDate(e.target.value)}
          />
        )}
      </Field>
      <Field label="How do you track it?">
        {(p) => (
          <SelectField
            {...p}
            value={type}
            onValueChange={(v) => setType(v as typeof type)}
            options={HABIT_TRACKING.map((v) => ({ value: v, label: TYPE_LABEL[v] }))}
          />
        )}
      </Field>
      {type !== "yes_no" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={type === "duration" ? "Daily goal (minutes)" : "How many per day?"}
            error={errors.targetValue}
          >
            {(p) => (
              <Input
                {...p}
                type="number"
                min={1}
                placeholder={type === "duration" ? "e.g. 30" : "e.g. 5"}
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            )}
          </Field>
          {type === "quantity" && (
            <Field label="Unit" error={errors.unit}>
              {(p) => (
                <Input
                  {...p}
                  placeholder="e.g. prayers, glasses (default: times)"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                />
              )}
            </Field>
          )}
        </div>
      )}
      <Field label="How often?">
        {(p) => (
          <SelectField
            {...p}
            value={kind}
            onValueChange={(v) => setKind(v as typeof kind)}
            options={[
              { value: "daily", label: "Every day" },
              { value: "weekdays", label: "Selected days of the week" },
              { value: "every_n_days", label: "Every N days" },
            ]}
          />
        )}
      </Field>
      {kind === "weekdays" && (
        <fieldset className="flex flex-wrap gap-3">
          <legend className="sr-only">Days of the week</legend>
          {DAYS.map((d, i) => (
            <div key={d} className="flex min-h-11 items-center gap-1.5 md:min-h-0">
              <Checkbox
                id={`day-${i}`}
                checked={days.includes(i)}
                onCheckedChange={(c) =>
                  setDays((cur) => (c === true ? [...cur, i] : cur.filter((x) => x !== i)))
                }
              />
              <Label htmlFor={`day-${i}`} className="font-normal">
                {d}
              </Label>
            </div>
          ))}
        </fieldset>
      )}
      {kind === "every_n_days" && (
        <Field label="Every how many days?" error={errors.schedule}>
          {(p) => (
            <Input {...p} type="number" min={2} max={365} value={n} onChange={(e) => setN(e.target.value)} />
          )}
        </Field>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="raised" type="submit" loading={save.isPending}>
          Save habit
        </Button>
      </div>
    </form>
  );
}
