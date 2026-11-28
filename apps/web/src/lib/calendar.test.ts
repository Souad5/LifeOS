import type { CalendarDto, CalendarTaskDto, EventDto } from "@lifeos/shared";
import { describe, expect, it } from "vitest";
import {
  addDays,
  eventDates,
  groupByDate,
  monthGrid,
  toWallTime,
  weekDates,
  zonedToInstant,
} from "./calendar";

const DHAKA = "Asia/Dhaka";

describe("date arithmetic", () => {
  it("adds days across month and year ends", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("weekDates (week start follows the preference)", () => {
  it("Saturday start (Bangladesh default): Fri 27 Nov falls in 21–27 Nov", () => {
    const w = weekDates("2026-11-27", 6);
    expect(w).toHaveLength(7);
    expect(w[0]).toBe("2026-11-21");
    expect(w[6]).toBe("2026-11-27");
  });
  it("Sunday and Monday starts", () => {
    expect(weekDates("2026-11-27", 0)[0]).toBe("2026-11-22");
    expect(weekDates("2026-11-27", 1)[0]).toBe("2026-11-23");
    expect(weekDates("2026-11-22", 0)[0]).toBe("2026-11-22"); // a Sunday starts its own week
  });
});

describe("monthGrid", () => {
  it("covers whole weeks and flags days outside the month (1 Nov 2026 is a Sunday)", () => {
    const g = monthGrid("2026-11", 6);
    expect(g.every((w) => w.length === 7)).toBe(true);
    expect(g[0]![0]).toEqual({ date: "2026-10-31", inMonth: false });
    expect(g[0]![1]).toEqual({ date: "2026-11-01", inMonth: true });
    const flat = g.flat();
    expect(flat.filter((d) => d.inMonth)).toHaveLength(30);
    expect(flat.at(-1)!.date >= "2026-11-30").toBe(true);
    expect(g).toHaveLength(5);
  });
  it("Sunday start needs no leading days for November 2026, and February 2026 fits four weeks", () => {
    expect(monthGrid("2026-11", 0)[0]![0]).toEqual({ date: "2026-11-01", inMonth: true });
    expect(monthGrid("2026-02", 0)).toHaveLength(4); // 1 Feb 2026 is a Sunday, 28 days
  });
  it("can need six weeks", () => {
    expect(monthGrid("2026-08", 0)).toHaveLength(6); // 1 Aug 2026 is a Saturday
  });
});

describe("zonedToInstant and toWallTime", () => {
  it("converts wall time in the user's zone to a UTC instant", () => {
    expect(zonedToInstant("2026-11-27T09:00", DHAKA)).toBe("2026-11-27T03:00:00.000Z");
    expect(zonedToInstant("2026-11-27T00:00", DHAKA)).toBe("2026-11-26T18:00:00.000Z");
  });
  it("respects daylight saving", () => {
    expect(zonedToInstant("2026-12-01T09:00", "Europe/London")).toBe("2026-12-01T09:00:00.000Z");
    expect(zonedToInstant("2026-07-01T09:00", "Europe/London")).toBe("2026-07-01T08:00:00.000Z");
  });
  it("round-trips", () => {
    for (const tz of [DHAKA, "Europe/London", "America/New_York"]) {
      expect(toWallTime(zonedToInstant("2026-11-27T21:45", tz), tz)).toBe("2026-11-27T21:45");
    }
  });
});

const ev = (over: Partial<EventDto>): EventDto => ({
  id: "e",
  title: "E",
  description: null,
  location: null,
  allDay: false,
  startsAt: null,
  endsAt: null,
  startDate: null,
  endDate: null,
  timezone: DHAKA,
  ...over,
});

describe("eventDates: which local days an event appears on", () => {
  it("a timed event on one day", () => {
    expect(
      eventDates(ev({ startsAt: "2026-11-27T04:00:00.000Z", endsAt: "2026-11-27T05:00:00.000Z" }), DHAKA),
    ).toEqual(["2026-11-27"]);
  });
  it("uses the user's zone: 20:00Z on the 26th is already the 27th in Dhaka", () => {
    expect(
      eventDates(ev({ startsAt: "2026-11-26T20:00:00.000Z", endsAt: "2026-11-26T21:00:00.000Z" }), DHAKA),
    ).toEqual(["2026-11-27"]);
  });
  it("an event crossing midnight appears on both days", () => {
    expect(
      eventDates(ev({ startsAt: "2026-11-27T15:00:00.000Z", endsAt: "2026-11-27T19:00:00.000Z" }), DHAKA),
    ).toEqual(["2026-11-27", "2026-11-28"]); // 21:00 -> 01:00
  });
  it("one that ends exactly at midnight does not spill into the next day", () => {
    expect(
      eventDates(ev({ startsAt: "2026-11-27T12:00:00.000Z", endsAt: "2026-11-27T18:00:00.000Z" }), DHAKA),
    ).toEqual(["2026-11-27"]); // ends 00:00 on the 28th
  });
  it("all-day events cover every date, inclusive, regardless of time zone", () => {
    expect(
      eventDates(ev({ allDay: true, startDate: "2026-12-01", endDate: "2026-12-03" }), "Pacific/Honolulu"),
    ).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
  });
});

describe("groupByDate", () => {
  const task = (over: Partial<CalendarTaskDto>): CalendarTaskDto => ({
    id: "t",
    title: "T",
    status: "todo",
    priority: "medium",
    dueAt: null,
    scheduledStartAt: null,
    scheduledEndAt: null,
    overdue: false,
    ...over,
  });
  const cal = (events: EventDto[], tasks: CalendarTaskDto[], from: string, to: string): CalendarDto => ({
    range: { from, to, timezone: DHAKA, startInstant: "", endInstant: "" },
    holidays: [],
    events,
    tasks,
  });

  it("places events and tasks on their days, sorted by time with all-day first", () => {
    const g = groupByDate(
      cal(
        [
          ev({
            id: "b",
            title: "Late",
            startsAt: "2026-11-27T10:00:00.000Z",
            endsAt: "2026-11-27T11:00:00.000Z",
          }),
          ev({
            id: "a",
            title: "Early",
            startsAt: "2026-11-27T03:00:00.000Z",
            endsAt: "2026-11-27T04:00:00.000Z",
          }),
          ev({ id: "c", title: "Holiday", allDay: true, startDate: "2026-11-27", endDate: "2026-11-27" }),
        ],
        [],
        "2026-11-27",
        "2026-11-27",
      ),
      DHAKA,
    );
    expect(g.get("2026-11-27")!.events.map((e) => e.title)).toEqual(["Holiday", "Early", "Late"]);
  });

  it("a task with a different due day and scheduled day shows on both, labelled", () => {
    const g = groupByDate(
      cal(
        [],
        [
          task({
            scheduledStartAt: "2026-11-27T04:00:00.000Z",
            scheduledEndAt: "2026-11-27T05:00:00.000Z",
            dueAt: "2026-11-29T05:00:00.000Z",
          }),
        ],
        "2026-11-27",
        "2026-11-29",
      ),
      DHAKA,
    );
    expect(g.get("2026-11-27")!.tasks.map((t) => t.at)).toEqual(["scheduled"]);
    expect(g.get("2026-11-29")!.tasks.map((t) => t.at)).toEqual(["due"]);
    expect(g.get("2026-11-28")!.tasks).toEqual([]);
  });

  it("every day in the range has an entry, even when empty", () => {
    const g = groupByDate(cal([], [], "2026-11-27", "2026-11-29"), DHAKA);
    expect([...g.keys()]).toEqual(["2026-11-27", "2026-11-28", "2026-11-29"]);
  });
});
