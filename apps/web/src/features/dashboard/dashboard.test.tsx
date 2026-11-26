import type { HabitDto, TaskDto } from "@lifeos/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardPage } from "./dashboard-page";

afterEach(() => vi.restoreAllMocks());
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

function mockApi(tasks: TaskDto[], habits: HabitDto[]) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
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
    const habits = screen.getByRole("region", { name: "Habits today" });
    expect(await within(habits).findByText("1 of 2 done")).toBeInTheDocument(); // Gym is not scheduled today
  });

  it("shows friendly empty states instead of zeros or fake data", async () => {
    mockApi([], []);
    renderPage();
    expect(await screen.findByText("Nothing due today")).toBeInTheDocument();
    expect(screen.getByText("Nothing overdue")).toBeInTheDocument();
    expect(screen.getByText("No habits scheduled today")).toBeInTheDocument();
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
});
