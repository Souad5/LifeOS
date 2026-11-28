import { addDays } from "@/lib/calendar";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ymd = (date: string) => date.split("-").map(Number) as [number, number, number];
const dow = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** "Friday, 27 November 2026" */
export const longDate = (date: string) => {
  const [y, m, d] = ymd(date);
  return `${WEEKDAYS[dow(date)]}, ${d} ${MONTHS[m - 1]} ${y}`;
};
/** "Sat 21 Nov" */
export const shortDate = (date: string) => {
  const [, m, d] = ymd(date);
  return `${WEEKDAYS[dow(date)]!.slice(0, 3)} ${d} ${MONTHS[m - 1]!.slice(0, 3)}`;
};
/** "27 November" */
export const dayMonth = (date: string) => {
  const [, m, d] = ymd(date);
  return `${d} ${MONTHS[m - 1]}`;
};
export const monthTitle = (month: string) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return `${MONTHS[m - 1]} ${y}`;
};
/** "21–27 November 2026" (or across months). */
export const weekTitle = (dates: string[]) => {
  const first = dates[0]!;
  const last = dates[dates.length - 1]!;
  const [y1, m1, d1] = ymd(first);
  const [y2, m2, d2] = ymd(last);
  if (m1 === m2) return `${d1}–${d2} ${MONTHS[m2 - 1]} ${y2}`;
  return `${d1} ${MONTHS[m1 - 1]!.slice(0, 3)}${y1 === y2 ? "" : ` ${y1}`} – ${d2} ${MONTHS[m2 - 1]!.slice(0, 3)} ${y2}`;
};

export const time = (iso: string, tz: string, h12: boolean) =>
  new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: h12, timeZone: tz }).format(
    new Date(iso),
  );

export { addDays };
