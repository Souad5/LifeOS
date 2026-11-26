import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Moon, Plus, Sun } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { SESSION_KEY, useAuth } from "@/features/auth/auth-context";
import { api } from "@/lib/api";
import { NAV_GROUPS } from "./nav";

/** The nav group and item for this URL, shown as a breadcrumb. */
const crumbs = (pathname: string) => {
  for (const g of NAV_GROUPS) {
    const item = g.items.find((i) => pathname === i.to || pathname.startsWith(`${i.to}/`));
    if (item) return { group: g.label, page: item.label };
  }
  return { group: null, page: "LifeOS" };
};

function ThemeToggle() {
  const qc = useQueryClient();
  const dark = document.documentElement.dataset.theme === "dark";
  const m = useMutation({
    mutationFn: (theme: "LIGHT" | "DARK") => api("/settings", { method: "PATCH", body: { theme } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: SESSION_KEY }),
  });
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      loading={m.isPending}
      onClick={() => m.mutate(dark ? "LIGHT" : "DARK")}
    >
      {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
    </Button>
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
    <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border bg-surface px-3 md:px-8">
      <SidebarTrigger className="-ml-1" />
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
      <Button size="sm" aria-label="New task" onClick={() => navigate("/tasks?new=1")}>
        <Plus aria-hidden />
        <span className="hidden sm:inline">New task</span>
      </Button>
      <ThemeToggle />
    </header>
  );
}
