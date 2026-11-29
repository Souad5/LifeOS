import * as React from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * A button that shows only an icon. The label is its accessible name and also appears as a tooltip on hover and
 * keyboard focus, so icon-only controls stay understandable.
 */
export const IconButton = React.forwardRef<
  HTMLButtonElement,
  Omit<React.ComponentProps<typeof Button>, "size" | "aria-label" | "children"> & {
    label: string;
    icon: React.ReactNode;
  }
>(({ label, icon, variant = "ghost", ...props }, ref) => (
  <TooltipProvider delayDuration={300}>
    <Tooltip>
      <TooltipTrigger asChild>
        <Button ref={ref} type="button" variant={variant} size="icon" aria-label={label} {...props}>
          {icon}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  </TooltipProvider>
));
IconButton.displayName = "IconButton";
