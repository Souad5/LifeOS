import type { ComponentProps } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/cn";

export interface SelectOption {
  value: string;
  label: string;
}

type TriggerProps = Omit<ComponentProps<typeof SelectTrigger>, "children" | "onChange" | "value">;

/**
 * shadcn Select with a simple options API. Spread the props from `Field` (id, aria-*) onto it so the
 * label and error wiring reach the trigger button.
 */
export function SelectField({
  options,
  value,
  onValueChange,
  placeholder,
  className,
  ...trigger
}: TriggerProps & {
  options: SelectOption[];
  value: string;
  onValueChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className={cn("w-full", className)} {...trigger}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
