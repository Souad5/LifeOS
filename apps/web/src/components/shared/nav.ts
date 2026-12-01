import {
  BarChart3,
  CalendarDays,
  LayoutDashboard,
  ListChecks,
  Building2,
  Repeat,
  Map as MapIcon,
  Settings,
  Target,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Other URLs that belong to this item (it stays highlighted on them). */
  also?: string[];
  /** Not built yet: the page says so plainly instead of pretending to work. */
  soon?: boolean;
  blurb?: string;
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  { label: "Overview", items: [{ to: "/dashboard", label: "Dashboard", icon: LayoutDashboard }] },
  {
    label: "Plan",
    items: [
      { to: "/calendar", label: "Today & Calendar", icon: CalendarDays },
      { to: "/tasks", label: "Tasks & Projects", icon: ListChecks, also: ["/projects"] },
      { to: "/goals", label: "Goals & Milestones", icon: Target },
      { to: "/habits", label: "Habits", icon: Repeat },
      { to: "/attendance", label: "Office attendance", icon: Building2 },
      { to: "/travel", label: "Travel map", icon: MapIcon },
    ],
  },
  {
    label: "Money",
    items: [{ to: "/finance", label: "Finance", icon: Wallet }],
  },
  {
    label: "Insights",
    items: [
      {
        to: "/reports",
        label: "Analytics & Reports",
        icon: BarChart3,
        blurb: "Productivity trends, habit consistency, spending reports and monthly reviews.",
      },
    ],
  },
  { label: "Preferences", items: [{ to: "/settings", label: "Settings", icon: Settings }] },
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export const isItemActive = (item: NavItem, pathname: string) =>
  [item.to, ...(item.also ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`));
