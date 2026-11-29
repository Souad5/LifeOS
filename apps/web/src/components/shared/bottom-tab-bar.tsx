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

/** One tab. The active one is coloured and its icon rises above the bar; the others are quiet. */
const itemClass = (active: boolean) =>
  cn(
    "flex min-h-12 flex-1 flex-col items-center justify-end gap-0.5 rounded-xl px-1 pt-2.5 pb-1.5 text-[11px] font-medium transition-colors duration-200 ease-out focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:scale-95 motion-reduce:transition-none",
    active ? "text-primary" : "text-muted-foreground hover:text-foreground",
  );

/** The icon, lifted up when its tab is active. */
const iconClass = (active: boolean) =>
  cn(
    "size-5 transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none",
    active && "-translate-y-1.5",
  );

/**
 * Floating tab bar for phones: the four places you use most, plus More for everything else.
 * It hovers above the home indicator as a rounded pill, so it reads as a control rather than a page edge.
 * Larger screens use the sidebar instead.
 */
export function BottomTabBar() {
  const { pathname } = useLocation();
  const { setOpenMobile } = useSidebar();
  const onTab = TABS.some((t) => matches(t, pathname));
  return (
    <nav
      aria-label="Tabs"
      className="fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:hidden"
    >
      <div className="flex w-full max-w-md items-stretch gap-1 rounded-2xl border bg-surface/90 p-1.5 shadow-pop backdrop-blur-md">
        {TABS.map((t) => {
          const active = matches(t, pathname);
          return (
            <NavLink
              key={t.to}
              to={t.to}
              aria-current={active ? "page" : undefined}
              className={itemClass(active)}
            >
              <t.icon className={iconClass(active)} strokeWidth={active ? 2.25 : 1.75} aria-hidden />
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
          <Menu className={iconClass(!onTab)} strokeWidth={!onTab ? 2.25 : 1.75} aria-hidden />
          More
        </button>
      </div>
    </nav>
  );
}
