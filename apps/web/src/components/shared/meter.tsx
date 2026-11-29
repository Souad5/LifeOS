import { cn } from "@/lib/cn";

const TONE = {
  accent: "bg-primary",
  warning: "bg-warning",
  danger: "bg-danger",
  muted: "bg-muted-foreground/50",
} as const;

/**
 * A thin horizontal progress bar. `value` is a fraction (0 to 1; above 1 is clamped for the fill only).
 * Meaning is always carried by text next to it, never by colour alone.
 */
export function Meter({
  value,
  tone = "accent",
  label,
  className,
  marker,
}: {
  value: number;
  tone?: keyof typeof TONE;
  label: string;
  className?: string;
  /** Optional tick (0 to 1), e.g. how far through the month we are: where an even pace would be. */
  marker?: number;
}) {
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0)) * 100;
  const tick = marker === undefined ? undefined : Math.max(0, Math.min(1, marker)) * 100;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className={cn("relative h-1.5 w-full rounded-full bg-muted", className)}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-500 ease-out", TONE[tone])}
        style={{ width: `${pct}%` }}
      />
      {tick !== undefined && (
        <span
          aria-hidden
          data-testid="pace-marker"
          className="absolute top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/60"
          style={{ left: `${tick}%` }}
        />
      )}
    </div>
  );
}

const RING_TONE = {
  accent: "stroke-primary",
  warning: "stroke-warning",
  danger: "stroke-danger",
  muted: "stroke-muted-foreground/50",
} as const;

/** A donut showing a fraction (0 to 1; the fill is clamped). Put the figure it stands for in `children`. */
export function Ring({
  value,
  tone = "accent",
  size = 112,
  label,
  children,
}: {
  value: number;
  tone?: keyof typeof TONE;
  size?: number;
  label: string;
  children?: React.ReactNode;
}) {
  const f = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(f * 100)}
      className="relative shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-muted" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - f)}
          className={cn("transition-[stroke-dashoffset] duration-500 ease-out", RING_TONE[tone])}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}
