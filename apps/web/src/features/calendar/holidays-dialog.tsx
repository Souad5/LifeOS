import { createHolidaySchema, type HolidayDto } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { addBangladeshHolidays, createHoliday, deleteHoliday, listHolidays } from "./calendar-api";
import { longDate } from "./format";

const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Something went wrong");

export function HolidaysDialog({
  open,
  onOpenChange,
  initialYear,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialYear: number;
}) {
  const qc = useQueryClient();
  const [year, setYear] = useState(initialYear);
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const q = useQuery({ queryKey: ["holidays", year], queryFn: () => listHolidays(year), enabled: open });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["holidays"] });
    void qc.invalidateQueries({ queryKey: ["calendar"] });
  };

  const add = useMutation({
    mutationFn: () => createHoliday(createHolidaySchema.parse({ date, name })),
    onSuccess: () => {
      setDate("");
      setName("");
      setErrors({});
      refresh();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      else fail(e);
    },
  });
  const remove = useMutation({
    mutationFn: (h: HolidayDto) => deleteHoliday(h.id),
    onSuccess: refresh,
    onError: fail,
  });
  const defaults = useMutation({
    mutationFn: () => addBangladeshHolidays(year),
    onSuccess: ({ added }) => {
      toast.success(added === 0 ? "Those holidays are already added" : `Added ${added} holidays`);
      refresh();
    },
    onError: fail,
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = createHolidaySchema.safeParse({ date, name });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    add.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Holidays</DialogTitle>
          <DialogDescription>
            Government holidays show on your calendar. Eid, Shab-e-Qadr, Ashura and other moon-dependent days
            change every year, so add them when the government announces them.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between">
          <Button variant="outline" size="icon" aria-label="Previous year" onClick={() => setYear(year - 1)}>
            <ChevronLeft aria-hidden />
          </Button>
          <p className="font-medium tabular-nums" aria-live="polite">
            {year}
          </p>
          <Button variant="outline" size="icon" aria-label="Next year" onClick={() => setYear(year + 1)}>
            <ChevronRight aria-hidden />
          </Button>
        </div>

        {q.isPending && <Skeleton className="h-24" />}
        {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
        {q.data && q.data.length === 0 && (
          <p className="rounded-lg bg-muted/50 px-4 py-6 text-center text-sm text-muted-foreground">
            No holidays added for {year}
          </p>
        )}
        {q.data && q.data.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {q.data.map((h) => (
              <li key={h.id} className="flex items-center gap-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{h.name}</p>
                  <p className="text-xs text-muted-foreground">{longDate(h.date)}</p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete ${h.name}`}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(h)}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}

        <Button variant="outline" loading={defaults.isPending} onClick={() => defaults.mutate()}>
          Add Bangladesh fixed-date holidays for {year}
        </Button>

        <form
          onSubmit={submit}
          noValidate
          className="grid gap-3 border-t pt-4 sm:grid-cols-[10rem_1fr_auto] sm:items-start"
        >
          <Field label="Date" error={errors.date}>
            {(p) => <Input {...p} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}
          </Field>
          <Field label="Name" error={errors.name}>
            {(p) => (
              <Input
                {...p}
                placeholder="e.g. Eid ul-Fitr"
                value={name}
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
          <Button variant="raised" type="submit" className="sm:mt-6" loading={add.isPending}>
            Add holiday
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
