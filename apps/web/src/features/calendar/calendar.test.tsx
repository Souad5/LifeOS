import type { CalendarDto, CalendarTaskDto, EventDto } from "@lifeos/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalendarPage } from "./calendar-page";

const warn = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: warn } }));

beforeEach(() => {
  // Fix "now" to Friday 27 Nov 2026, 10:00 in Dhaka. Only Date is faked so user events still work.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-27T04:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  warn.mockClear();
});

const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
const err = (message: string, status = 500) =>
  new Response(JSON.stringify({ error: { code: "INTERNAL_ERROR", message, requestId: "r" } }), { status });

const event = (over: Partial<EventDto> = {}): EventDto => ({
  id: "e1",
  title: "Dentist",
  description: "Cleaning",
  location: "Dhanmondi",
  allDay: false,
  startsAt: "2026-11-27T04:00:00.000Z", // 10:00 Dhaka
  endsAt: "2026-11-27T05:00:00.000Z",
  startDate: null,
  endDate: null,
  timezone: "Asia/Dhaka",
  ...over,
});
const task = (over: Partial<CalendarTaskDto> = {}): CalendarTaskDto => ({
  id: "t1",
  title: "Pay rent",
  status: "todo",
  priority: "medium",
  dueAt: "2026-11-27T05:00:00.000Z",
  scheduledStartAt: null,
  scheduledEndAt: null,
  overdue: false,
  ...over,
});
const dto = (
  from: string,
  to: string,
  events: EventDto[] = [],
  tasks: CalendarTaskDto[] = [],
): CalendarDto => ({
  range: { from, to, timezone: "Asia/Dhaka", startInstant: "", endInstant: "" },
  events,
  tasks,
  holidays: [],
});

type Handler = (url: URL, init?: RequestInit) => Response;
function api(handlers: { calendar?: Handler; overdue?: Handler; post?: Record<string, Handler> } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(String(input), "http://x");
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      const h = Object.entries(handlers.post ?? {}).find(([k]) => `${method} ${url.pathname}`.includes(k));
      return h ? h[1](url, init) : json({});
    }
    if (url.pathname.endsWith("/calendar"))
      return (
        handlers.calendar ?? ((u) => json(dto(u.searchParams.get("from")!, u.searchParams.get("to")!)))
      )(url);
    if (url.pathname.endsWith("/tasks"))
      return (handlers.overdue ?? (() => json({ items: [], nextCursor: null })))(url);
    return json({});
  });
}

const renderPage = (entry = "/calendar") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[entry]}>
        <CalendarPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const calendarCalls = (f: ReturnType<typeof api>) =>
  f.mock.calls.map(([u]) => new URL(String(u), "http://x")).filter((u) => u.pathname.endsWith("/calendar"));

describe("Today agenda (default view)", () => {
  it("shows today's events and tasks, clearly labelled as different things, with times in the user's zone", async () => {
    api({
      calendar: (u) =>
        json(
          dto(
            u.searchParams.get("from")!,
            u.searchParams.get("to")!,
            [
              event(),
              event({
                id: "e2",
                title: "Holiday",
                allDay: true,
                startsAt: null,
                endsAt: null,
                startDate: "2026-11-27",
                endDate: "2026-11-27",
                location: null,
              }),
            ],
            [
              task(),
              task({
                id: "t2",
                title: "Plan week",
                dueAt: null,
                scheduledStartAt: "2026-11-27T03:00:00.000Z",
                scheduledEndAt: "2026-11-27T04:00:00.000Z",
              }),
            ],
          ),
        ),
    });
    renderPage();
    expect(await screen.findByRole("heading", { name: /Friday, 27 November/ })).toBeInTheDocument();
    const dentist = (await screen.findByText("Dentist")).closest("li")!;
    expect(within(dentist).getByText("Event")).toBeInTheDocument();
    expect(within(dentist).getByText(/10:00/)).toBeInTheDocument();
    expect(within(dentist).getByText("Dhanmondi")).toBeInTheDocument();
    const rent = screen.getByText("Pay rent").closest("li")!;
    expect(within(rent).getByText("Task")).toBeInTheDocument();
    expect(within(rent).getByText(/Due/)).toBeInTheDocument();
    expect(screen.getByText("Holiday").closest("li")).toHaveTextContent("All day");
    expect(screen.getByText("Plan week").closest("li")).toHaveTextContent(/Scheduled/);
  });

  it("says nothing is scheduled instead of showing a blank page", async () => {
    api();
    renderPage();
    expect(await screen.findByText("Nothing scheduled for this day")).toBeInTheDocument();
  });

  it("lists overdue tasks separately on today's agenda", async () => {
    api({
      overdue: () =>
        json({
          items: [
            {
              id: "o1",
              title: "Call bank",
              status: "todo",
              dueAt: "2026-11-20T05:00:00.000Z",
              overdue: true,
            },
          ],
          nextCursor: null,
        }),
    });
    renderPage();
    const region = await screen.findByRole("region", { name: "Overdue" });
    expect(await within(region).findByText("Call bank")).toBeInTheDocument();
  });

  it("shows an error state with retry", async () => {
    let calls = 0;
    api({
      calendar: (u) =>
        ++calls === 1 ? err("Boom") : json(dto(u.searchParams.get("from")!, u.searchParams.get("to")!)),
    });
    renderPage();
    expect(await screen.findByText("Boom")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Nothing scheduled for this day")).toBeInTheDocument();
  });
});

describe("navigation and views", () => {
  it("moves by day with Previous/Next and returns with Today, fetching the right range each time", async () => {
    const f = api();
    renderPage();
    await screen.findByRole("heading", { name: /Friday, 27 November/ });
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("heading", { name: /Saturday, 28 November/ })).toBeInTheDocument();
    await waitFor(() =>
      expect(
        calendarCalls(f).some(
          (u) => u.searchParams.get("from") === "2026-11-28" && u.searchParams.get("to") === "2026-11-28",
        ),
      ).toBe(true),
    );
    await userEvent.click(screen.getByRole("button", { name: "Previous" }));
    await userEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByRole("heading", { name: /Thursday, 26 November/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(await screen.findByRole("heading", { name: /Friday, 27 November/ })).toBeInTheDocument();
  });

  it("week view fetches the week starting on the user's first day (Saturday) and lists seven days", async () => {
    const f = api();
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Week" }));
    await waitFor(() =>
      expect(
        calendarCalls(f).some(
          (u) => u.searchParams.get("from") === "2026-11-21" && u.searchParams.get("to") === "2026-11-27",
        ),
      ).toBe(true),
    );
    const days = await screen.findAllByRole("heading", { level: 3 });
    expect(days).toHaveLength(7);
    expect(days[0]).toHaveTextContent(/Sat.*21/);
  });

  it("month view fetches the whole grid, shows events as chips, and a day opens the day view", async () => {
    const f = api({
      calendar: (u) => json(dto(u.searchParams.get("from")!, u.searchParams.get("to")!, [event()], [task()])),
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Month" }));
    await waitFor(() =>
      expect(
        calendarCalls(f).some(
          (u) => u.searchParams.get("from") === "2026-10-31" && u.searchParams.get("to") === "2026-12-04",
        ),
      ).toBe(true),
    );
    expect(await screen.findByRole("heading", { name: "November 2026" })).toBeInTheDocument();
    const cell = screen.getByRole("button", { name: /27 November, weekend, 2 items/ });
    expect(within(cell).getByText("Dentist")).toBeInTheDocument();
    await userEvent.click(cell);
    expect(await screen.findByRole("heading", { name: /Friday, 27 November/ })).toBeInTheDocument();
  });

  it("opens a deep link straight to a view and date", async () => {
    const f = api();
    renderPage("/calendar?view=day&date=2026-12-25");
    expect(await screen.findByRole("heading", { name: /Friday, 25 December/ })).toBeInTheDocument();
    await waitFor(() =>
      expect(calendarCalls(f).some((u) => u.searchParams.get("from") === "2026-12-25")).toBe(true),
    );
  });
});

describe("creating events", () => {
  const open = async () => {
    await userEvent.click(await screen.findByRole("button", { name: "New event" }));
    return screen.findByRole("dialog", { name: "New event" });
  };

  it("rejects an end before the start and sends nothing", async () => {
    const f = api();
    renderPage();
    const dialog = await open();
    await userEvent.type(within(dialog).getByLabelText("Title"), "Lunch");
    const start = within(dialog).getByLabelText("Starts");
    const end = within(dialog).getByLabelText("Ends");
    await userEvent.clear(start);
    await userEvent.type(start, "2026-11-27T13:00");
    await userEvent.clear(end);
    await userEvent.type(end, "2026-11-27T12:00");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save event" }));
    expect(await within(dialog).findByText("End must be after the start")).toBeInTheDocument();
    expect(f.mock.calls.some(([, i]) => i?.method === "POST")).toBe(false);
  });

  it("converts the wall-clock time you typed in your time zone to a UTC instant", async () => {
    const f = api({ post: { "/calendar/events": () => json({ ...event(), overlaps: [] }, 201) } });
    renderPage();
    const dialog = await open();
    await userEvent.type(within(dialog).getByLabelText("Title"), "Lunch");
    const start = within(dialog).getByLabelText("Starts");
    const end = within(dialog).getByLabelText("Ends");
    await userEvent.clear(start);
    await userEvent.type(start, "2026-11-27T13:00");
    await userEvent.clear(end);
    await userEvent.type(end, "2026-11-27T14:00");
    await userEvent.type(within(dialog).getByLabelText("Location"), "Cafe");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save event" }));
    await waitFor(() => {
      const post = f.mock.calls.find(([, i]) => i?.method === "POST")!;
      expect(JSON.parse(String(post[1]!.body))).toMatchObject({
        title: "Lunch",
        location: "Cafe",
        startsAt: "2026-11-27T07:00:00.000Z",
        endsAt: "2026-11-27T08:00:00.000Z",
      }); // 13:00 Dhaka = 07:00Z
    });
  });

  it("an all-day event sends dates, not instants", async () => {
    const f = api({
      post: { "/calendar/events": () => json({ ...event({ allDay: true }), overlaps: [] }, 201) },
    });
    renderPage();
    const dialog = await open();
    await userEvent.type(within(dialog).getByLabelText("Title"), "Holiday");
    await userEvent.click(within(dialog).getByLabelText("All day"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save event" }));
    await waitFor(() => {
      const post = f.mock.calls.find(([, i]) => i?.method === "POST")!;
      const body = JSON.parse(String(post[1]!.body));
      expect(body).toMatchObject({
        title: "Holiday",
        allDay: true,
        startDate: "2026-11-27",
        endDate: "2026-11-27",
      });
      expect(body.startsAt).toBeUndefined();
    });
  });

  it("warns (but keeps the event) when the server reports an overlap", async () => {
    api({
      post: {
        "/calendar/events": () => json({ ...event(), overlaps: [{ id: "x", title: "Standup" }] }, 201),
      },
    });
    renderPage();
    const dialog = await open();
    await userEvent.type(within(dialog).getByLabelText("Title"), "Sync");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save event" }));
    await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining("Standup")));
  });

  it("keeps your input and shows the message when saving fails", async () => {
    api({ post: { "/calendar/events": () => err("Server down") } });
    renderPage();
    const dialog = await open();
    await userEvent.type(within(dialog).getByLabelText("Title"), "Keep me");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save event" }));
    expect(await within(dialog).findByText("Server down")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Title")).toHaveValue("Keep me");
  });
});

describe("managing items", () => {
  it("edits an event, showing times as wall-clock in the user's zone", async () => {
    const f = api({
      calendar: (u) => json(dto(u.searchParams.get("from")!, u.searchParams.get("to")!, [event()])),
      post: { "/calendar/events/e1": () => json({ ...event(), overlaps: [] }) },
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Edit Dentist" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit event" });
    expect(within(dialog).getByLabelText("Starts")).toHaveValue("2026-11-27T10:00");
    await userEvent.clear(within(dialog).getByLabelText("Title"));
    await userEvent.type(within(dialog).getByLabelText("Title"), "Dentist 2");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save event" }));
    await waitFor(() =>
      expect(
        f.mock.calls.some(([u, i]) => String(u).includes("/calendar/events/e1") && i?.method === "PATCH"),
      ).toBe(true),
    );
  });

  it("deletes an event only after confirmation", async () => {
    const f = api({
      calendar: (u) => json(dto(u.searchParams.get("from")!, u.searchParams.get("to")!, [event()])),
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Delete Dentist" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(f.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(false);
    await userEvent.click(within(confirm).getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(
        f.mock.calls.some(([u, i]) => String(u).includes("/calendar/events/e1") && i?.method === "DELETE"),
      ).toBe(true),
    );
  });

  it("reschedules a task by updating the same task (PATCH), with times converted from the user's zone", async () => {
    const f = api({
      calendar: (u) => json(dto(u.searchParams.get("from")!, u.searchParams.get("to")!, [], [task()])),
      post: { "/tasks/t1": () => json({}) },
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Reschedule Pay rent" }));
    const dialog = await screen.findByRole("dialog", { name: "Reschedule task" });
    const due = within(dialog).getByLabelText("Due");
    await userEvent.clear(due);
    await userEvent.type(due, "2026-11-30T09:00");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save schedule" }));
    await waitFor(() => {
      const patch = f.mock.calls.find(([u, i]) => String(u).includes("/tasks/t1") && i?.method === "PATCH")!;
      expect(JSON.parse(String(patch[1]!.body))).toMatchObject({ dueAt: "2026-11-30T03:00:00.000Z" });
    });
  });
});

describe("weekends and holidays", () => {
  it("marks Friday as a weekend on the day view, and a government holiday by name", async () => {
    api();
    renderPage("/calendar?view=day&date=2026-11-27"); // a Friday
    expect(await screen.findByText("Weekend")).toBeInTheDocument();
    cleanup();
    api({
      calendar: (u) =>
        json({
          ...dto(u.searchParams.get("from")!, u.searchParams.get("to")!),
          holidays: [{ id: "h1", date: "2026-12-16", name: "Victory Day" }],
        }),
    });
    renderPage("/calendar?view=day&date=2026-12-16"); // a Wednesday
    expect(await screen.findByText("Holiday: Victory Day")).toBeInTheDocument();
    expect(screen.queryByText("Weekend")).toBeNull();
  });

  it("shows the weekend and holiday on the month grid with text, not just colour", async () => {
    api({
      calendar: (u) =>
        json({
          ...dto(u.searchParams.get("from")!, u.searchParams.get("to")!),
          holidays: [{ id: "h1", date: "2026-12-16", name: "Victory Day" }],
        }),
    });
    renderPage("/calendar?view=month&date=2026-12-10");
    expect(
      await screen.findByRole("button", { name: "16 December, holiday: Victory Day, no items" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "11 December, weekend, no items" })).toBeInTheDocument(); // Friday
    expect(screen.getByRole("button", { name: "12 December, weekend, no items" })).toBeInTheDocument(); // Saturday
    expect(screen.getByRole("button", { name: "13 December, no items" })).toBeInTheDocument(); // Sunday works
  });

  it("adds a holiday and adds the fixed-date Bangladesh ones from the Holidays dialog", async () => {
    let list: unknown[] = [];
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = new URL(String(input), "http://x");
      const method = init?.method ?? "GET";
      if (url.pathname.endsWith("/holidays/bd-defaults")) return json({ added: 6 }, 200);
      if (url.pathname.endsWith("/holidays") && method === "POST") {
        list = [{ id: "h1", ...JSON.parse(String(init!.body)) }];
        return json(list[0], 201);
      }
      if (url.pathname.endsWith("/holidays")) return json(list);
      if (url.pathname.endsWith("/calendar"))
        return json(dto(url.searchParams.get("from")!, url.searchParams.get("to")!));
      return json({ items: [], nextCursor: null });
    });
    renderPage("/calendar?view=day&date=2026-03-10");
    await userEvent.click(await screen.findByRole("button", { name: "Holidays" }));
    const dialog = await screen.findByRole("dialog", { name: "Holidays" });
    expect(await within(dialog).findByText("No holidays added for 2026")).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText("Date"), "2026-03-20");
    await userEvent.type(within(dialog).getByLabelText("Name"), "Eid ul-Fitr");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add holiday" }));
    expect(await within(dialog).findByText("Eid ul-Fitr")).toBeInTheDocument();
    const post = f.mock.calls.find(([u, i]) => String(u).endsWith("/holidays") && i?.method === "POST")!;
    expect(JSON.parse(String(post[1]!.body))).toEqual({ date: "2026-03-20", name: "Eid ul-Fitr" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add Bangladesh fixed-date holidays for 2026" }),
    );
    await waitFor(() =>
      expect(f.mock.calls.some(([u]) => String(u).endsWith("/holidays/bd-defaults"))).toBe(true),
    );
  });
});
