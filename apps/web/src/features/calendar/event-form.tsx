import { checkEventShape, type EventDto, type EventSavedDto } from "@lifeos/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { toWallTime, zonedToInstant } from "@/lib/calendar";
import { createEvent, updateEvent } from "./calendar-api";

export function EventForm({
  event,
  date,
  tz,
  onSaved,
  onClose,
}: {
  event?: EventDto;
  /** Local date the new event should start on. */
  date: string;
  tz: string;
  onSaved: (e: EventSavedDto) => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const key = useRef(crypto.randomUUID()).current; // a retry can't create a duplicate
  const [title, setTitle] = useState(event?.title ?? "");
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  const [starts, setStarts] = useState(
    event && !event.allDay ? toWallTime(event.startsAt!, tz) : `${date}T09:00`,
  );
  const [ends, setEnds] = useState(event && !event.allDay ? toWallTime(event.endsAt!, tz) : `${date}T10:00`);
  const [startDate, setStartDate] = useState(event?.allDay ? event.startDate! : date);
  const [endDate, setEndDate] = useState(event?.allDay ? (event.endDate ?? event.startDate!) : date);
  const [location, setLocation] = useState(event?.location ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: Parameters<typeof createEvent>[0]) =>
      event ? updateEvent(event.id, body) : createEvent(body, key),
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: ["calendar"] });
      onSaved(saved);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      setFormError(
        e instanceof ApiError ? e.message : "Couldn't save the event. Your input is kept; try again.",
      );
    },
  });

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    setFormError(null);
    const next: Record<string, string> = {};
    if (!title.trim()) next.title = "Required";
    const times = allDay ? null : { startsAt: zonedToInstant(starts, tz), endsAt: zonedToInstant(ends, tz) };
    const problem = checkEventShape(allDay ? { allDay, startDate, endDate } : { allDay, ...times });
    if (problem) next[problem.path] = problem.message;
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    save.mutate({
      title,
      allDay,
      location: location.trim() || null,
      description: description.trim() || null,
      ...(allDay ? { startDate, endDate } : times!),
    });
  };

  const err = (a: string, b: string) => errors[a] ?? errors[b];
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <Field label="Title" error={errors.title}>
        {(p) => (
          <Input
            {...p}
            placeholder="e.g. Dentist appointment"
            value={title}
            maxLength={200}
            onChange={(e) => {
              setTitle(e.target.value);
              setErrors((x) => ({ ...x, title: e.target.value.trim() ? "" : "Required" }));
            }}
          />
        )}
      </Field>
      <div className="flex min-h-11 items-center gap-2 md:min-h-0">
        <Checkbox id="all-day" checked={allDay} onCheckedChange={(c) => setAllDay(c === true)} />
        <Label htmlFor="all-day" className="font-normal">
          All day
        </Label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {allDay ? (
          <>
            <Field label="Starts" error={err("startDate", "")}>
              {(p) => (
                <Input {...p} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              )}
            </Field>
            <Field label="Ends" error={err("endDate", "")}>
              {(p) => (
                <Input {...p} type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              )}
            </Field>
          </>
        ) : (
          <>
            <Field label="Starts" error={err("startsAt", "")} hint={`Time zone: ${tz}`}>
              {(p) => (
                <Input
                  {...p}
                  type="datetime-local"
                  value={starts}
                  onChange={(e) => setStarts(e.target.value)}
                />
              )}
            </Field>
            <Field label="Ends" error={err("endsAt", "")}>
              {(p) => (
                <Input {...p} type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} />
              )}
            </Field>
          </>
        )}
      </div>
      <Field label="Location" error={errors.location}>
        {(p) => (
          <Input
            {...p}
            placeholder="Optional"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        )}
      </Field>
      <Field label="Description" error={errors.description}>
        {(p) => (
          <Input
            {...p}
            placeholder="Optional"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        )}
      </Field>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="raised" type="submit" loading={save.isPending}>
          Save event
        </Button>
      </div>
    </form>
  );
}
