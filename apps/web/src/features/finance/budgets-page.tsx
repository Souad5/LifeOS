import { formatMoney, parseMoneyInput, type BudgetLineDto, type FinanceCategoryDto } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Check, Copy, Pencil, Plus, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Meter, Ring } from "@/components/shared/meter";
import { ErrorState } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useAuthOptional } from "@/features/auth/auth-context";
import { ApiError } from "@/lib/api";
import { todayIn } from "@/lib/tz";
import { listBudgets, removeBudget, setBudget } from "./finance-api";
import { MonthPicker, monthLabel, shiftMonth } from "./overview-page";
import { AMOUNT_ERROR, useCategories } from "./shared";

const ICON = "size-4";
/** Category | Budget | Spent | Left | Usage | Every month | Actions (from md up; phones stack the cells). */
const COLUMNS =
  "@4xl:grid-cols-[minmax(0,1.4fr)_6.5rem_6.5rem_7rem_minmax(6rem,1fr)_9rem_7rem] @4xl:items-center @4xl:gap-x-4";

/** A budget's amount in the row's own words. */
const isOver = (l: BudgetLineDto) => l.state === "over" && l.remainingMinor < 0;
const isAtLimit = (l: BudgetLineDto) => l.state === "over" && l.remainingMinor === 0;

/** The line as the server will report it once a budget is saved, so the page can show it at once. */
function lineAfterSave(
  categoryId: string,
  month: string,
  limitMinor: number,
  repeats: boolean,
  spentMinor: number,
): BudgetLineDto {
  const over = limitMinor === 0 ? spentMinor > 0 : spentMinor >= limitMinor;
  return {
    categoryId,
    limitMinor,
    spentMinor,
    remainingMinor: limitMinor - spentMinor,
    repeats,
    fromMonth: month,
    percentUsed: limitMinor === 0 ? null : spentMinor / limitMinor,
    state: over ? "over" : limitMinor > 0 && spentMinor * 5 >= limitMinor * 4 ? "warning" : "ok",
  };
}

function BudgetRow({
  month,
  category,
  line,
  pace,
}: {
  month: string;
  category: FinanceCategoryDto;
  line?: BudgetLineDto;
  /** How far through the month we are (0 to 1); only for the current month. */
  pace?: number;
}) {
  const { id, name } = category;
  const qc = useQueryClient();
  const saved = line !== undefined;
  const repeats = line?.repeats ?? false;
  const carriedOver = saved && line.fromMonth < month;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(saved ? (line.limitMinor / 100).toFixed(2) : "");
  const [every, setEvery] = useState(repeats);
  const [error, setError] = useState<string | undefined>();
  const inputRef = useRef<HTMLInputElement>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["finance"] });

  const open = () => {
    setEditing(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };
  const close = () => {
    setEditing(false);
    setText(saved ? (line.limitMinor / 100).toFixed(2) : "");
    setEvery(repeats);
    setError(undefined);
  };

  // Saving closes the editor and shows the new amount straight away; the server catches up behind it.
  const patchCache = async (next: (old: BudgetLineDto[]) => BudgetLineDto[]) => {
    const key = ["finance", "budgets", month];
    await qc.cancelQueries({ queryKey: key });
    const before = qc.getQueryData<BudgetLineDto[]>(key);
    qc.setQueryData<BudgetLineDto[]>(key, (old) => next(old ?? []));
    return { key, before };
  };
  const rollback = (ctx?: { key: string[]; before?: BudgetLineDto[] }) => {
    if (ctx) qc.setQueryData(ctx.key, ctx.before);
  };

  const save = useMutation({
    mutationFn: (limit: number) => setBudget({ month, categoryId: id, limitMinor: limit, repeats: every }),
    onMutate: (limit) => {
      setEditing(false);
      return patchCache((old) => [
        ...old.filter((l) => l.categoryId !== id),
        lineAfterSave(id, month, limit, every, line?.spentMinor ?? 0),
      ]);
    },
    onSuccess: () =>
      toast.success(every ? `${name} budget saved for every month from here` : `${name} budget saved`),
    onError: (e, _l, ctx) => {
      rollback(ctx);
      toast.error(e instanceof ApiError ? e.message : `Couldn't save the ${name} budget. Try again.`);
    },
    onSettled: refresh,
  });

  // Every month: on = keep this budget going from this month; off = this month keeps it, later months don't.
  const toggleRepeat = useMutation({
    mutationFn: async (on: boolean) => {
      const base = { month, categoryId: id, limitMinor: line!.limitMinor };
      if (on) return setBudget({ ...base, repeats: true });
      await setBudget({ ...base, repeats: false });
      await removeBudget(shiftMonth(month, 1), id, "repeat");
    },
    // The switch flips straight away; the server catches up behind it, and the switch goes back if it fails.
    onMutate: (on) =>
      patchCache((old) => old.map((l) => (l.categoryId === id ? { ...l, repeats: on } : l))),
    onSuccess: (_d, on) => {
      toast.success(on ? `${name} budget will repeat every month` : `${name} budget no longer repeats`);
    },
    onError: (_e, _on, ctx) => {
      rollback(ctx);
      toast.error(`Couldn't change ${name} budget. Try again.`);
    },
    onSettled: refresh,
  });

  const remove = useMutation({
    mutationFn: () => removeBudget(month, id),
    onMutate: () => patchCache((old) => old.filter((l) => l.categoryId !== id)),
    onSuccess: () => {
      const gone = line!;
      toast(`${name} budget removed`, {
        action: {
          label: "Undo",
          onClick: () =>
            void setBudget({
              month: gone.fromMonth,
              categoryId: id,
              limitMinor: gone.limitMinor,
              repeats: gone.repeats,
            })
              .then(refresh)
              .catch(() => toast.error("Couldn't restore the budget.")),
        },
      });
    },
    onError: (_e, _v, ctx) => {
      rollback(ctx);
      toast.error(`Couldn't remove the ${name} budget. Try again.`);
    },
    onSettled: refresh,
  });

  const submit = () => {
    const minor = parseMoneyInput(text);
    if (minor === null || minor < 0) return setError(AMOUNT_ERROR);
    save.mutate(minor);
  };

  const over = line ? isOver(line) : false;
  const tone = !line ? "muted" : over ? "danger" : line.state === "ok" ? "accent" : "warning";

  return (
    <li className={`grid grid-cols-3 gap-x-3 gap-y-2 py-3.5 ${COLUMNS}`}>
      {/* Category */}
      <div className="col-span-2 min-w-0 @max-4xl:order-1 @4xl:col-span-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium">
          <span className="truncate">{name}</span>
        </p>
        {carriedOver && (
          <p className="text-xs text-muted-foreground">Carried over from {monthLabel(line.fromMonth)}</p>
        )}
      </div>

      {editing ? (
        <div className="col-span-full space-y-2 @max-4xl:order-3">
          <div className="flex items-start gap-2">
            <div className="flex-1 space-y-1.5">
              <Input
                ref={inputRef}
                inputMode="decimal"
                placeholder="e.g. 5,000"
                aria-label={`${name} budget (৳)`}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `b-${id}-err` : undefined}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setError(undefined);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") submit();
                  if (e.key === "Escape") close();
                }}
              />
              {error && (
                <p id={`b-${id}-err`} className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              )}
            </div>
            <IconButton
              variant="outline"
              label={`Save ${name} budget`}
              icon={<Check className={ICON} />}
              onClick={submit}
            />
            <IconButton
              label={`Cancel editing ${name} budget`}
              icon={<X className={ICON} />}
              onClick={close}
            />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id={`b-${id}-every`} checked={every} onCheckedChange={(v) => setEvery(v === true)} />
            <Label htmlFor={`b-${id}-every`} className="font-normal">
              Repeat every month
            </Label>
            <span className="text-xs text-muted-foreground">
              {every ? "From this month on" : "This month only"}
            </span>
          </div>
        </div>
      ) : saved ? (
        <>
          {/* Budget, spent, left: separate columns on desktop, a captioned trio on a phone. */}
          <div className="@max-4xl:order-3 @4xl:text-right">
            <button
              type="button"
              onClick={open}
              aria-label={`${name} budget ${formatMoney(line.limitMinor)}, click to change`}
              className="-mx-1.5 -my-0.5 rounded-md px-1.5 py-0.5 font-medium tabular-nums transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {formatMoney(line.limitMinor)}
            </button>
            <p className="text-xs text-muted-foreground @4xl:hidden">Budget</p>
          </div>
          <div className="@max-4xl:order-3 @4xl:text-right">
            <p className="tabular-nums">{formatMoney(line.spentMinor)}</p>
            <p className="text-xs text-muted-foreground @4xl:hidden">Spent</p>
          </div>
          <div className="@max-4xl:order-3 @4xl:text-right">
            <p
              className={`tabular-nums ${over ? "font-medium text-destructive" : isAtLimit(line) ? "font-medium text-warning" : ""}`}
            >
              {over ? `−${formatMoney(-line.remainingMinor)}` : formatMoney(line.remainingMinor)}
            </p>
            <p className="text-xs text-muted-foreground @4xl:hidden">
              {over ? "Over budget" : isAtLimit(line) ? "At limit" : "Left"}
            </p>
          </div>
          <div className="col-span-3 @max-4xl:order-4 @4xl:col-span-1">
            <Meter value={line.percentUsed ?? 0} tone={tone} label={`${name} budget used`} marker={pace} />
          </div>
          <div className="col-span-3 flex items-center gap-2 @max-4xl:order-5 @4xl:col-span-1">
            <Switch
              id={`b-${id}-repeat`}
              checked={repeats}
              onCheckedChange={(on) => toggleRepeat.mutate(on)}
              aria-label={`${name} budget repeats every month`}
            />
            <Label htmlFor={`b-${id}-repeat`} className="text-xs font-normal text-muted-foreground">
              Every month
            </Label>
          </div>
          <div className="flex items-center justify-end gap-1 @max-4xl:order-2">
            <Button variant="outline" size="sm" aria-label={`Edit ${name} budget`} onClick={open}>
              <Pencil className={ICON} aria-hidden />
              <span className="@max-4xl:sr-only">Edit</span>
            </Button>
            <IconButton
              label={`Remove ${name} budget`}
              icon={<Trash2 className={ICON} />}
              onClick={() => remove.mutate()}
              className="text-muted-foreground hover:text-destructive"
            />
          </div>
        </>
      ) : (
        <>
          <p className="col-span-full text-sm text-muted-foreground @max-4xl:order-3 @4xl:col-span-5">
            No budget
          </p>
          <div className="flex justify-end @max-4xl:order-2">
            <Button variant="outline" size="sm" aria-label={`Set ${name} budget`} onClick={open}>
              <Plus className={ICON} aria-hidden />
              <span className="@max-4xl:sr-only">Set budget</span>
            </Button>
          </div>
        </>
      )}
    </li>
  );
}

export function BudgetsPage() {
  const tz = useAuthOptional()?.preferences?.timezone ?? "Asia/Dhaka";
  const qc = useQueryClient();
  const [month, setMonth] = useState(() => todayIn(tz).slice(0, 7));
  const last = shiftMonth(month, -1);
  const cats = useCategories();
  const q = useQuery({ queryKey: ["finance", "budgets", month], queryFn: () => listBudgets(month) });
  const lastQ = useQuery({ queryKey: ["finance", "budgets", last], queryFn: () => listBudgets(last) });
  const expense = (cats.data ?? []).filter((c) => c.kind === "expense");
  const lines = q.data ?? [];
  const lineFor = (id: string) => lines.find((l) => l.categoryId === id);

  // Budgets from last month that this month doesn't have yet.
  const copyable = (lastQ.data ?? []).filter(
    (l) => !lineFor(l.categoryId) && expense.some((c) => c.id === l.categoryId),
  );
  const copy = useMutation({
    mutationFn: () =>
      Promise.all(
        copyable.map((l) =>
          setBudget({ month, categoryId: l.categoryId, limitMinor: l.limitMinor, repeats: false }),
        ),
      ),
    onSuccess: () => {
      toast.success(
        `Copied ${copyable.length} ${copyable.length === 1 ? "budget" : "budgets"} from ${monthLabel(last)}`,
      );
      void qc.invalidateQueries({ queryKey: ["finance"] });
    },
    onError: () => {
      toast.error("Couldn't copy all the budgets. Try again.");
      void qc.invalidateQueries({ queryKey: ["finance"] });
    },
  });

  // Most-used budgets first, so what needs attention is at the top; categories without a budget follow.
  const ordered = [...expense].sort((a, b) => {
    const la = lineFor(a.id);
    const lb = lineFor(b.id);
    if (la && lb) return (lb.percentUsed ?? 0) - (la.percentUsed ?? 0);
    if (la) return -1;
    if (lb) return 1;
    return a.name.localeCompare(b.name);
  });
  const budgeted = lines.reduce((s, l) => s + l.limitMinor, 0);
  const spent = lines.reduce((s, l) => s + l.spentMinor, 0);
  const overCount = lines.filter(isOver).length;
  const atLimitCount = lines.filter(isAtLimit).length;
  const nearCount = lines.filter((l) => l.state === "warning").length;
  const today = todayIn(tz);
  const dim = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const isCurrent = today.slice(0, 7) === month;
  const day = Number(today.slice(8, 10));
  const pace = isCurrent ? day / dim : undefined;
  const daysLeft = dim - day + 1;
  const leftMinor = budgeted - spent;
  const perDay = isCurrent && leftMinor > 0 ? Math.floor(leftMinor / daysLeft) : null;
  const used = budgeted === 0 ? 0 : spent / budgeted;
  const ringTone = spent > budgeted ? "danger" : used >= 0.8 ? "warning" : "accent";
  const problems = [
    overCount > 0 && `${overCount} over budget`,
    atLimitCount > 0 && `${atLimitCount} at limit`,
    nearCount > 0 && `${nearCount} near limit`,
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <MonthPicker month={month} onChange={setMonth} />
        {copyable.length > 0 && (
          <Button variant="outline" size="sm" loading={copy.isPending} onClick={() => copy.mutate()}>
            <Copy className={ICON} aria-hidden /> Copy from {monthLabel(last)}
          </Button>
        )}
      </div>

      {(q.isPending || cats.isPending) && <Skeleton className="h-24" />}
      {q.isError && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {cats.data && expense.length === 0 && (
        <p className="panel px-4 py-6 text-center text-sm text-muted-foreground">
          No expense categories yet. Add some under Transactions → Categories, then set budgets here.
        </p>
      )}

      {q.data && lines.length > 0 && (
        <section className="panel space-y-3 p-4" aria-label={`${monthLabel(month)} budget summary`}>
          <p
            className={`flex items-center gap-2 text-sm font-medium ${problems.length ? "text-destructive" : "text-success"}`}
            role="status"
          >
            {problems.length ? (
              <AlertTriangle className="size-4" aria-hidden />
            ) : (
              <CheckCircle2 className="size-4" aria-hidden />
            )}
            {problems.length
              ? problems.join(" · ")
              : `All ${lines.length} ${lines.length === 1 ? "budget" : "budgets"} on track`}
          </p>
          <div className="flex items-center gap-4 sm:gap-6">
            <Ring value={used} tone={ringTone} label="All budgets used">
              <span className="text-xl leading-none font-semibold tabular-nums">{Math.round(used * 100)}%</span>
              <span className="mt-1 text-[11px] text-muted-foreground">used</span>
            </Ring>
            <dl className="grid min-w-0 flex-1 grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
              {(
                [
                  ["Budgeted", formatMoney(budgeted), ""],
                  ["Spent", formatMoney(spent), ""],
                  [
                    leftMinor < 0 ? "Over by" : "Left",
                    formatMoney(Math.abs(leftMinor)),
                    leftMinor < 0 ? "text-destructive" : "",
                  ],
                ] as const
              ).map(([label, v, tone]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className={`truncate text-base font-semibold tabular-nums ${tone}`}>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          {isCurrent && (
            <p className="border-t pt-3 text-sm text-muted-foreground">
              {perDay !== null ? (
                <>
                  <span className="font-medium text-foreground tabular-nums">{formatMoney(perDay)}</span> a day
                  to stay on budget · {daysLeft} {daysLeft === 1 ? "day" : "days"} left
                </>
              ) : (
                <>
                  {daysLeft} {daysLeft === 1 ? "day" : "days"} left this month
                </>
              )}
              <span className="block text-xs">
                The small tick on each bar marks where an even pace would be today.
              </span>
            </p>
          )}
        </section>
      )}

      {q.data && expense.length > 0 && (
        <div className="panel @container px-4" aria-label="Budgets by category">
          <div
            aria-hidden
            className={`hidden gap-x-4 border-b py-2.5 text-xs font-medium text-muted-foreground @4xl:grid ${COLUMNS}`}
          >
            <span>Category</span>
            <span className="text-right">Budget</span>
            <span className="text-right">Spent</span>
            <span className="text-right">Left</span>
            <span>Usage</span>
            <span />
            <span />
          </div>
          <ul className="divide-y">
            {ordered.map((c) => (
              <BudgetRow
                key={`${month}-${c.id}-${lineFor(c.id)?.limitMinor ?? "x"}-${lineFor(c.id)?.repeats ?? "n"}`}
                month={month}
                category={c}
                line={lineFor(c.id)}
                pace={pace}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
