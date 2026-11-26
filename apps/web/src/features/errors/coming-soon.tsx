import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import type { NavItem } from "@/components/shared/nav";

/** Honest placeholder for a section that is planned but not built. It has no fake data or controls. */
export function ComingSoonPage({ item }: { item: NavItem }) {
  const Icon = item.icon;
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <span className="flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
        <Icon className="size-6" aria-hidden />
      </span>
      <h1 className="text-2xl font-semibold tracking-tight">{item.label}</h1>
      <p className="text-sm font-medium text-muted-foreground">Coming soon</p>
      {item.blurb && <p className="text-sm text-muted-foreground">{item.blurb}</p>}
      <p className="text-sm text-muted-foreground">
        This section isn't built yet, so there is nothing to use here.
      </p>
      <Button asChild variant="outline" className="mt-2">
        <Link to="/dashboard">Back to Dashboard</Link>
      </Button>
    </div>
  );
}
