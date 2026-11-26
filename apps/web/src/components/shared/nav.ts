import { FolderKanban, ListChecks, Repeat, Settings, type LucideIcon } from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

/**
 * Only routes that are actually implemented are listed here. Each module adds its entry
 * when it ships, so the navigation never contains dead links.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Plan",
    items: [
      { to: "/tasks", label: "Tasks", icon: ListChecks },
      { to: "/projects", label: "Projects", icon: FolderKanban },
    ],
  },
  { label: "Growth", items: [{ to: "/habits", label: "Habits", icon: Repeat }] },
  { label: "Preferences", items: [{ to: "/settings", label: "Settings", icon: Settings }] },
];
