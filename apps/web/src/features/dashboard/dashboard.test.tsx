import type { CalendarDto, EventDto, FinanceSummaryDto, HabitDto, TaskDto } from "@lifeos/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardPage } from "./dashboard-page";

// The fixtures below are written for Friday 27 Nov 2026; pin only the clock's Date so the tests don't age.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-27T06:00:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });

const task = (over: Partial<TaskDto>): TaskDto => ({
  id: crypto.randomUUID(),
  title: "t",
  description: null,
  notes: null,
  status: "todo",
  priority: "medium",
  categoryId: null,
  projectId: null,
  goalId: null,
  dueAt: null,
  scheduledStartAt: null,
  scheduledEndAt: null,
  estimatedMinutes: null,
  actualMinutes: null,
  completedAt: null,
  seriesId: null,
  occurrenceDate: null,
  seriesSummary: null,
  overdue: false,
  createdAt: "2026-11-27T00:00:00.000Z",
  updatedAt: "2026-11-27T00:00:00.000Z",
  ...over,
});
const habit = (over: Partial<HabitDto>): HabitDto => ({
  id: crypto.randomUUID(),
  title: "Read",
  description: null,
  trackingType: "yes_no",
  targetValue: null,
  unit: null,
  schedule: { kind: "daily" },
  startDate: "2026-11-01",
  endDate: null,
  status: "active",
  todayScheduled: true,
  todayLog: null,
  stats: { eligible: 1, completed: 1, skipped: 0, missed: 0, adherence: 1, currentStreak: 2, bestStreak: 2 },
  recent: [],
  ...over,
});

const money = (over: Partial<FinanceSummaryDto> = {}): FinanceSummaryDto => ({
  month: "2026-11",
  period: { start: "2026-10-31T18:00:00.000Z", end: "2026-11-30T18:00:00.000Z", timezone: "Asia/Dhaka" },
  currency: "BDT",
  transactionCount: 0,
  incomeMinor: 0,
  expensesMinor: 0,
  netCashFlowMinor: 0, borrowedMinor: 0, debtRepaidMinor: 0, debtReceivedMinor: 0,
  expensesByCategory: [],
  budgets: [],
  budgetedMinor: 0,
  unbudgetedSpendMinor: 0,
  accounts: [],
  assetsMinor: 0,
  receivablesMinor: 0,
  liabilitiesMinor: 0,
  netWorthMinor: 0,
  ...over,
});

const calendar = (events: EventDto[] = []): CalendarDto => ({
  range: { from: "2026-11-27", to: "2026-12-03", timezone: "Asia/Dhaka", startInstant: "", endInstant: "" },
  events,
  tasks: [],
  holidays: [],
});
const evt = (over: Partial<EventDto>): EventDto => ({
  id: crypto.randomUUID(),
  title: "Dentist",
  description: null,
  location: "Dhanmondi",
  allDay: false,
  startsAt: "2026-11-28T04:00:00.000Z",
  endsAt: "2026-11-28T05:00:00.000Z",
  startDate: null,
  endDate: null,
  timezone: "Asia/Dhaka",
  ...over,
});

const officeMonth = {
  month: "2026-11",
  today: "2026-11-27",
  target: 3,
  days: [],
  weeks: [],
  summary: { officeDays: 5, homeDays: 2, leaveDays: 0, weeksMet: 1, weeksCounted: 3 },
  thisWeek: { start: "2026-11-22", end: "2026-11-28", office: 2, target: 3 },
};

function mockApi(
  tasks: TaskDto[],
  habits: HabitDto[],
  finance: FinanceSummaryDto = money(),
  events: EventDto[] = [],
  debts: unknown[] = [],
) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/office")) return json(officeMonth);
    if (url.includes("/finance/summary")) return json(finance);
    if (url.includes("/finance/debts")) return json(debts);
    if (url.includes("/calendar")) return json(calendar(events));
    if (url.includes("/habits")) return json(habits);
    if (url.includes("overdue=true"))
      return json({ items: tasks.filter((t) => t.overdue), nextCursor: null });
    return json({ items: tasks.filter((t) => !t.overdue), nextCursor: null });
  });
}
const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("DashboardPage", () => {
  it("shows today's tasks, overdue work, and today's habit progress from real data", async () => {
    mockApi(
      [
        task({ title: "Pay rent", dueAt: "2026-11-27T05:00:00.000Z" }),
        task({ title: "Call bank", overdue: true, dueAt: "2026-11-20T05:00:00.000Z" }),
      ],
      [
        habit({
          title: "Read",
          todayLog: { date: "2026-11-27", status: "completed", value: null, note: null },
        }),
        habit({ title: "Water" }),
        habit({ title: "Gym", todayScheduled: false }),
      ],
    );
    renderPage();
    const today = screen.getByRole("region", { name: "Today's tasks" });
    expect(await within(today).findByText("Pay rent")).toBeInTheDocument();
    const overdue = screen.getByRole("region", { name: "Overdue" });
    expect(await within(overdue).findByText("Call bank")).toBeInTheDocument();
    expect(within(overdue).getAllByText("Overdue")).toHaveLength(1); // only the section title; rows show the due date
    expect(within(overdue).getByText(/Due Nov 20/)).toBeInTheDocument();
    const habits = screen.getByRole("region", { name: "Habits today" });
    expect(await within(habits).findByText("1 of 2 done")).toBeInTheDocument(); // Gym is not scheduled today
  });

  it("shows this month's income, expenses and budget warnings from the finance summary", async () => {
    mockApi(
      [],
      [],
      money({
        transactionCount: 3,
        incomeMinor: 5000000,
        expensesMinor: 130000,
        netCashFlowMinor: 4870000, borrowedMinor: 0, debtRepaidMinor: 0, debtReceivedMinor: 0,
        budgets: [
          {
            categoryId: "c1",
            limitMinor: 10000,
            spentMinor: 12000,
            remainingMinor: -2000,
            percentUsed: 1.2,
            repeats: false,
            fromMonth: "2026-11",
            state: "over",
          },
        ],
      }),
    );
    renderPage();
    const card = screen.getByRole("region", { name: "Money this month" });
    expect(await within(card).findByText("৳50,000.00")).toBeInTheDocument();
    expect(within(card).getByText("৳1,300.00")).toBeInTheDocument();
    expect(within(card).getByText("1 budget over limit")).toBeInTheDocument();
  });

  it("shows upcoming events for the next week with their day and time", async () => {
    mockApi([], [], money(), [
      evt({}),
      evt({
        title: "Eid",
        allDay: true,
        startsAt: null,
        endsAt: null,
        startDate: "2026-11-30",
        endDate: "2026-11-30",
        location: null,
      }),
    ]);
    renderPage();
    const card = screen.getByRole("region", { name: "Upcoming events" });
    expect(await within(card).findByText("Dentist")).toBeInTheDocument();
    expect(within(card).getByText(/Sat 28 Nov/)).toBeInTheDocument();
    expect(within(card).getByText("Eid")).toBeInTheDocument();
    expect(within(card).getByText(/All day/)).toBeInTheDocument();
  });

  it("shows the office days this week and this month, linking to attendance", async () => {
    mockApi([], []);
    renderPage();
    const card = screen.getByRole("region", { name: "Office attendance" });
    expect(await within(card).findByText("2 office days this week · 1 to reach 3")).toBeInTheDocument();
    expect(within(card).getByText("5 office")).toBeInTheDocument();
    expect(within(card).getByText("1 of 3")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: /Open/ })).toHaveAttribute("href", "/attendance");
    expect(screen.getByRole("link", { name: /Office this week/ })).toHaveAttribute("href", "/attendance");
  });

  it("shows friendly empty states instead of zeros or fake data", async () => {
    mockApi([], []);
    renderPage();
    expect(await screen.findByText("Nothing due today")).toBeInTheDocument();
    expect(screen.getByText("Nothing overdue")).toBeInTheDocument();
    expect(screen.getByText("No habits scheduled today")).toBeInTheDocument();
    expect(screen.getByText("No transactions recorded this month")).toBeInTheDocument();
    expect(screen.getByText("No events in the next 7 days")).toBeInTheDocument();
  });

  it("shows an error state with retry when a widget fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "Boom", requestId: "r" } }), {
        status: 500,
      }),
    );
    renderPage();
    expect((await screen.findAllByRole("button", { name: "Try again" })).length).toBeGreaterThan(0);
  });

  it("lists overdue debts next to overdue tasks, but not future, settled or undated ones", async () => {
    const debt = (over: object) => ({
      id: crypto.randomUUID(),
      direction: "owe",
      counterparty: "Sumaya",
      originalAmountMinor: 250000,
      paidMinor: 0,
      outstandingMinor: 250000,
      dueDate: "2020-01-01",
      status: "open",
      note: null,
      payments: [],
      ...over,
    });
    mockApi(
      [],
      [],
      money(),
      [],
      [
        debt({}),
        debt({ counterparty: "Later", dueDate: "2099-01-01" }),
        debt({ counterparty: "Paid", status: "settled" }),
        debt({ counterparty: "NoDate", dueDate: null }),
      ],
    );
    renderPage();
    const overdue = screen.getByRole("region", { name: "Overdue" });
    expect(await within(overdue).findByText("You owe Sumaya")).toBeInTheDocument();
    expect(within(overdue).getByText("৳2,500.00")).toBeInTheDocument();
    expect(within(overdue).getByText(/Due 1 Jan 2020/)).toBeInTheDocument();
    expect(within(overdue).queryByText(/Later|Paid|NoDate/)).not.toBeInTheDocument();
    expect(within(overdue).getByRole("link", { name: /Sumaya/ })).toHaveAttribute("href", "/finance/debts");
  });
});
