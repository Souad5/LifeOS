import { ChevronsUpDown, LogOut, Settings as SettingsIcon } from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAuth } from "@/features/auth/auth-context";
import { cn } from "@/lib/cn";
import { NAV_GROUPS, isItemActive } from "./nav";
import { useAttention } from "./use-attention";

function Brand() {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton size="lg" asChild tooltip="Sk-Life">
          <Link to="/dashboard">
            <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sm font-semibold text-sidebar-primary-foreground">
              L
            </span>
            <span className="grid flex-1 text-left leading-tight">
              <span className="truncate text-sm font-semibold">Sk-Life</span>
              <span className="truncate text-xs text-muted-foreground">Personal workspace</span>
            </span>
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function UserCard() {
  const { user, logout, loggingOut } = useAuth();
  const { isMobile } = useSidebar();
  const name = user?.displayName ?? user?.email ?? "Account";
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              aria-label={`${user?.displayName ?? "Signed in"}, account menu`}
              className="data-[state=open]:bg-sidebar-accent"
            >
              <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-sm font-medium text-primary-foreground">
                {name.trim().charAt(0).toUpperCase() || "?"}
              </span>
              <span className="grid flex-1 text-left leading-tight">
                <span className="truncate text-sm font-medium">{user?.displayName ?? "Signed in"}</span>
                <span className="truncate text-xs text-muted-foreground">{user?.email}</span>
              </span>
              <ChevronsUpDown className="ml-auto size-4" aria-hidden />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={8}
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56"
          >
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
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

export function AppSidebar() {
  const { pathname } = useLocation();
  const { isMobile, setOpenMobile } = useSidebar();
  const { dueBills, overdueDebts } = useAttention();
  const financeBadge = dueBills + overdueDebts;
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Brand />
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Main" className="flex flex-col">
          {NAV_GROUPS.map((g) => {
            const titleId = `nav-group-${g.label.toLowerCase()}`;
            return (
              <SidebarGroup
                key={g.label}
                role="group"
                aria-labelledby={titleId}
                // Collapsed to icons the group titles vanish, so a hairline keeps the groups visibly apart.
                className="px-2 py-2 group-data-[collapsible=icon]:mx-2 group-data-[collapsible=icon]:border-t group-data-[collapsible=icon]:border-sidebar-border group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:first:border-t-0"
              >
                <SidebarGroupLabel
                  id={titleId}
                  className="h-7 px-2 text-[11px] font-semibold tracking-wider uppercase text-sidebar-foreground/60"
                >
                  {g.label}
                </SidebarGroupLabel>
                {/* Routes sit indented under their title, joined by a thin guide line. The line goes away when collapsed to icons. */}
                <SidebarGroupContent className="mt-0.5 ml-3.5 w-auto min-w-0 border-l border-sidebar-border pl-2 group-data-[collapsible=icon]:ml-0 group-data-[collapsible=icon]:border-l-0 group-data-[collapsible=icon]:pl-0">
                  <SidebarMenu className="gap-0.5">
                    {g.items.map((item) => {
                      const { to, label, icon: Icon, soon } = item;
                      const active = isItemActive(item, pathname);
                      return (
                        <SidebarMenuItem
                          key={to}
                          className={cn(
                            // An accent notch on the guide line marks the current page.
                            active &&
                              "before:absolute before:top-1.5 before:bottom-1.5 before:-left-[calc(0.5rem+1px)] before:w-0.5 before:rounded-full before:bg-sidebar-primary before:content-[''] group-data-[collapsible=icon]:before:hidden",
                          )}
                        >
                          <SidebarMenuButton asChild tooltip={label} isActive={active}>
                            <NavLink to={to} onClick={() => isMobile && setOpenMobile(false)}>
                              <Icon aria-hidden className={cn(active && "text-sidebar-primary")} />
                              <span>{label}</span>
                            </NavLink>
                          </SidebarMenuButton>
                          {to === "/finance" && financeBadge > 0 && (
                            <SidebarMenuBadge>
                              {financeBadge}
                              <span className="sr-only"> need attention</span>
                            </SidebarMenuBadge>
                          )}
                          {soon && (
                            <SidebarMenuBadge className="text-[10px] uppercase">Soon</SidebarMenuBadge>
                          )}
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            );
          })}
        </nav>
      </SidebarContent>
      <SidebarFooter className="pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <UserCard />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
