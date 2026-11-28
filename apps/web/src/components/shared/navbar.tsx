import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CalendarPlus,
  ChevronRight,
  ListChecks,
  Moon,
  Plus,
  Repeat,
  Sun,
  Target,
  Wallet,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import type { AuthSessionState } from "@lifeos/shared";
import { toast } from "sonner";
import { SESSION_KEY, applyTheme, isDarkTheme, useAuth } from "@/features/auth/auth-context";
import { api } from "@/lib/api";
import { NAV_GROUPS, isItemActive } from "./nav";
import { NotificationBell } from "./notification-bell";

/** The nav group and item for this URL, shown as a breadcrumb. */
const crumbs = (pathname: string) => {
  for (const g of NAV_GROUPS) {
    const item = g.items.find((i) => isItemActive(i, pathname));
    if (item) return { group: g.label, page: item.label };
  }
  return { group: null, page: "Sk-Life" };
};

function ThemeToggle() {
  const qc = useQueryClient();
  const { preferences } = useAuth();
  const dark = isDarkTheme(preferences?.theme);
  // Optimistic: the colours change on the click; saving happens in the background and is undone if it fails.
  const m = useMutation({
    mutationFn: (theme: "LIGHT" | "DARK") => api("/settings", { method: "PATCH", body: { theme } }),
    onMutate: async (theme) => {
      await qc.cancelQueries({ queryKey: SESSION_KEY });
      const previous = qc.getQueryData<AuthSessionState>(SESSION_KEY);
      if (previous?.authenticated) {
        const next: AuthSessionState = { ...previous, preferences: { ...previous.preferences, theme } };
        qc.setQueryData(SESSION_KEY, next);
      }
      applyTheme(theme);
      return { previous };
    },
    onError: (_e, _theme, ctx) => {
      if (ctx?.previous?.authenticated) {
        qc.setQueryData(SESSION_KEY, ctx.previous);
        applyTheme(ctx.previous.preferences.theme);
      }
      toast.error("Couldn't save your theme. It was put back.");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: SESSION_KEY }),
  });
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      onClick={() => m.mutate(dark ? "LIGHT" : "DARK")}
    >
      {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
    </Button>
  );
}

/** Where each quick-add choice goes. The page opens its own "new" form (see useOpenNew). */
const QUICK_ADD = [
  { to: "/tasks?new=1", label: "New task", icon: ListChecks },
  { to: "/calendar?new=1", label: "New event", icon: CalendarPlus },
  { to: "/habits?new=1", label: "New habit", icon: Repeat },
  { to: "/finance/transactions?new=1", label: "Add transaction", icon: Wallet },
  { to: "/goals?new=1", label: "New goal", icon: Target },
];

/** A quiet "+ New" menu: the top bar shouldn't shout, and it can create more than tasks. */
function QuickAdd({ onPick }: { onPick: (to: string) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" aria-label="Quick add">
          <Plus aria-hidden />
          <span className="hidden sm:inline">New</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel>Add something</DropdownMenuLabel>
        {QUICK_ADD.map(({ to, label, icon: Icon }) => (
          <DropdownMenuItem key={to} onSelect={() => onPick(to)}>
            <Icon aria-hidden /> {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Top bar: sidebar toggle, page title and date, quick add, theme toggle. */
export function Navbar() {
  const { pathname } = useLocation();
  const crumb = crumbs(pathname);
  const navigate = useNavigate();
  const { preferences } = useAuth();
  const today = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: preferences?.timezone,
  }).format(new Date());
  return (
    <header className="pt-safe sticky top-0 z-20 flex h-[calc(4rem+env(safe-area-inset-top))] items-center gap-2 border-b border-border bg-surface px-3 md:px-8">
      <SidebarTrigger className="-ml-1 size-11 md:size-9" />
      <Separator orientation="vertical" className="mr-1 h-5" />
      <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">
        {crumb.group && (
          <>
            <span className="hidden truncate text-muted-foreground sm:inline">{crumb.group}</span>
            <ChevronRight className="hidden size-3.5 shrink-0 text-muted-foreground sm:block" aria-hidden />
          </>
        )}
        <span className="truncate font-medium" aria-current="page">
          {crumb.page}
        </span>
      </nav>
      <p className="hidden shrink-0 pr-2 text-sm text-muted-foreground lg:block">{today}</p>
      <QuickAdd onPick={(to) => navigate(to)} />
      <NotificationBell />
      <ThemeToggle />
    </header>
  );
}
