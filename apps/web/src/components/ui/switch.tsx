import { Check } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/cn";
import { Switch as SwitchPrimitive } from "radix-ui";

/**
 * An on/off toggle for a setting that takes effect immediately. Pair it with a visible label.
 * The thumb springs across with a little overshoot, stretches while pressed, and shows a tick when on;
 * the track fades between colours. Reduced-motion users get the change without the movement.
 */
function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "group peer inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-transparent shadow-inner transition-colors duration-300 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input motion-reduce:transition-none",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none flex size-5 items-center justify-center rounded-full bg-background text-primary shadow-md ring-0 transition-[transform,width] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-active:w-6 data-[state=checked]:translate-x-[1.375rem] data-[state=checked]:group-active:translate-x-[1.125rem] data-[state=unchecked]:translate-x-px motion-reduce:transition-none"
      >
        <Check
          aria-hidden
          strokeWidth={3}
          className="size-3 scale-50 opacity-0 transition-[opacity,transform] duration-300 group-data-[state=checked]:scale-100 group-data-[state=checked]:opacity-100 motion-reduce:transition-none"
        />
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  );
}

export { Switch };
