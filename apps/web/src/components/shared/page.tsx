import type { LucideIcon } from "lucide-react";
import { useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { ApiError } from "@/lib/api";

/** The id of the header's actions area, so tab pages inside a shared header can put their buttons there. */
const ACTIONS_SLOT = "page-actions";

/**
 * The top of a page: title on the left, action buttons on the right, description underneath. On a narrow screen the
 * buttons drop to their own line if they don't fit, still on the right.
 */
export function PageHeader({
  title,
  description,
  actions,
  srOnlyTitle,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  /** The page already shows its name elsewhere (e.g. as a tab): keep the heading for screen readers only. */
  srOnlyTitle?: boolean;
}) {
  return (
    <header className="mb-5 flex md:mb-6 flex-wrap items-center gap-x-3 gap-y-2">
      <h1
        className={
          srOnlyTitle ? "sr-only" : "min-w-0 flex-1 basis-24 text-xl font-semibold tracking-tight md:text-2xl"
        }
      >
        {title}
      </h1>
      <div id={ACTIONS_SLOT} className="ml-auto flex shrink-0 flex-wrap justify-end gap-2 empty:hidden">
        {actions}
      </div>
      {description && (
        <div className="basis-full">
          <p className="max-w-prose text-sm text-muted-foreground">{description}</p>
        </div>
      )}
    </header>
  );
}

/**
 * Puts a page's action buttons in the header's top-right area. Use it on pages that sit under a header they don't
 * own (the Finance tabs). If there is no header (a page rendered on its own), the buttons simply render in place.
 */
export function PageActions({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(() => document.getElementById(ACTIONS_SLOT));
  useLayoutEffect(() => {
    setSlot(document.getElementById(ACTIONS_SLOT));
  }, []);
  return slot ? (
    createPortal(children, slot)
  ) : (
    <div className="flex flex-wrap justify-end gap-2">{children}</div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon: Icon,
}: {
  /** An optional lucide icon that illustrates what would live here. */
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="panel px-6 py-12 text-center">
      {Icon && (
        <span className="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Icon className="size-5" aria-hidden />
        </span>
      )}
      <p className="font-medium">{title}</p>
      {description && <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof ApiError ? error.message : "Something went wrong.";
  return (
    <div className="space-y-3">
      <Alert tone="error">{message}</Alert>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
