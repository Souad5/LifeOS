import { useCallback, useState, type ComponentProps } from "react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  ComboboxValue,
} from "@/components/ui/combobox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/cn";

export interface SelectOption {
  value: string;
  label: string;
}

/** Lists longer than this become a searchable combobox popup instead of a plain dropdown. */
export const COMBOBOX_FROM = 7;

type TriggerProps = Omit<ComponentProps<typeof SelectTrigger>, "children" | "onChange" | "value">;

const TRIGGER_CLASS =
  "flex h-11 w-full items-center justify-between md:h-9 gap-2 rounded-md border border-input bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive data-[placeholder]:text-muted-foreground dark:bg-input/30";

/**
 * shadcn Select with a simple options API; lists longer than COMBOBOX_FROM open as a searchable combobox
 * popup instead. Spread the props from `Field` (id, aria-*) onto it so the label and error wiring reach
 * the trigger button.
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
  // A Radix dialog blocks pointer events and traps focus outside itself, so inside one the popup is
  // mounted in the dialog rather than on the page body.
  const [host, setHost] = useState<HTMLElement | null>(null);
  const findHost = useCallback((el: HTMLElement | null) => {
    // Only ever set a found dialog; a null (unmount) must not reset it and re-render.
    const found = el?.closest<HTMLElement>('[data-slot="dialog-content"], [data-slot="sheet-content"]');
    if (found) setHost(found);
  }, []);
  if (options.length > COMBOBOX_FROM) {
    const selected = options.find((o) => o.value === value) ?? null;
    return (
      <Combobox
        items={options}
        autoHighlight
        value={selected}
        onValueChange={(item: SelectOption | null) => item && onValueChange(item.value)}
        isItemEqualToValue={(a: SelectOption, b: SelectOption) => a.value === b.value}
      >
        <ComboboxTrigger
          {...(trigger as object)}
          ref={findHost}
          data-placeholder={selected ? undefined : ""}
          className={cn(TRIGGER_CLASS, className)}
        >
          <span className="line-clamp-1 text-left">
            <ComboboxValue>{() => selected?.label ?? placeholder ?? "Select…"}</ComboboxValue>
          </span>
        </ComboboxTrigger>
        <ComboboxContent container={host}>
          <ComboboxInput placeholder="Search…" />
          <ComboboxEmpty>Nothing matches.</ComboboxEmpty>
          <ComboboxList>
            {(item: SelectOption) => (
              <ComboboxItem key={item.value} value={item}>
                {item.label}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    );
  }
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
