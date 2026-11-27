import { CalendarDays, LayoutDashboard, ListChecks, Menu, Wallet, type LucideIcon } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { useSidebar } from "@/components/ui/sidebar";
import { cn } from "@/lib/cn";

interface Tab {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Other URLs that count as this tab. */
  also?: string[];
}

const TABS: Tab[] = [
  { to: "/dashboard", label: "Home", icon: LayoutDashboard },
  { to: "/calendar", label: "Calendar", icon: CalendarDays },
  { to: "/tasks", label: "Tasks", icon: ListChecks, also: ["/projects"] },
  { to: "/finance", label: "Finance", icon: Wallet },
];

const matches = (t: Tab, pathname: string) =>
  [t.to, ...(t.also ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`));

const itemClass = (active: boolean) =>
  cn(
    "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
    active ? "text-primary" : "text-muted-foreground",
  );

/**
 * iPhone-style tab bar: the four places you use most, plus More for everything else.
 * Phones only; larger screens use the sidebar. Sits above the home indicator via the safe-area padding.
 */
export function BottomTabBar() {
  const { pathname } = useLocation();
  const { setOpenMobile } = useSidebar();
  const onTab = TABS.some((t) => matches(t, pathname));
  return (
    <nav
      aria-label="Tabs"
      className="pb-safe fixed inset-x-0 bottom-0 z-30 flex border-t bg-surface/95 backdrop-blur md:hidden"
    >
      {TABS.map((t) => {
        const active = matches(t, pathname);
        return (
          <NavLink
            key={t.to}
            to={t.to}
            aria-current={active ? "page" : undefined}
            className={itemClass(active)}
          >
            <t.icon className="size-5" strokeWidth={active ? 2.25 : 1.75} aria-hidden />
            {t.label}
          </NavLink>
        );
      })}
      <button
        type="button"
        aria-haspopup="dialog"
        data-active={!onTab}
        className={itemClass(!onTab)}
        onClick={() => setOpenMobile(true)}
      >
        <Menu className="size-5" strokeWidth={!onTab ? 2.25 : 1.75} aria-hidden />
        More
      </button>
    </nav>
  );
}
