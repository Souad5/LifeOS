import { NavLink, Outlet } from "react-router-dom";
import { PageHeader } from "@/components/shared/page";
import { cn } from "@/lib/cn";

const TABS = [
  { to: "/finance", label: "Overview", end: true },
  { to: "/finance/transactions", label: "Transactions" },
  { to: "/finance/accounts", label: "Accounts" },
  { to: "/finance/budgets", label: "Budgets" },
  { to: "/finance/debts", label: "Debts" },
  { to: "/finance/savings", label: "Savings" },
];

export function FinanceLayout() {
  return (
    <>
      <PageHeader
        title="Finance"
        description="Accounts, transactions, budgets, debts and savings, all in taka (৳). Everything is tracked by hand."
      />
      <nav aria-label="Finance sections" className="mb-5 flex gap-1 overflow-x-auto border-b">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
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
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </>
  );
}
