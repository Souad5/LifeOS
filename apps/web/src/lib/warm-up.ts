import type { QueryClient } from "@tanstack/react-query";
import { listCategories, listAccounts } from "@/features/finance/finance-api";
import { listGoals } from "@/features/goals/goals-api";
import { listHabits } from "@/features/habits/habits-api";

/**
 * Right after sign-in, quietly load the data the main pages open with, so tapping to them shows content at once.
 * Each uses exactly the key its page uses, and anything already fresh is skipped.
 */
export function warmUpData(qc: QueryClient) {
  const warm = (queryKey: unknown[], queryFn: () => Promise<unknown>) =>
    void qc.prefetchQuery({ queryKey, queryFn }).catch(() => undefined);
  warm(["habits"], listHabits);
  warm(["finance", "accounts", { includeArchived: false }], () => listAccounts(false));
  warm(["finance", "categories"], () => listCategories());
  warm(["goals", { status: "all" }], () => listGoals("all"));
}

/** Run `task` when the browser is idle (or soon after, where that isn't supported), so it never slows what you're doing. */
export function whenIdle(task: () => void, timeout = 2000) {
  const ric = (
    window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
  ).requestIdleCallback;
  if (ric) ric(task, { timeout });
  else window.setTimeout(task, 1500);
}
