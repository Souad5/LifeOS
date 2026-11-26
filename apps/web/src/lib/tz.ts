/** Today's calendar date (YYYY-MM-DD) in an IANA time zone. */
export const todayIn = (tz: string, now = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);

function offsetMs(ts: number, tz: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(ts))
      .map((x) => [x.type, x.value]),
  );
  const wall = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!);
  return wall - Math.floor(ts / 1000) * 1000;
}

/** The UTC instant at which `date` (YYYY-MM-DD) begins in `tz`. */
export function startOfDay(date: string, tz: string): Date {
  const guess = Date.parse(`${date}T00:00:00Z`);
  const first = guess - offsetMs(guess, tz);
  return new Date(guess - offsetMs(first, tz));
}

/** [start, end) ISO instants of today in `tz`. */
export function todayRange(tz: string, now = new Date()): { from: string; to: string } {
  const d = todayIn(tz, now);
  const next = new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return {
    from: startOfDay(d, tz).toISOString(),
    to: new Date(startOfDay(next, tz).getTime() - 1).toISOString(),
  };
}

/** The UTC instant at which a wall-clock time ("YYYY-MM-DDTHH:mm") occurs in `tz`. */
export function zonedToInstant(wall: string, tz: string): string {
  const guess = Date.parse(`${wall}:00Z`);
  const first = guess - offsetMs(guess, tz);
  return new Date(guess - offsetMs(first, tz)).toISOString();
}

/** The wall-clock time ("YYYY-MM-DDTHH:mm") an instant shows in `tz`. */
export function toWallTime(iso: string, tz: string): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
