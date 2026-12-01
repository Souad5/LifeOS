import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NAV_GROUPS } from "@/components/shared/nav";
import { TaskForm } from "./task-form";
import { TasksPage } from "./tasks-page";

afterEach(() => vi.restoreAllMocks());

const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
const err = (code: string, message: string, status: number, fields?: Record<string, string>) =>
  new Response(JSON.stringify({ error: { code, message, fields, requestId: "r" } }), { status });

const task = (over: Record<string, unknown> = {}) => ({
  id: "11111111-1111-4111-8111-111111111111",
  title: "Pay rent",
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
  createdAt: "2026-11-26T00:00:00.000Z",
  updatedAt: "2026-11-26T00:00:00.000Z",
  ...over,
});

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

describe("TasksPage", () => {
  it("shows skeleton then empty state", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ items: [], nextCursor: null }));
    wrap(<TasksPage />);
    expect(screen.getByTestId("tasks-loading")).toBeInTheDocument();
    expect(await screen.findByText("No tasks yet")).toBeInTheDocument();
  });

  it("shows error state with retry on failure", async () => {
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(err("INTERNAL_ERROR", "Boom", 500))
      .mockResolvedValue(json({ items: [], nextCursor: null }));
    wrap(<TasksPage />);
    expect(await screen.findByText("Boom")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No tasks yet")).toBeInTheDocument();
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("loads more tasks instead of stopping at the first page", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("cursor=c2"))
        return json({
          items: [task({ id: "22222222-2222-4222-8222-222222222222", title: "Second page" })],
          nextCursor: null,
        });
      return json({ items: [task({ title: "First page" })], nextCursor: "c2" });
    });
    wrap(<TasksPage />);
    await screen.findByText("First page");
    await userEvent.click(screen.getByRole("button", { name: "Load more tasks" }));
    expect(await screen.findByText("Second page")).toBeInTheDocument();
    expect(screen.getByText("First page")).toBeInTheDocument();
  });

  it("opens on overdue tasks when linked with ?filter=overdue", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ items: [], nextCursor: null }));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/tasks?filter=overdue"]}>
          <TasksPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText("No tasks yet");
    expect(f.mock.calls.some(([u]) => String(u).includes("overdue=true"))).toBe(true);
  });

  it("shows each repeating task once by default, and can show every occurrence", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ items: [], nextCursor: null }));
    wrap(<TasksPage />);
    await screen.findByText("No tasks yet");
    const urls = () => f.mock.calls.map(([u]) => String(u)).filter((u) => u.includes("/tasks?"));
    expect(urls().some((u) => u.includes("groupRepeats=true"))).toBe(true);
    await userEvent.click(screen.getByLabelText("Show every upcoming repeat"));
    await waitFor(() => expect(urls().some((u) => !u.includes("groupRepeats"))).toBe(true));
  });

  it("describes a repeating task's rule in plain words on its row", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({
        items: [
          task({
            title: "Team standup",
            seriesId: "22222222-2222-4222-8222-222222222222",
            seriesSummary: "Weekdays at 09:30",
            dueAt: "2026-11-30T03:30:00.000Z",
          }),
        ],
        nextCursor: null,
      }),
    );
    wrap(<TasksPage />);
    expect(await screen.findByText("Repeats · Weekdays at 09:30")).toBeInTheDocument();
  });

  it("writes priority in sentence case", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({ items: [task({ priority: "high" })], nextCursor: null }),
    );
    wrap(<TasksPage />);
    expect(await screen.findByText("High priority")).toBeInTheDocument();
  });

  it("overdue task shows the word Overdue", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({ items: [task({ overdue: true, dueAt: "2026-11-01T00:00:00.000Z" })], nextCursor: null }),
    );
    wrap(<TasksPage />);
    expect(await screen.findByText("Overdue")).toBeInTheDocument();
  });

  it("delete asks for confirmation and offers undo", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
      if (init?.method === "DELETE") return json({ ok: true });
      return json({ items: [task()], nextCursor: null });
    });
    wrap(<TasksPage />);
    await userEvent.click(await screen.findByRole("button", { name: "More actions for Pay rent" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(f.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(false);
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("button", { name: "Undo" })).toBeInTheDocument();
  });
});

describe("TasksPage: instant actions", () => {
  it("shows a task as completed the moment you tick it, before the server answers", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
      if (init?.method === "POST") {
        await gate;
        return json(task({ status: "completed" }));
      }
      return json({ items: [task()], nextCursor: null });
    });
    wrap(<TasksPage />);
    await userEvent.click(await screen.findByRole("checkbox", { name: "Complete Pay rent" }));
    // The server hasn't answered yet, but the row already says it is done.
    expect(screen.getByRole("checkbox", { name: "Reopen Pay rent" })).toBeChecked();
    release();
  });

  it("puts the task back if the server refuses", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
      if (init?.method === "POST") {
        await gate;
        return err("INTERNAL_ERROR", "Boom", 500);
      }
      return json({ items: [task()], nextCursor: null });
    });
    wrap(<TasksPage />);
    await userEvent.click(await screen.findByRole("checkbox", { name: "Complete Pay rent" }));
    expect(screen.getByRole("checkbox", { name: "Reopen Pay rent" })).toBeChecked();
    release();
    expect(await screen.findByRole("checkbox", { name: "Complete Pay rent" })).not.toBeChecked();
  });

  it("removes a deleted task from the list at once", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
      if (init?.method === "DELETE") {
        await gate;
        return json({ ok: true });
      }
      return json({ items: [task()], nextCursor: null });
    });
    wrap(<TasksPage />);
    await userEvent.click(await screen.findByRole("button", { name: "More actions for Pay rent" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }),
    );
    await waitFor(() => expect(screen.queryByText("Pay rent")).not.toBeInTheDocument());
    release();
  });
});

describe("TaskForm", () => {
  it("shows a field error for a blank title and keeps typed values after a server error", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(err("INTERNAL_ERROR", "Server down", 500));
    wrap(<TaskForm onSaved={() => {}} onClose={() => {}} />);
    await userEvent.type(screen.getByLabelText("Description"), "keep me");
    await userEvent.click(screen.getByRole("button", { name: "Save task" }));
    expect(await screen.findByText("Required")).toBeInTheDocument();
    expect(f).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Title"), "Write plan");
    await userEvent.click(screen.getByRole("button", { name: "Save task" }));
    expect(await screen.findByText("Server down")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save task" })).toBeEnabled());
    expect(screen.getByLabelText("Title")).toHaveValue("Write plan");
    expect(screen.getByLabelText("Description")).toHaveValue("keep me");
  });

  it("shows the title error immediately when it is cleared, before submitting", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    wrap(<TaskForm onSaved={() => {}} onClose={() => {}} />);
    await userEvent.type(screen.getByLabelText("Title"), "a");
    expect(screen.queryByText("Required")).not.toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Title"));
    expect(await screen.findByText("Required")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Title"), "b");
    await waitFor(() => expect(screen.queryByText("Required")).not.toBeInTheDocument());
    expect(f).not.toHaveBeenCalled();
  });

  it("editing a recurring task asks for scope before saving", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(task()));
    const t = task({ seriesId: "22222222-2222-4222-8222-222222222222", occurrenceDate: "2026-11-27" });
    wrap(<TaskForm task={t as never} onSaved={() => {}} onClose={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Save task" }));
    expect(await screen.findByRole("group", { name: "Apply changes to" })).toBeInTheDocument();
    expect(f).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("radio", { name: "This and future occurrences" }));
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(f).toHaveBeenCalled());
    expect(String(f.mock.calls[0]![0])).toContain("scope=future");
  });
});

describe("navigation", () => {
  it("lists the planned sections in order, marking the unbuilt ones as soon", () => {
    const items = NAV_GROUPS.flatMap((g) => g.items);
    expect(items.map((i) => i.label)).toEqual([
      "Dashboard",
      "Today & Calendar",
      "Tasks & Projects",
      "Goals & Milestones",
      "Habits",
      "Office attendance",
      "Travel map",
      "Finance",
      "Analytics & Reports",
      "Settings",
    ]);
    const built = items.filter((i) => !i.soon).map((i) => i.label);
    expect(built).toEqual([
      "Dashboard",
      "Today & Calendar",
      "Tasks & Projects",
      "Goals & Milestones",
      "Habits",
      "Office attendance",
      "Travel map",
      "Finance",
      "Analytics & Reports",
      "Settings",
    ]);
  });
});
