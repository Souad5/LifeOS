import type { OfficeDayDto, OfficeMonthDto, OfficeStatus, OfficeWeekDto } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Meter, Ring } from "@/components/shared/meter";
import { ErrorState, PageHeader } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthOptional } from "@/features/auth/auth-context";
import { cn } from "@/lib/cn";
import { ApiError } from "@/lib/api";
import { todayIn } from "@/lib/tz";
import { applyOptimistic, settle } from "@/lib/optimistic";
import { getOfficeMonth, getOfficeYear, officeKey, officeYearKey, setOfficeDay, setOfficeTarget } from "./office-api";

const STATUS: Record<OfficeStatus, { label: string; short: string; cell: string }> = {
  OFFICE: { label: "Office", short: "Office", cell: "bg-success text-white" },
  HOME: { label: "Home", short: "Home", cell: "border-2 border-primary/50 bg-primary/10 text-foreground" },
  LEAVE: { label: "Leave", short: "Leave", cell: "bg-warning-soft text-warning" },
};
const STATUSES: OfficeStatus[] = ["OFFICE", "HOME", "LEAVE"];
const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DEFAULT_TZ = "Asia/Dhaka";

const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Something went wrong");

/** YYYY-MM-DD arithmetic in UTC, so no local timezone can shift a day. */
const monthShift = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const monthLabel = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, 1)).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
};
const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const shortRange = (start: string, end: string) => {
  const f = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${f(start)} – ${f(end)}`;
};

export function OfficePage() {
  const auth = useAuthOptional();
  const tz = auth?.preferences?.timezone ?? DEFAULT_TZ;
  const weekStartsOn = auth?.preferences?.weekStartsOn ?? 6;
  const [month, setMonth] = useState(() => todayIn(tz).slice(0, 7));
  const q = useQuery({ queryKey: officeKey(month), queryFn: () => getOfficeMonth(month) });
  // Saves live here, not in the dialog: the dialog closes on pick and the save must keep going.
  const save = useSaveDay(month);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Office attendance"
        description="Log where you work each day and see whether you hit your weekly office target."
      />
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <div className="flex flex-col gap-4" role="status" aria-label="Loading office days">
          <Skeleton className="h-40 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      ) : (
        <>
          <ThisWeek data={q.data} save={save} />
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <MonthCard
              data={q.data}
              month={month}
              save={save}
              weekStartsOn={weekStartsOn}
              onMonth={(n) => setMonth((m) => monthShift(m, n))}
              onToday={() => setMonth(todayIn(tz).slice(0, 7))}
            />
            <WeeksCard data={q.data} />
          </div>
          <YearCard startYear={Number(month.slice(0, 4))} />
        </>
      )}
    </div>
  );
}

function ThisWeek({ data, save }: { data: OfficeMonthDto; save: ReturnType<typeof useSaveDay> }) {
  const { thisWeek, target, today, days } = data;
  const todayStatus = days.find((d) => d.date === today)?.status ?? null;
  const left = Math.max(0, target - thisWeek.office);
  return (
    <Card>
      <CardContent className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-5">
          <Ring
            value={target > 0 ? thisWeek.office / target : 0}
            tone={left === 0 ? "accent" : "muted"}
            size={104}
            label={`This week: ${thisWeek.office} of ${target} office days`}
          >
            <span className="text-2xl font-semibold tabular-nums">
              {thisWeek.office}/{target}
            </span>
            <span className="text-[11px] text-muted-foreground">office</span>
          </Ring>
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">This week · {shortRange(thisWeek.start, thisWeek.end)}</p>
            <p className="mt-0.5 font-semibold">
              {left === 0 ? "Weekly target reached" : `${left} more office ${left === 1 ? "day" : "days"} to reach ${target}`}
            </p>
          </div>
        </div>
        <div className="sm:ml-auto sm:min-w-[18rem]">
          <p className="mb-2 text-sm font-medium">Today</p>
          <StatusButtons
            date={today}
            current={todayStatus}
            save={save}
            label={`Today, ${dayLabel(today)}`}
            size="lg"
          />
        </div>
      </CardContent>
    </Card>
  );
}

/** Three choices for one day. Pressing the chosen one again clears the day. */
function StatusButtons({
  date,
  current,
  save,
  label,
  size = "default",
  onPicked,
}: {
  date: string;
  current: OfficeStatus | null;
  save: ReturnType<typeof useSaveDay>;
  label: string;
  size?: "default" | "lg";
  onPicked?: () => void;
}) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-3 gap-2">
      {STATUSES.map((s) => {
        const pressed = current === s;
        return (
          <Button
            key={s}
            type="button"
            size={size === "lg" ? "lg" : "default"}
            variant={pressed ? "default" : "outline"}
            aria-pressed={pressed}
            onClick={() => {
              save.mutate({ date, status: pressed ? null : s });
              onPicked?.();
            }}
            className={cn("min-h-11", pressed && STATUS[s].cell)}
          >
            {STATUS[s].label}
          </Button>
        );
      })}
    </div>
  );
}

/** Saves one day at once: the calendar shows the choice before the server answers. */
function useSaveDay(month: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["office", "day"],
    mutationFn: (v: { date: string; status: OfficeStatus | null }) => setOfficeDay(v.date, v.status),
    onMutate: async (v) => {
      const rollback = await applyOptimistic(qc, ["office"], (data) => {
        const d = data as OfficeMonthDto;
        // Only the month this day belongs to changes; other months' caches are left alone.
        if (!d.days || !v.date.startsWith(`${d.month}-`)) return data;
        const rest = d.days.filter((x) => x.date !== v.date);
        const days = v.status ? [...rest, { date: v.date, status: v.status } as OfficeDayDto] : rest;
        return { ...d, days: days.sort((a, b) => a.date.localeCompare(b.date)) };
      });
      return { rollback };
    },
    onError: (e, _v, ctx) => {
      ctx?.rollback();
      fail(e);
    },
    onSettled: () => {
      settle(qc, ["office", "day"], officeKey(month));
      // The yearly card counts days too; refresh it once the last save has landed.
      if (qc.isMutating({ mutationKey: ["office", "day"] }) <= 1) void qc.invalidateQueries({ queryKey: ["office", "year"] });
    },
  });
}

function MonthCard({
  data,
  month,
  save,
  weekStartsOn,
  onMonth,
  onToday,
}: {
  data: OfficeMonthDto;
  month: string;
  save: ReturnType<typeof useSaveDay>;
  weekStartsOn: number;
  onMonth: (n: number) => void;
  onToday: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const byDate = new Map(data.days.map((d) => [d.date, d.status]));
  const first = `${month}-01`;
  const offset = (new Date(`${first}T00:00:00Z`).getUTCDay() - weekStartsOn + 7) % 7;
  const daysInMonth = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(offset).fill(null)];
  for (let i = 1; i <= daysInMonth; i++) cells.push(`${month}-${String(i).padStart(2, "0")}`);
  while (cells.length % 7 !== 0) cells.push(null);
  const weekdays = Array.from({ length: 7 }, (_, i) => WEEKDAY[(weekStartsOn + i) % 7]!);

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">{monthLabel(month)}</CardTitle>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={onToday} className="min-h-11 md:min-h-8">
            Today
          </Button>
          <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => onMonth(-1)}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="icon" aria-label="Next month" onClick={() => onMonth(1)}>
            <ChevronRight />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <div role="grid" aria-label={`${monthLabel(month)} office days`} className="grid grid-cols-7 gap-1">
          {weekdays.map((w) => (
            <div key={w} role="columnheader" className="pb-1 text-center text-[11px] font-medium text-muted-foreground">
              {w}
            </div>
          ))}
          {cells.map((iso, i) => {
            if (!iso) return <div key={`b${i}`} aria-hidden />;
            const status = byDate.get(iso) ?? null;
            const isToday = iso === data.today;
            const dayNo = Number(iso.slice(8));
            return (
              <button
                key={iso}
                type="button"
                onClick={() => setPicked(iso)}
                aria-label={`${dayLabel(iso)}${isToday ? ", today" : ""}${status ? `, ${STATUS[status].label}` : ", not logged"}`}
                aria-current={isToday ? "date" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center rounded-lg text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 md:min-h-12",
                  // Today stands out until the day is over; the next day it looks like any other.
                  isToday && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                  status ? STATUS[status].cell : isToday ? "bg-primary/15 font-semibold text-primary" : "text-foreground",
                )}
              >
                <span className="font-semibold tabular-nums">{dayNo}</span>
                {status ? (
                  <span className="mt-0.5 text-[10px] leading-none">{STATUS[status].short}</span>
                ) : isToday ? (
                  <span className="mt-0.5 text-[10px] leading-none">Today</span>
                ) : null}
              </button>
            );
          })}
        </div>
        <Legend />
      </CardContent>
      <DayDialog
        date={picked}
        current={picked ? (byDate.get(picked) ?? null) : null}
        save={save}
        onClose={() => setPicked(null)}
      />
    </Card>
  );
}

function Legend() {
  return (
    <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {STATUSES.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className={cn("inline-block size-3 rounded-sm", STATUS[s].cell)} aria-hidden />
          {STATUS[s].label}
        </span>
      ))}
    </div>
  );
}

function DayDialog({
  date,
  current,
  save,
  onClose,
}: {
  date: string | null;
  current: OfficeStatus | null;
  save: ReturnType<typeof useSaveDay>;
  onClose: () => void;
}) {
  return (
    <Dialog open={date !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{date ? dayLabel(date) : ""}</DialogTitle>
          <DialogDescription>Choose where you worked. Pick the same again to clear it.</DialogDescription>
        </DialogHeader>
        {date && (
          <StatusButtons
            date={date}
            current={current}
            save={save}
            label={`Status for ${dayLabel(date)}`}
            onPicked={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function WeeksCard({ data }: { data: OfficeMonthDto }) {
  const s = data.summary;
  const { target } = data;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Weekly target</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Office days" value={s.officeDays} />
          <Stat label="Weeks on target" value={`${s.weeksMet}/${s.weeksCounted}`} />
          <Stat label="Home days" value={s.homeDays} />
        </div>
        <TargetStepper target={target} month={data.month} />
        <ul className="flex flex-col gap-3">
          {data.weeks.map((w) => (
            <WeekRow key={w.start} week={w} target={target} />
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          A week counts towards the score only when all its days fall in this month.
        </p>
      </CardContent>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg bg-muted/50 px-2 py-3">
      <p className="text-lg font-semibold tabular-nums">{value}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}

function WeekRow({ week, target }: { week: OfficeWeekDto; target: number }) {
  const label = shortRange(week.start, week.end);
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className={cn(!week.counted && "text-muted-foreground")}>
          {label}
          {!week.counted && <span className="ml-1.5 text-xs">(partial)</span>}
        </span>
        <span className={cn("tabular-nums", week.met ? "font-medium text-primary" : "text-muted-foreground")}>
          {week.office}/{target} office{week.met ? " · met" : ""}
        </span>
      </div>
      <Meter
        value={target > 0 ? week.office / target : 0}
        tone={week.met ? "accent" : "warning"}
        label={`${label}: ${week.office} of ${target} office days`}
      />
    </li>
  );
}

function TargetStepper({ target, month }: { target: number; month: string }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationKey: ["office", "target"],
    mutationFn: (perWeek: number) => setOfficeTarget(perWeek),
    onMutate: async (perWeek) => {
      const rollback = await applyOptimistic(qc, ["office"], (data) => ({
        ...(data as OfficeMonthDto),
        target: perWeek,
      }));
      return { rollback };
    },
    onError: (e, _v, ctx) => {
      ctx?.rollback();
      fail(e);
    },
    onSettled: () => settle(qc, ["office", "target"], officeKey(month)),
  });
  const set = (n: number) => {
    if (n < 1 || n > 7 || n === target) return;
    m.mutate(n);
  };
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
      <div>
        <p className="text-sm font-medium">Office days per week</p>
        <p className="text-xs text-muted-foreground">Used for every week shown here.</p>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Fewer office days" disabled={target <= 1} onClick={() => set(target - 1)}>
          <Minus />
        </Button>
        <span className="w-6 text-center text-lg font-semibold tabular-nums" aria-live="polite">
          {target}
        </span>
        <Button variant="outline" size="icon" aria-label="More office days" disabled={target >= 7} onClick={() => set(target + 1)}>
          <Plus />
        </Button>
      </div>
    </div>
  );
}

const MONTH_SHORT = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleString("en-GB", { month: "short", timeZone: "UTC" });

/** Office days for a whole calendar year, with a bar per month. */
function YearCard({ startYear }: { startYear: number }) {
  const [year, setYear] = useState(startYear);
  const q = useQuery({ queryKey: officeYearKey(year), queryFn: () => getOfficeYear(year) });
  const data = q.data;
  const peak = Math.max(1, ...(data?.months.map((m) => m.office) ?? [1]));
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="text-base">Office days in {year}</CardTitle>
          {data && (
            <p className="mt-1 text-sm text-muted-foreground">
              {data.totals.homeDays} home · {data.totals.leaveDays} leave
            </p>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Previous year" onClick={() => setYear((y) => y - 1)}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="icon" aria-label="Next year" onClick={() => setYear((y) => y + 1)}>
            <ChevronRight />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : !data ? (
          <Skeleton className="h-64 w-full rounded-lg" />
        ) : (
          <div className="flex flex-col gap-6">
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-semibold tabular-nums">{data.totals.officeDays}</span>
              <span className="text-muted-foreground">office {data.totals.officeDays === 1 ? "day" : "days"} so far</span>
            </div>
            <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {data.months.map((m) => {
                const future = m.month > data.today.slice(0, 7);
                return (
                  <li key={m.month} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className={cn(future && "text-muted-foreground")}>{MONTH_SHORT(m.month)}</span>
                      <span className="tabular-nums">
                        {m.office}
                        <span className="text-muted-foreground"> office</span>
                        {m.home > 0 && <span className="text-muted-foreground"> · {m.home} home</span>}
                      </span>
                    </div>
                    <Meter
                      value={m.office / peak}
                      tone={m.office > 0 ? "accent" : "muted"}
                      label={`${MONTH_SHORT(m.month)} ${year}: ${m.office} office days`}
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

