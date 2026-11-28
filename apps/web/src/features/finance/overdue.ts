import type { DebtDto } from "@lifeos/shared";

/** An open debt whose due date (a plain YYYY-MM-DD) has passed. `today` is the user's local date. */
export const isDebtOverdue = (d: Pick<DebtDto, "status" | "dueDate">, today: string) =>
  d.status === "open" && !!d.dueDate && d.dueDate < today;

/** "2026-11-16" as "16 Nov 2026" (a plain calendar date, so no time zone shifting). */
export const prettyDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
};
