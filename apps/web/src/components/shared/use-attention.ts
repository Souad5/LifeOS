import { useQuery } from "@tanstack/react-query";
import { listRecurring } from "@/features/finance/finance-api";
import { listTasks } from "@/features/planning/planning-api";

/** What needs you now: recurring bills due and overdue tasks. Quiet (zero) while loading or on error. */
export function useAttention() {
  const recurring = useQuery({ queryKey: ["finance", "recurring"], queryFn: listRecurring });
  const overdue = useQuery({
    queryKey: ["tasks", "dashboard-overdue"],
    queryFn: () => listTasks({ overdue: true, sort: "dueAt" }),
  });
  const dueBills = Array.isArray(recurring.data) ? recurring.data.filter((r) => r.due).length : 0;
  const overdueTasks = Array.isArray(overdue.data?.items) ? overdue.data.items.length : 0;
  return { dueBills, overdueTasks, total: dueBills + overdueTasks };
}
