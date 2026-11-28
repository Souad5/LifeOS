import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { ReactNode } from "react";
import { Alert as ShadAlert, AlertDescription } from "@/components/ui/alert";
import { cn } from "@/lib/cn";

const tones = {
  error: { cls: "border-danger/30 bg-danger-soft text-danger", Icon: AlertTriangle, role: "alert" as const },
  success: {
    cls: "border-success/30 bg-success-soft text-success",
    Icon: CheckCircle2,
    role: "status" as const,
  },
  info: { cls: "border-primary/30 bg-brand-soft text-foreground", Icon: Info, role: "status" as const },
};

/** Inline alert built on shadcn Alert. Status is conveyed by icon + text, never colour alone. */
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
    <ShadAlert role={role} className={cn(cls, className)}>
      <Icon aria-hidden />
      <AlertDescription className="text-current">{children}</AlertDescription>
    </ShadAlert>
  );
}
