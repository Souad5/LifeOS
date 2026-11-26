import * as Dialog from "@radix-ui/react-dialog";
import { LogOut, Menu, X } from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-context";
import { cn } from "@/lib/cn";
import { NAV_GROUPS } from "./nav";

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout, loggingOut } = useAuth();
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5 text-lg font-semibold tracking-tight">LifeOS</div>
      <nav aria-label="Main" className="flex-1 space-y-5 overflow-y-auto px-3">
        {NAV_GROUPS.map((g) => (
          <div key={g.label}>
            <p className="px-2 pb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {g.label}
            </p>
            <ul className="space-y-0.5">
              {g.items.map(({ to, label, icon: Icon }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        "flex min-h-11 items-center gap-3 rounded-(--radius-control) px-2 text-sm font-medium transition-colors md:min-h-9",
                        isActive
                          ? "bg-brand-soft text-text"
                          : "text-muted-foreground hover:bg-surface-muted hover:text-text",
                      )
                    }
                  >
                    <Icon className="size-4" aria-hidden />
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-border p-3">
        <p className="truncate px-2 pb-2 text-sm text-muted-foreground" title={user?.email}>
          {user?.displayName ?? user?.email}
        </p>
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start"
          onClick={logout}
          loading={loggingOut}
        >
          <LogOut className="size-4" aria-hidden /> Sign out
        </Button>
      </div>
    </div>
  );
}

export function AppShell() {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      {/* Desktop / tablet-landscape: persistent sidebar */}
      <aside className="sticky top-0 hidden h-dvh border-r border-border bg-surface md:block">
        <SidebarContent />
      </aside>

      {/* Small screens: compact top bar + drawer */}
      <div className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-surface px-3 md:hidden">
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Trigger asChild>
            <Button variant="ghost" size="icon" aria-label="Open navigation">
              <Menu className="size-5" aria-hidden />
            </Button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="anim-fade-in fixed inset-0 z-30 bg-black/40" />
            <Dialog.Content className="anim-drawer fixed inset-y-0 left-0 z-40 w-72 max-w-[85vw] bg-surface shadow-(--shadow-pop)">
              <Dialog.Title className="sr-only">Navigation</Dialog.Title>
              <Dialog.Description className="sr-only">Main navigation menu</Dialog.Description>
              <Dialog.Close asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Close navigation"
                  className="absolute right-2 top-2"
                >
                  <X className="size-5" aria-hidden />
                </Button>
              </Dialog.Close>
              <SidebarContent onNavigate={() => setOpen(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <span className="font-semibold">LifeOS</span>
      </div>

      <main id="main" className="min-w-0 px-4 py-6 md:px-8 md:py-8">
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
