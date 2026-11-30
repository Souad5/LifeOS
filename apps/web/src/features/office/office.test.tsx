import type { OfficeMonthDto } from "@lifeos/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OfficePage } from "./office-page";

const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });

/** Today is Wed 18 Nov 2026 in Dhaka; weeks start on Saturday. */
const month: OfficeMonthDto = {
  month: "2026-11",
  today: "2026-11-18",
  target: 3,
  days: [
    { date: "2026-11-16", status: "OFFICE" },
    { date: "2026-11-17", status: "HOME" },
  ],
  weeks: [
    { start: "2026-11-07", end: "2026-11-13", office: 5, home: 0, leave: 0, met: true, counted: true },
    { start: "2026-11-14", end: "2026-11-20", office: 1, home: 1, leave: 0, met: false, counted: true },
  ],
  summary: { officeDays: 6, homeDays: 1, leaveDays: 0, weeksMet: 1, weeksCounted: 2 },
  thisWeek: { start: "2026-11-14", end: "2026-11-20", office: 1, target: 3 },
};

const yearData = {
  year: 2026,
  today: "2026-11-18",
  totals: { officeDays: 4, homeDays: 1, leaveDays: 0 },
  months: Array.from({ length: 12 }, (_, i) => ({
    month: `2026-${String(i + 1).padStart(2, "0")}`,
    office: i === 0 ? 3 : i === 10 ? 1 : 0,
    home: i === 0 ? 1 : 0,
    leave: 0,
  })),
};

let calls: { url: string; method: string; body?: unknown }[] = [];

function mockApi() {
  calls = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, method, body });
    if (method === "GET" && url.includes("/office/year")) return json(yearData);
    if (method === "GET") return json(month);
    if (url.endsWith("/office/days")) return json({ date: body.date, status: body.status });
    if (url.endsWith("/office/target")) return json({ perWeek: body.perWeek });
    return json({});
  });
}

const renderPage = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <OfficePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-18T06:00:00Z") });
  mockApi();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("office days page", () => {
  it("shows this week's progress and the month's calendar", async () => {
    renderPage();
    expect(await screen.findByRole("progressbar", { name: "This week: 1 of 3 office days" })).toBeInTheDocument();
    expect(screen.getByText("2 more office days to reach 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /16 November, Office/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /17 November, Home/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /18 November, today, not logged/ })).toBeInTheDocument();
    expect(screen.getByText("1/2")).toBeInTheDocument();
  });

  it("logs a day from the calendar and saves it right away", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage();
    await user.click(await screen.findByRole("button", { name: /20 November/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Home" }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({ method: "PUT", body: { date: "2026-11-20", status: "HOME" } }),
      ),
    );
  });

  it("clears a day when its current choice is pressed again", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage();
    await user.click(await screen.findByRole("button", { name: /16 November, Office/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Office" }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({ method: "PUT", body: { date: "2026-11-16", status: null } }),
      ),
    );
  });

  it("shows the year's office total and month breakdown", async () => {
    renderPage();
    expect(await screen.findByText("Office days in 2026")).toBeInTheDocument();
    expect(await screen.findByText("office days so far")).toBeInTheDocument();
    expect(screen.getByText("office days so far").parentElement).toHaveTextContent("4");
    expect(screen.getByRole("progressbar", { name: "Jan 2026: 3 office days" })).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Nov 2026: 1 office days" })).toBeInTheDocument();
  });

  it("changes the weekly target with the stepper", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "More office days" }));
    await waitFor(() =>
      expect(calls).toContainEqual(expect.objectContaining({ method: "PUT", body: { perWeek: 4 } })),
    );
  });
});
