import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LogOut, Menu, Moon, Plus, Settings as SettingsIcon, Sun } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SESSION_KEY, useAuth } from "@/features/auth/auth-context";
import { api } from "@/lib/api";
import { NAV_GROUPS } from "./nav";

const pageTitle = (pathname: string) =>
  NAV_GROUPS.flatMap((g) => g.items).find((i) => pathname === i.to || pathname.startsWith(`${i.to}/`))
    ?.label ?? "LifeOS";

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

function UserMenu() {
  const { user, logout, loggingOut } = useAuth();
  const name = user?.displayName ?? user?.email ?? "Account";
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Account menu" className="rounded-full">
          <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground">
            {initial}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <p className="truncate text-sm font-medium">{user?.displayName ?? "Signed in"}</p>
          <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/settings">
            <SettingsIcon aria-hidden /> Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem disabled={loggingOut} onSelect={logout}>
          <LogOut aria-hidden /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Top bar: menu button (small screens), page title and date, quick add, theme, account. */
export function Navbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { preferences } = useAuth();
  const today = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: preferences?.timezone,
  }).format(new Date());
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-surface/95 px-3 backdrop-blur md:px-8">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Open navigation"
        className="md:hidden"
        onClick={onOpenMenu}
      >
        <Menu className="size-5" aria-hidden />
      </Button>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{pageTitle(pathname)}</p>
        <p className="hidden truncate text-xs text-muted-foreground sm:block">{today}</p>
      </div>
      <Button size="sm" aria-label="New task" onClick={() => navigate("/tasks?new=1")}>
        <Plus aria-hidden />
        <span className="hidden sm:inline">New task</span>
      </Button>
      <ThemeToggle />
      <UserMenu />
    </header>
  );
}
