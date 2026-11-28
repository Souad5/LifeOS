import { formatMoney } from "@lifeos/shared";

/** An amount written the ways people type it: "৳3,300.00", "3300.00" and "3300". */
export const moneyWords = (minor: number) => {
  const abs = Math.abs(minor);
  return `${formatMoney(abs)} ${(abs / 100).toFixed(2)} ${Math.floor(abs / 100)}`;
};

/** A date written the ways people type it: "2026-11-27", "27 Nov", "Nov 27 2026". */
export const dateWords = (iso: string) => {
  const d = new Date(iso);
  const part = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-GB", o);
  return `${iso.slice(0, 10)} ${part({ day: "numeric", month: "short" })} ${part({ day: "numeric", month: "long", year: "numeric" })}`;
};
