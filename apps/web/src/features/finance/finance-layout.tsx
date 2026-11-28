import { useQuery } from "@tanstack/react-query";
import { NavLink, Outlet } from "react-router-dom";
import { PageHeader } from "@/components/shared/page";
import { cn } from "@/lib/cn";
import { listRecurring } from "./finance-api";

const TABS = [
  { to: "/finance", label: "Overview", end: true },
  { to: "/finance/transactions", label: "Transactions" },
  { to: "/finance/accounts", label: "Accounts" },
  { to: "/finance/recurring", label: "Recurring" },
  { to: "/finance/budgets", label: "Budgets" },
  { to: "/finance/debts", label: "Debts" },
  { to: "/finance/savings", label: "Savings" },
];

export function FinanceLayout() {
  const recurring = useQuery({ queryKey: ["finance", "recurring"], queryFn: listRecurring });
  const dueCount = recurring.data?.filter((r) => r.due).length ?? 0;
  return (
    <>
      <PageHeader title="Finance" />
      <nav
        aria-label="Finance sections"
        className="tabs-scroll mb-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b"
      >
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            ref={(el) => {
              if (el?.getAttribute("aria-current") === "page")
                el.scrollIntoView?.({ inline: "center", block: "nearest" });
            }}
            className={({ isActive }) =>
              cn(
                "-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
                isActive
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )
            }
          >
            {t.label}
            {t.to === "/finance/recurring" && dueCount > 0 && (
              <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-xs text-primary-foreground">
                {dueCount}
                <span className="sr-only"> due</span>
              </span>
            )}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </>
  );
}
