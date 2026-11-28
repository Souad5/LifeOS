import type { CalendarTaskDto } from "@lifeos/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/field";
import { updateTask } from "@/features/planning/planning-api";
import { ApiError } from "@/lib/api";
import { toWallTime, zonedToInstant } from "@/lib/calendar";

/** Reschedule an existing task. This updates the task's own dates; it never creates a second task. */
export function TaskScheduleForm({
  task,
  tz,
  onSaved,
  onClose,
}: {
  task: CalendarTaskDto;
  tz: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const wall = (iso: string | null) => (iso ? toWallTime(iso, tz) : "");
  const [start, setStart] = useState(wall(task.scheduledStartAt));
  const [end, setEnd] = useState(wall(task.scheduledEndAt));
  const [due, setDue] = useState(wall(task.dueAt));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const inst = (w: string) => (w ? zonedToInstant(w, tz) : null);

  const save = useMutation({
    mutationFn: () =>
      updateTask(task.id, { scheduledStartAt: inst(start), scheduledEndAt: inst(end), dueAt: inst(due) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["calendar"] });
      void qc.invalidateQueries({ queryKey: ["tasks"] });
      onSaved();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      setFormError(e instanceof ApiError ? e.message : "Couldn't save the schedule.");
    },
  });

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setFormError(null);
        const next: Record<string, string> = {};
        if (start && end && zonedToInstant(end, tz) <= zonedToInstant(start, tz))
          next.scheduledEndAt = "End must be after the start";
        if (end && !start) next.scheduledStartAt = "Choose a start time";
        setErrors(next);
        if (Object.keys(next).length === 0) save.mutate();
      }}
    >
      {formError && <Alert tone="error">{formError}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Scheduled start" error={errors.scheduledStartAt} hint={`Time zone: ${tz}`}>
          {(p) => (
            <Input {...p} type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
          )}
        </Field>
        <Field label="Scheduled end" error={errors.scheduledEndAt}>
          {(p) => <Input {...p} type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />}
        </Field>
      </div>
      <Field label="Due" error={errors.dueAt}>
        {(p) => <Input {...p} type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />}
      </Field>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="raised" type="submit" loading={save.isPending}>
          Save schedule
        </Button>
      </div>
    </form>
  );
}
