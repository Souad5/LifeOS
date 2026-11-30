import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";

/**
 * A row of single-digit boxes for a one-time code. Typing moves to the next box, Backspace steps back,
 * and a pasted or auto-filled code spreads across the boxes.
 */
export function OtpInput({
  id,
  value,
  onChange,
  length = 6,
  invalid,
  autoFocus,
  describedBy,
  label = "Code",
}: {
  id?: string;
  value: string;
  onChange: (code: string) => void;
  length?: number;
  invalid?: boolean;
  autoFocus?: boolean;
  describedBy?: string;
  label?: string;
}) {
  const [digits, setDigits] = useState<string[]>(() =>
    Array.from({ length }, (_, i) => value[i] ?? ""),
  );
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  const commit = (next: string[]) => {
    setDigits(next);
    onChange(next.join(""));
  };
  const focus = (i: number) => refs.current[Math.max(0, Math.min(length - 1, i))]?.focus();

  /** Writes `text`'s digits into the boxes from `from` onwards. */
  const fill = (from: number, text: string) => {
    const clean = text.replace(/\D/g, "");
    if (!clean) return;
    const next = [...digits];
    let i = from;
    for (const ch of clean) {
      if (i >= length) break;
      next[i++] = ch;
    }
    commit(next);
    focus(i);
  };

  const onKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && digits[i] === "" && i > 0) {
      e.preventDefault();
      const next = [...digits];
      next[i - 1] = "";
      commit(next);
      focus(i - 1);
    } else if (e.key === "Backspace") {
      e.preventDefault();
      const next = [...digits];
      next[i] = "";
      commit(next);
    } else if (e.key === "ArrowLeft") {
      focus(i - 1);
    } else if (e.key === "ArrowRight") {
      focus(i + 1);
    }
  };

  const onPaste = (i: number, e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    fill(i, e.clipboardData.getData("text"));
  };

  return (
    <div role="group" aria-label={label} id={id} aria-describedby={describedBy} className="flex justify-between gap-2">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          aria-label={`Digit ${i + 1} of ${length}`}
          aria-invalid={invalid || undefined}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          autoFocus={autoFocus && i === 0}
          value={d}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const raw = e.target.value.replace(/\D/g, "");
            // More than one character means the browser filled the whole code (autofill).
            if (raw.length > 1) fill(i, raw);
            else {
              const next = [...digits];
              next[i] = raw;
              commit(next);
              if (raw) focus(i + 1);
            }
          }}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={(e) => onPaste(i, e)}
          className={cn(
            "h-12 w-10 rounded-[10px] border-[1.5px] bg-background text-center text-xl font-semibold tabular-nums outline-none transition-colors focus:border-primary sm:w-11",
            invalid ? "border-destructive" : "border-border",
          )}
        />
      ))}
    </div>
  );
}
