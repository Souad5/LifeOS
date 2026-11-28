import { parseMoneyInput } from "@lifeos/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Field, Input } from "@/components/ui/field";
import { listAccounts, listCategories } from "./finance-api";

export const AMOUNT_ERROR = "Enter a valid amount, like 250 or 1,250.50";

export const useAccounts = (includeArchived = false) =>
  useQuery({
    queryKey: ["finance", "accounts", { includeArchived }],
    queryFn: () => listAccounts(includeArchived),
  });
export const useCategories = () =>
  useQuery({ queryKey: ["finance", "categories"], queryFn: () => listCategories() });

/** A text amount in taka that converts to integer paisa only at the moment of saving. */
export function useMoneyField(
  opts: {
    label?: string;
    allowNegative?: boolean;
    optional?: boolean;
    initial?: string;
    autoFocus?: boolean;
  } = {},
) {
  const [text, setText] = useState(opts.initial ?? "");
  const [error, setError] = useState<string | undefined>();
  const parse = (): number | null | undefined => {
    if (opts.optional && text.trim() === "") return undefined;
    const minor = parseMoneyInput(text);
    if (minor === null || (!opts.allowNegative && minor <= 0)) {
      setError(AMOUNT_ERROR);
      return null;
    }
    setError(undefined);
    return minor;
  };
  const field = (
    <Field label={opts.label ?? "Amount (৳)"} error={error}>
      {(p) => (
        <Input
          {...p}
          inputMode="decimal"
          autoFocus={opts.autoFocus}
          placeholder="e.g. 1,250.50"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(undefined);
          }}
        />
      )}
    </Field>
  );
  return { field, parse, text, setText, setError };
}

export const toIsoLocal = (local: string) => new Date(local).toISOString();
export const nowLocal = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
