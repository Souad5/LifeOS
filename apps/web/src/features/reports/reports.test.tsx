import type { ReportsDto } from "@lifeos/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReportsPage } from "./reports-page";

afterEach(() => vi.restoreAllMocks());
const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });

const report = (over: Partial<ReportsDto> = {}): ReportsDto => ({
  currency: "BDT",
  months: [
    { month: "2026-10", incomeMinor: 0, expensesMinor: 700000, netMinor: -700000, savingsRate: null },
    { month: "2026-11", incomeMinor: 5000000, expensesMinor: 900000, netMinor: 4100000, savingsRate: 0.82 },
  ],
  topCategories: [
    { categoryId: "c1", name: "Food", amountMinor: 900000 },
    { categoryId: null, name: "Uncategorized", amountMinor: 700000 },
  ],
  tasks: {
    completedByWeek: Array.from({ length: 8 }, (_, i) => ({
      weekStart: `2026-10-${String(3 + i).padStart(2, "0")}`,
      completed: i,
    })),
    totalCompleted: 28,
    overdueNow: 2,
  },
  habits: [{ id: "h1", title: "Prayer", adherence: 0.9, currentStreak: 4, bestStreak: 9 }],
  ...over,
});

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("ReportsPage", () => {
  it("shows money by month with the numbers written out, savings rate, categories, tasks and habits", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(report()));
    renderPage();
    const summary = await screen.findByRole("group", { name: "Summary" });
    expect(within(summary).getByText("Income, Nov 2026")).toBeInTheDocument();
    expect(within(summary).getAllByText("৳50,000.00").length).toBeGreaterThan(0);
    const money = screen.getByRole("region", { name: "Income and spending" });
    expect(within(money).getByRole("img", { name: /income, spending and net by month/ })).toBeInTheDocument();
    expect(within(money).getByText(/saved 82% of income/)).toBeInTheDocument(); // in "Show the numbers"
    const cats = screen.getByRole("region", { name: "Where the money went" });
    expect(within(cats).getByText("Food")).toBeInTheDocument();
    expect(within(cats).getByText("Uncategorized")).toBeInTheDocument();
    const tasks = screen.getByRole("region", { name: "Tasks completed" });
    expect(within(tasks).getByText("28")).toBeInTheDocument();
    expect(within(tasks).getByText("2 overdue now")).toBeInTheDocument();
    const habits = screen.getByRole("region", { name: "Habit consistency" });
    expect(within(habits).getByText("90%")).toBeInTheDocument();
  });

  it("says so instead of drawing empty charts when there is nothing yet", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json(
        report({
          months: [{ month: "2026-11", incomeMinor: 0, expensesMinor: 0, netMinor: 0, savingsRate: null }],
          topCategories: [],
          habits: [],
        }),
      ),
    );
    renderPage();
    expect(await screen.findByText(/No income or spending recorded/)).toBeInTheDocument();
    expect(screen.getByText("No habits yet.")).toBeInTheDocument();
  });

  it("asks for more months when you change the range, and shows an error with retry", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(report()));
    renderPage();
    await screen.findByRole("region", { name: "Income and spending" });
    await userEvent.click(screen.getByRole("combobox", { name: "Months of money" }));
    await userEvent.click(await screen.findByRole("option", { name: "Last 12 months" }));
    await waitFor(() => expect(f.mock.calls.some(([u]) => String(u).includes("months=12"))).toBe(true));
    f.mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "Boom", requestId: "r" } }), {
        status: 500,
      }),
    );
    await userEvent.click(screen.getByRole("combobox", { name: "Months of money" }));
    await userEvent.click(await screen.findByRole("option", { name: "Last 3 months" }));
    expect(await screen.findByText("Boom")).toBeInTheDocument();
  });
});
