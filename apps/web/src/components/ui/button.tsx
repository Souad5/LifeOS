/*
 * The "raised" variant is adapted from Uiverse.io (button).
 *
 * From Uiverse.io by Voxybuns - https://uiverse.io/Voxybuns/lucky-fireant-71
 * MIT License, Copyright (c) Voxybuns
 */
import { Loader2 } from "lucide-react";
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { Slot } from "radix-ui";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive:
          "bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40",
        outline:
          "border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50",
        link: "text-primary underline-offset-4 hover:underline",
        // A flat black base with a light top face that lifts on hover and presses down on click.
        // The face itself is drawn by the inner span (see RAISED_FACE below).
        raised:
          "group/raised cursor-pointer h-11 rounded-[0.75em] border-none bg-black text-[15px] font-bold md:h-9 md:text-sm [--button_color:#e8e8e8] [--button_outline_color:#000]",
      },
      size: {
        default: "h-11 px-4 py-2 has-[>svg]:px-3 md:h-9",
        xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-11 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5 md:h-8",
        lg: "h-11 rounded-md px-6 has-[>svg]:px-4 md:h-10",
        icon: "size-11 md:size-9",
        "icon-xs": "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
        /** No height or padding of its own: the raised variant sizes itself from its face. */
        bare: "",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

const RAISED_FACE =
  "box-border flex w-full items-center justify-center gap-2 rounded-[0.75em] border-2 h-full border-(--button_outline_color) bg-(--button_color) px-[1.25em] text-(--button_outline_color) -translate-y-[0.2em] transition-transform duration-100 ease-in group-hover/raised:-translate-y-[0.33em] group-active/raised:translate-y-0 motion-reduce:transition-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  loading = false,
  disabled,
  children,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** Shows a spinner and disables the button while an action is in flight. */
    loading?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";
  const raised = variant === "raised";
  const bare = raised;

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size: bare ? "bare" : size, className }))}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...(!asChild && { type: props.type ?? "button" })}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {raised ? (
            <span data-slot="button-face" className={RAISED_FACE}>
              {loading && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />}
              {children}
            </span>
          ) : (
            <>
              {loading && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />}
              {children}
            </>
          )}
        </>
      )}
    </Comp>
  );
}

export { Button, buttonVariants };
