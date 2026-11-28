import { useQuery } from "@tanstack/react-query";
import { useAuthOptional } from "@/features/auth/auth-context";
import { listDebts, listRecurring } from "@/features/finance/finance-api";
import { isDebtOverdue } from "@/features/finance/overdue";
import { listTasks } from "@/features/planning/planning-api";
import { todayIn } from "@/lib/tz";

/** What needs you now: bills due, overdue tasks and overdue debts. Quiet (zero) while loading or on error. */
export function useAttention() {
  const today = todayIn(useAuthOptional()?.preferences?.timezone ?? "Asia/Dhaka");
  const recurring = useQuery({ queryKey: ["finance", "recurring"], queryFn: listRecurring });
  const debts = useQuery({ queryKey: ["finance", "debts"], queryFn: listDebts });
  const overdue = useQuery({
    queryKey: ["tasks", "dashboard-overdue"],
    queryFn: () => listTasks({ overdue: true, sort: "dueAt" }),
  });
  const dueBills = Array.isArray(recurring.data) ? recurring.data.filter((r) => r.due).length : 0;
  const overdueDebts = Array.isArray(debts.data)
    ? debts.data.filter((d) => isDebtOverdue(d, today)).length
    : 0;
  const overdueTasks = Array.isArray(overdue.data?.items) ? overdue.data.items.length : 0;
  return { dueBills, overdueDebts, overdueTasks, total: dueBills + overdueDebts + overdueTasks };
}
