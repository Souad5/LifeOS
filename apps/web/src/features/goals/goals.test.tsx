import type { GoalDto } from "@lifeos/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GoalsPage } from "./goals-page";

afterEach(() => vi.restoreAllMocks());
const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
const page = (items: GoalDto[]) => json({ items, nextCursor: null });

const goal = (over: Partial<GoalDto> = {}): GoalDto => ({
  id: "11111111-1111-4111-8111-111111111111",
  title: "Learn Spanish",
  description: null,
  notes: null,
  category: "learning",
  customCategory: null,
  priority: "medium",
  status: "in_progress",
  targetDate: "2027-03-01",
  completedAt: null,
  progressMethod: "milestones",
  manualPercent: 0,
  targetValue: null,
  currentValue: 0,
  unit: null,
  progress: { method: "milestones", percent: 50, label: "1 of 2 milestones" },
  milestones: [
    {
      id: "m1",
      title: "Basics",
      dueDate: null,
      status: "completed",
      completedAt: "2026-11-01T00:00:00.000Z",
      sortOrder: 0,
    },
    {
      id: "m2",
      title: "Conversation",
      dueDate: "2027-01-01",
      status: "open",
      completedAt: null,
      sortOrder: 1,
    },
  ],
  linkedTasks: { open: 2, completed: 1 },
  nextAction: { kind: "task", id: "t1", title: "Practice verbs", due: "2026-12-01T00:00:00.000Z" },
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  ...over,
});

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <GoalsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("GoalsPage", () => {
  it("shows loading, then an empty state", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(page([]));
    renderPage();
    expect(screen.getByTestId("goals-loading")).toBeInTheDocument();
    expect(await screen.findByText("No goals yet")).toBeInTheDocument();
  });

  it("shows an error state with retry", async () => {
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "Boom", requestId: "r" } }), {
          status: 500,
        }),
      )
      .mockResolvedValue(page([]));
    renderPage();
    expect(await screen.findByText("Boom")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No goals yet")).toBeInTheDocument();
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("shows progress by its one method, the next action, linked tasks and the target date", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(page([goal()]));
    renderPage();
    const card = (await screen.findByText("Learn Spanish")).closest("li")!;
    expect(within(card).getByRole("progressbar", { name: "Learn Spanish progress" })).toHaveAttribute(
      "aria-valuenow",
      "50",
    );
    expect(within(card).getByText("1 of 2 milestones")).toBeInTheDocument();
    expect(within(card).getByText(/Next: Practice verbs/)).toBeInTheDocument();
    expect(within(card).getByText("2 open · 1 done")).toBeInTheDocument();
    expect(within(card).getByText("Learning")).toBeInTheDocument();
  });

  it("says 'No data yet' (not 0%) when there is nothing to measure, and does not auto-complete", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      page([
        goal({
          progress: { method: "milestones", percent: null, label: "No milestones yet" },
          milestones: [],
          nextAction: null,
          targetDate: "2020-01-01",
        }),
      ]),
    );
    renderPage();
    const card = (await screen.findByText("Learn Spanish")).closest("li")!;
    expect(within(card).getByText("No milestones yet")).toBeInTheDocument();
    expect(within(card).queryByText("0%")).not.toBeInTheDocument();
    expect(within(card).getByText("In progress")).toBeInTheDocument(); // an old target date does not change status
    expect(within(card).getByText(/Past target date/)).toBeInTheDocument();
  });

  it("validates the new goal form (live) and posts a valid goal", async () => {
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_u, init) =>
        init?.method === "POST" ? json(goal({ title: "Save money" }), 201) : page([]),
      );
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "New goal" }));
    const dialog = await screen.findByRole("dialog", { name: "New goal" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Save goal" }));
    expect(await within(dialog).findByText("Required")).toBeInTheDocument();
    expect(f.mock.calls.some(([, i]) => i?.method === "POST")).toBe(false);
    await userEvent.type(within(dialog).getByLabelText("Title"), "Save money");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save goal" }));
    await waitFor(() => {
      const post = f.mock.calls.find(([, i]) => i?.method === "POST")!;
      expect(JSON.parse(String(post[1]!.body))).toMatchObject({
        title: "Save money",
        progressMethod: "manual",
        category: "personal",
      });
    });
  });

  it("a measurable goal needs a target before it can be saved", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(page([]));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "New goal" }));
    const dialog = await screen.findByRole("dialog", { name: "New goal" });
    await userEvent.type(within(dialog).getByLabelText("Title"), "Run");
    await userEvent.click(within(dialog).getByRole("combobox", { name: "How do you measure progress?" }));
    await userEvent.click(await screen.findByRole("option", { name: /A number to reach/ }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save goal" }));
    expect(await within(dialog).findByText("Set a target for a measurable goal")).toBeInTheDocument();
    expect(f.mock.calls.some(([, i]) => i?.method === "POST")).toBe(false);
  });

  it("opens the detail view; ticking a milestone sends a completed status for that milestone only", async () => {
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_u, init) =>
        init?.method === "PATCH" ? json({ id: "m2", status: "completed" }) : page([goal()]),
      );
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Manage Learn Spanish" }));
    const dialog = await screen.findByRole("dialog", { name: "Learn Spanish" });
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Conversation" }));
    await waitFor(() => {
      const patch = f.mock.calls.find(([, i]) => i?.method === "PATCH")!;
      expect(String(patch[0])).toContain("/goals/11111111-1111-4111-8111-111111111111/milestones/m2");
      expect(JSON.parse(String(patch[1]!.body))).toEqual({ status: "completed" });
    });
  });

  it("adds a milestone from the detail view", async () => {
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_u, init) =>
        init?.method === "POST" ? json({ id: "m3", title: "Fluent" }, 201) : page([goal()]),
      );
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Manage Learn Spanish" }));
    const dialog = await screen.findByRole("dialog", { name: "Learn Spanish" });
    await userEvent.type(within(dialog).getByLabelText("New milestone"), "Fluent");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add milestone" }));
    await waitFor(() => {
      const post = f.mock.calls.find(([, i]) => i?.method === "POST")!;
      expect(JSON.parse(String(post[1]!.body))).toEqual({ title: "Fluent" });
    });
  });

  it("completing a goal is an explicit action (confirmation not needed, but it is a separate button)", async () => {
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_u, init) =>
        init?.method === "PATCH" ? json(goal({ status: "completed" })) : page([goal()]),
      );
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Manage Learn Spanish" }));
    const dialog = await screen.findByRole("dialog", { name: "Learn Spanish" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Mark goal completed" }));
    await waitFor(() => {
      const patch = f.mock.calls.find(([, i]) => i?.method === "PATCH")!;
      expect(JSON.parse(String(patch[1]!.body))).toEqual({ status: "completed" });
    });
  });

  it("measurable goals: updating the current value sends only currentValue", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) =>
      init?.method === "PATCH"
        ? json({})
        : page([
            goal({
              progressMethod: "measurable",
              targetValue: 100,
              currentValue: 10,
              unit: "kg",
              progress: { method: "measurable", percent: 10, label: "10 of 100 kg" },
              milestones: [],
            }),
          ]),
    );
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Manage Learn Spanish" }));
    const dialog = await screen.findByRole("dialog", { name: "Learn Spanish" });
    const input = within(dialog).getByLabelText("Current value (kg)");
    await userEvent.clear(input);
    await userEvent.type(input, "40");
    await userEvent.click(within(dialog).getByRole("button", { name: "Update progress" }));
    await waitFor(() => {
      const patch = f.mock.calls.find(([, i]) => i?.method === "PATCH")!;
      expect(JSON.parse(String(patch[1]!.body))).toEqual({ currentValue: 40 });
    });
  });
});
