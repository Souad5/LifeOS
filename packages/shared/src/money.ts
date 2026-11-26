/**
 * Money is always an integer number of paisa (1 ৳ = 100 paisa); never a float.
 * These helpers are the only place text <-> paisa conversion happens.
 */

/** Parse text like "1,250.5", "৳ 99" or "BDT 12.34" into paisa. Rounds half-up at 2 decimals. */
export function parseMoneyInput(text: string): number | null {
  const cleaned = text.replace(/৳|BDT|\s/gi, "").replace(/,/g, "");
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(cleaned);
  if (!m) return null;
  const [, sign, whole, fraction = ""] = m;
  const padded = fraction.padEnd(3, "0");
  let paisa = BigInt(whole! + padded.slice(0, 2));
  if (padded.charCodeAt(2) >= 53) paisa += 1n; // third decimal digit >= 5 rounds up
  const signed = sign ? -paisa : paisa;
  const n = Number(signed);
  return Number.isSafeInteger(n) ? n : null;
}

/** Format paisa as taka with 2 decimals and lakh/crore grouping, e.g. ৳12,34,567.00. */
export function formatMoney(minor: number, opts: { symbol?: boolean } = {}): string {
  const negative = minor < 0;
  const abs = BigInt(Math.abs(minor));
  const whole = (abs / 100n).toLocaleString("en-IN");
  const frac = String(abs % 100n).padStart(2, "0");
  return `${negative ? "-" : ""}${opts.symbol === false ? "" : "৳"}${whole}.${frac}`;
}
