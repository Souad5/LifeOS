import { NavLink } from "react-router-dom";
import { cn } from "@/lib/cn";

/** Switch between the Tasks and Projects pages (they share one sidebar item). */
export function PlanTabs() {
  return (
    <nav aria-label="Tasks and projects" className="mb-4 flex gap-1 border-b">
      {[
        { to: "/tasks", label: "Tasks" },
        { to: "/projects", label: "Projects" },
      ].map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          className={({ isActive }) =>
            cn(
              "-mb-px border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
              isActive
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )
          }
        >
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}
