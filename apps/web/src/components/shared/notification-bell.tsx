import { Bell } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAttention } from "./use-attention";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Top-bar bell: a count of what needs attention, and where to deal with it. */
export function NotificationBell() {
  const { dueBills, overdueDebts, overdueTasks, total } = useAttention();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={total > 0 ? `Notifications, ${total} need attention` : "Notifications"}
        >
          <Bell aria-hidden />
          {total > 0 && (
            <span
              aria-hidden
              className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground"
            >
              {total > 9 ? "9+" : total}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>Needs attention</DropdownMenuLabel>
        {total === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">You're all caught up.</p>}
        {dueBills > 0 && (
          <DropdownMenuItem asChild>
            <Link to="/finance/recurring">{plural(dueBills, "bill is due", "bills are due")}</Link>
          </DropdownMenuItem>
        )}
        {overdueDebts > 0 && (
          <DropdownMenuItem asChild>
            <Link to="/finance/debts">{plural(overdueDebts, "debt is overdue", "debts are overdue")}</Link>
          </DropdownMenuItem>
        )}
        {overdueTasks > 0 && (
          <DropdownMenuItem asChild>
            <Link to="/tasks?filter=overdue">
              {plural(overdueTasks, "task is overdue", "tasks are overdue")}
            </Link>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
