import type { HabitDto } from "@lifeos/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HabitsPage } from "./habits-page";

afterEach(() => vi.restoreAllMocks());

const TODAY = "2026-11-27";
const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
const err = (message: string, status = 500) =>
  new Response(JSON.stringify({ error: { code: "INTERNAL_ERROR", message, requestId: "r" } }), { status });

const habit = (over: Partial<HabitDto> = {}): HabitDto => ({
  id: "11111111-1111-4111-8111-111111111111",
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
  stats: {
    eligible: 10,
    completed: 8,
    skipped: 1,
    missed: 2,
    adherence: 0.8,
    currentStreak: 3,
    bestStreak: 5,
  },
  recent: Array.from({ length: 7 }, (_, i) => ({ date: `2026-11-${21 + i}`, scheduled: true, status: null })),
  ...over,
});

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <HabitsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("HabitsPage", () => {
  it("shows loading, then an empty state with a create action", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json([]));
    renderPage();
    expect(screen.getByTestId("habits-loading")).toBeInTheDocument();
    expect(await screen.findByText("No habits yet")).toBeInTheDocument();
  });

  it("shows an error state with retry", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(err("Boom")).mockResolvedValue(json([]));
    renderPage();
    expect(await screen.findByText("Boom")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No habits yet")).toBeInTheDocument();
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("shows streak and 30-day adherence, and says 'No data yet' instead of 0% when nothing was eligible", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json([
        habit(),
        habit({
          id: "22222222-2222-4222-8222-222222222222",
          title: "Fresh",
          stats: {
            eligible: 0,
            completed: 0,
            skipped: 0,
            missed: 0,
            adherence: null,
            currentStreak: 0,
            bestStreak: 0,
          },
        }),
      ]),
    );
    renderPage();
    const read = (await screen.findByText("Read")).closest("li")!;
    expect(within(read).getByText("3-day streak")).toBeInTheDocument();
    await userEvent.click(within(read).getByRole("button", { name: "Show details for Read" }));
    expect(within(read).getByText("80%")).toBeInTheDocument();
    const fresh = screen.getByText("Fresh").closest("li")!;
    await userEvent.click(within(fresh).getByRole("button", { name: "Show details for Fresh" }));
    expect(within(fresh).getByText("No data yet")).toBeInTheDocument();
    expect(within(fresh).queryByText("0%")).not.toBeInTheDocument();
  });

  it("marks a yes/no habit done for today with one click", async () => {
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_u, init) =>
        init?.method === "PUT"
          ? json({ date: TODAY, status: "completed", value: null, note: null })
          : json([habit()]),
      );
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Mark Read done" }));
    await waitFor(() => {
      const put = f.mock.calls.find(([, i]) => i?.method === "PUT")!;
      expect(String(put[0])).toContain(`/habits/11111111-1111-4111-8111-111111111111/logs/${TODAY}`);
      expect(JSON.parse(String(put[1]!.body))).toEqual({ status: "completed" });
    });
  });

  it("undoes a completed day by deleting that check-in", async () => {
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_u, init) =>
        init?.method === "DELETE"
          ? json({ date: TODAY })
          : json([habit({ todayLog: { date: TODAY, status: "completed", value: null, note: null } })]),
      );
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Undo Read" }));
    await waitFor(() => expect(f.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(true));
  });

  it("counts a habit that repeats in a day: shows progress and adds one per tap", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) =>
      init?.method === "PUT"
        ? json({ date: TODAY, status: "incomplete", value: 3, note: null })
        : json([
            habit({
              title: "Prayer",
              trackingType: "quantity",
              targetValue: 5,
              unit: "prayers",
              todayLog: { date: TODAY, status: "incomplete", value: 2, note: null },
            }),
          ]),
    );
    renderPage();
    expect(await screen.findByText(/2 \/ 5/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add one to Prayer" }));
    await waitFor(() => {
      const put = f.mock.calls.find(([, i]) => i?.method === "PUT")!;
      expect(JSON.parse(String(put[1]!.body))).toEqual({ value: 3 });
    });
  });

  it("removing the last count deletes the check-in, and reaching the goal shows Done", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) =>
      init?.method === "DELETE"
        ? json({ date: TODAY })
        : json([
            habit({
              title: "Prayer",
              trackingType: "quantity",
              targetValue: 5,
              unit: "prayers",
              todayLog: { date: TODAY, status: "incomplete", value: 1, note: null },
            }),
            habit({
              id: "22222222-2222-4222-8222-222222222222",
              title: "Water",
              trackingType: "quantity",
              targetValue: 2,
              todayLog: { date: TODAY, status: "completed", value: 2, note: null },
            }),
          ]),
    );
    renderPage();
    expect(await screen.findByText(/2 \/ 2/)).toBeInTheDocument();
    expect(screen.getByText("1 of 2 done today")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove one from Prayer" }));
    await waitFor(() => expect(f.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(true));
  });

  it("does not offer a check-in on an unscheduled day, and says so", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json([habit({ todayScheduled: false })]));
    renderPage();
    expect(await screen.findByText("Not scheduled today")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark Read done" })).not.toBeInTheDocument();
  });

  it("validates the new habit form and posts a valid one", async () => {
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_u, init) =>
        init?.method === "POST" ? json(habit({ title: "Stretch" }), 201) : json([]),
      );
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "New habit" }));
    const dialog = await screen.findByRole("dialog", { name: "New habit" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Save habit" }));
    expect(await within(dialog).findByText("Required")).toBeInTheDocument();
    expect(f.mock.calls.some(([, i]) => i?.method === "POST")).toBe(false);
    await userEvent.type(within(dialog).getByLabelText("Name"), "Stretch");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save habit" }));
    await waitFor(() => {
      const post = f.mock.calls.find(([, i]) => i?.method === "POST")!;
      expect(JSON.parse(String(post[1]!.body))).toMatchObject({
        title: "Stretch",
        schedule: { kind: "daily" },
        trackingType: "yes_no",
      });
    });
  });
});
