/*
 * The framed sign-in form look is adapted from Uiverse.io (form).
 * From Uiverse.io by micaelgomestavares - https://uiverse.io/micaelgomestavares/dull-walrus-66
 * MIT License, Copyright (c) JohnnyCSilva, JohnnyCSilva (João Silva), micaelgomestavares (Micael G. Tavares)
 */
import { EyeOff, Loader2 } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/** The white card the form sits on. */
export function FormCard({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "w-full max-w-[450px] rounded-[20px] border bg-card p-5 shadow-sm sm:p-[30px]",
        className,
      )}
      {...props}
    />
  );
}

export const MailIcon = () => (
  <svg height="20" viewBox="0 0 32 32" width="20" fill="currentColor" aria-hidden>
    <path d="m30.853 13.87a15 15 0 0 0 -29.729 4.082 15.1 15.1 0 0 0 12.876 12.918 15.6 15.6 0 0 0 2.016.13 14.85 14.85 0 0 0 7.715-2.145 1 1 0 1 0 -1.031-1.711 13.007 13.007 0 1 1 5.458-6.529 2.149 2.149 0 0 1 -4.158-.759v-10.856a1 1 0 0 0 -2 0v1.726a8 8 0 1 0 .2 10.325 4.135 4.135 0 0 0 7.83.274 15.2 15.2 0 0 0 .823-7.455zm-14.853 8.13a6 6 0 1 1 6-6 6.006 6.006 0 0 1 -6 6z" />
  </svg>
);

export const LockIcon = () => (
  <svg height="20" viewBox="-64 0 512 512" width="20" fill="currentColor" aria-hidden>
    <path d="m336 512h-288c-26.453125 0-48-21.523438-48-48v-224c0-26.476562 21.546875-48 48-48h288c26.453125 0 48 21.523438 48 48v224c0 26.476562-21.546875 48-48 48zm-288-288c-8.8125 0-16 7.167969-16 16v224c0 8.832031 7.1875 16 16 16h288c8.8125 0 16-7.167969 16-16v-224c0-8.832031-7.1875-16-16-16zm0 0" />
    <path d="m304 224c-8.832031 0-16-7.167969-16-16v-80c0-52.929688-43.070312-96-96-96s-96 43.070312-96 96v80c0 8.832031-7.167969 16-16 16s-16-7.167969-16-16v-80c0-70.59375 57.40625-128 128-128s128 57.40625 128 128v80c0 8.832031-7.167969 16-16 16zm0 0" />
  </svg>
);

const EyeIcon = () => (
  <svg viewBox="0 0 576 512" height="1em" fill="currentColor" aria-hidden>
    <path d="M288 32c-80.8 0-145.5 36.8-192.6 80.6C48.6 156 17.3 208 2.5 243.7c-3.3 7.9-3.3 16.7 0 24.6C17.3 304 48.6 356 95.4 399.4C142.5 443.2 207.2 480 288 480s145.5-36.8 192.6-80.6c46.8-43.5 78.1-95.4 93-131.1c3.3-7.9 3.3-16.7 0-24.6c-14.9-35.7-46.2-87.7-93-131.1C433.5 68.8 368.8 32 288 32zM144 256a144 144 0 1 1 288 0 144 144 0 1 1 -288 0zm144-64c0 35.3-28.7 64-64 64c-7.1 0-13.9-1.2-20.3-3.3c-5.5-1.8-11.9 1.6-11.7 7.4c.3 6.9 1.3 13.8 3.2 20.7c13.7 51.2 66.4 81.6 117.6 67.9s81.6-66.4 67.9-117.6c-11.1-41.5-47.8-69.4-88.6-71.1c-5.8-.2-9.2 6.1-7.4 11.7c2.1 6.4 3.3 13.2 3.3 20.3z" />
  </svg>
);

/** A 50px rounded frame with a leading icon; the frame (not the bare input) shows focus and errors. */
export function FramedInput({
  icon,
  trailing,
  className,
  ...props
}: Omit<ComponentProps<"input">, "className"> & {
  icon: ReactNode;
  trailing?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex h-[50px] items-center rounded-[10px] border-[1.5px] border-border pl-2.5 text-muted-foreground transition-colors duration-200 ease-in-out focus-within:border-primary has-[[aria-invalid=true]]:border-destructive",
        className,
      )}
    >
      {icon}
      <input
        data-slot="framed-input"
        className="h-full min-w-0 flex-1 rounded-[10px] bg-transparent px-2.5 text-base text-foreground outline-none placeholder:text-muted-foreground"
        {...props}
      />
      {trailing}
    </div>
  );
}

/** Password version: lock icon plus a labelled show/hide toggle. */
export function FramedPasswordInput(
  props: Omit<ComponentProps<typeof FramedInput>, "icon" | "trailing" | "type">,
) {
  const [visible, setVisible] = useState(false);
  return (
    <FramedInput
      {...props}
      type={visible ? "text" : "password"}
      icon={<LockIcon />}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="flex h-full w-11 shrink-0 items-center justify-center rounded-r-[10px] text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {visible ? <EyeOff className="size-4" aria-hidden /> : <EyeIcon />}
        </button>
      }
    />
  );
}

/** The dark full-width submit button, with a spinner while the request is in flight. */
export function FormSubmit({
  loading,
  children,
  ...props
}: Omit<ComponentProps<"button">, "type" | "className"> & { loading?: boolean }) {
  return (
    <button
      type="submit"
      disabled={loading || props.disabled}
      aria-busy={loading || undefined}
      className="mt-5 mb-2.5 flex h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-foreground text-[15px] font-medium text-background transition-colors hover:bg-foreground/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
      {...props}
    >
      {loading && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
      {children}
    </button>
  );
}
