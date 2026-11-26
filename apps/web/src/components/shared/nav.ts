import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  HeartPulse,
  LayoutDashboard,
  ListChecks,
  Repeat,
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
      {
        to: "/calendar",
        label: "Today & Calendar",
        icon: CalendarDays,
        soon: true,
        blurb: "Daily agenda, week and month views, events and deadlines.",
      },
      { to: "/tasks", label: "Tasks & Projects", icon: ListChecks, also: ["/projects"] },
      {
        to: "/goals",
        label: "Goals & Milestones",
        icon: Target,
        soon: true,
        blurb: "Long-term goals, milestones, progress tracking and linked tasks.",
      },
      { to: "/habits", label: "Habits", icon: Repeat },
    ],
  },
  {
    label: "Money",
    items: [
      {
        to: "/finance",
        label: "Finance",
        icon: Wallet,
        soon: true,
        blurb: "Accounts, income, expenses, budgets, savings, debts and transactions in BDT.",
      },
    ],
  },
  {
    label: "Life",
    items: [
      {
        to: "/wellness",
        label: "Health & Wellness",
        icon: HeartPulse,
        soon: true,
        blurb: "Sleep, exercise, water, weight, mood and personal wellness logs.",
      },
      {
        to: "/journal",
        label: "Journal & Notes",
        icon: BookOpen,
        soon: true,
        blurb: "Private daily journal, quick notes, tags and search.",
      },
    ],
  },
  {
    label: "Insights",
    items: [
      {
        to: "/reports",
        label: "Analytics & Reports",
        icon: BarChart3,
        soon: true,
        blurb: "Productivity trends, habit consistency, spending reports and monthly reviews.",
      },
      {
        to: "/notifications",
        label: "Notifications",
        icon: Bell,
        soon: true,
        blurb: "Reminders, overdue tasks and upcoming events.",
      },
    ],
  },
  { label: "Preferences", items: [{ to: "/settings", label: "Settings", icon: Settings }] },
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export const isItemActive = (item: NavItem, pathname: string) =>
  [item.to, ...(item.also ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`));
