import { useQueryClient } from "@tanstack/react-query";
import { Suspense, useEffect } from "react";
import { Outlet } from "react-router-dom";
import { Skeleton } from "@/components/ui/skeleton";
import { SidebarInset, SidebarProvider, useSidebar } from "@/components/ui/sidebar";
import { AppSidebar } from "./app-sidebar";
import { warmUpData, whenIdle } from "@/lib/warm-up";
import { BottomTabBar } from "./bottom-tab-bar";
import { Navbar } from "./navbar";

const WIDE = "(min-width: 1024px)";

/**
 * On tablets (768 to 1023px) the full sidebar would take a third of the screen, so it starts as the narrow icon
 * rail and the page gets the room. It opens as the full sidebar again from 1024px, and the toggle still works.
 */
function FitSidebarToScreen() {
  const { setOpen } = useSidebar();
  useEffect(() => {
    const mql = window.matchMedia?.(WIDE);
    if (!mql) return;
    const onChange = () => setOpen(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [setOpen]);
  return null;
}

/** Signed-in layout: collapsible sidebar + top navbar + page content. */
export function AppShell() {
  const qc = useQueryClient();
  useEffect(() => whenIdle(() => warmUpData(qc)), [qc]);
  return (
    <SidebarProvider defaultOpen={window.matchMedia?.(WIDE).matches ?? true}>
      <FitSidebarToScreen />
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <Navbar />
        <div
          id="main"
          className="min-w-0 flex-1 px-4 pt-6 pb-[calc(5rem+env(safe-area-inset-bottom))] md:px-8 md:py-8"
        >
          <div className="mx-auto max-w-5xl">
            <Suspense
              fallback={
                <div className="space-y-3" role="status" aria-label="Loading page">
                  <Skeleton className="h-7 w-40" />
                  <Skeleton className="h-24" />
                  <Skeleton className="h-24" />
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </div>
        </div>
      </SidebarInset>
      <BottomTabBar />
    </SidebarProvider>
  );
}
