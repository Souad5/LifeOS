import { Outlet } from "react-router-dom";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "./app-sidebar";
import { BottomTabBar } from "./bottom-tab-bar";
import { Navbar } from "./navbar";

/** Signed-in layout: collapsible sidebar + top navbar + page content. */
export function AppShell() {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <Navbar />
        <div
          id="main"
          className="min-w-0 flex-1 px-4 pt-6 pb-[calc(5rem+env(safe-area-inset-bottom))] md:px-8 md:py-8"
        >
          <div className="mx-auto max-w-5xl">
            <Outlet />
          </div>
        </div>
      </SidebarInset>
      <BottomTabBar />
    </SidebarProvider>
  );
}
