import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const tones = {
  error: { cls: "bg-danger-soft text-danger border-danger/30", Icon: AlertTriangle, role: "alert" as const },
  success: {
    cls: "bg-success-soft text-success border-success/30",
    Icon: CheckCircle2,
    role: "status" as const,
  },
  info: { cls: "bg-accent-soft text-text border-accent/30", Icon: Info, role: "status" as const },
};

/** Inline alert. Status is conveyed by icon + text, never colour alone. */
export function Alert({
  tone = "info",
  children,
  className,
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
  className?: string;
}) {
  const { cls, Icon, role } = tones[tone];
  return (
    <div
      role={role}
      className={cn(
        "flex items-start gap-2 rounded-(--radius-control) border px-3 py-2 text-sm",
        cls,
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export const Skeleton = ({ className }: { className?: string }) => (
  <div aria-hidden className={cn("skeleton h-4", className)} />
);

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section className={cn("rounded-(--radius-panel) border border-border bg-surface p-5 md:p-6", className)}>
      {children}
    </section>
  );
}
