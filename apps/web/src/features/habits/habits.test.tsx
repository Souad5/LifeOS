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

  it("shows streak and 30-day adherence up front, hides a zero streak, and says 'No data yet' instead of 0%", async () => {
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
    expect(within(read).getByText("80%")).toBeInTheDocument();
    const fresh = screen.getByText("Fresh").closest("li")!;
    expect(within(fresh).getByText("No data yet")).toBeInTheDocument();
    expect(within(fresh).queryByText("0%")).not.toBeInTheDocument();
    expect(within(fresh).queryByText(/-day streak/)).not.toBeInTheDocument();
  });

  it("ticks a yes/no habit done for today with one tap on its checkbox", async () => {
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_u, init) =>
        init?.method === "PUT"
          ? json({ date: TODAY, status: "completed", value: null, note: null })
          : json([habit()]),
      );
    renderPage();
    const box = await screen.findByRole("checkbox", { name: "Read" });
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    await waitFor(() => {
      const put = f.mock.calls.find(([, i]) => i?.method === "PUT")!;
      expect(String(put[0])).toContain(`/habits/11111111-1111-4111-8111-111111111111/logs/${TODAY}`);
      expect(JSON.parse(String(put[1]!.body))).toEqual({ status: "completed" });
    });
  });

  it("shows the tick the instant you tap, before the server has answered", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
      if (init?.method === "PUT") {
        await gate;
        return json({ date: TODAY, status: "completed", value: null, note: null });
      }
      return json([habit()]);
    });
    renderPage();
    const box = await screen.findByRole("checkbox", { name: "Read" });
    await userEvent.click(box);
    expect(box).toBeChecked(); // the save is still waiting on the server
    expect(await screen.findByText("All done for today")).toBeInTheDocument();
    release();
  });

  it("takes the tick back if the server refuses it", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
      if (init?.method === "PUT") {
        await gate;
        return err("Boom", 500);
      }
      return json([habit()]);
    });
    renderPage();
    const box = await screen.findByRole("checkbox", { name: "Read" });
    await userEvent.click(box);
    expect(box).toBeChecked();
    release();
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Read" })).not.toBeChecked());
  });

  it("lets you tap again straight away, without waiting for the first save", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
      if (init?.method === "PUT" || init?.method === "DELETE") {
        await gate;
        return json({ date: TODAY, status: "completed", value: null, note: null });
      }
      return json([habit()]);
    });
    renderPage();
    const box = await screen.findByRole("checkbox", { name: "Read" });
    await userEvent.click(box);
    expect(box).toBeChecked();
    await userEvent.click(box); // not disabled while the first save is in flight
    expect(box).not.toBeChecked();
    release();
  });

  it("shows a done habit ticked, and unticking deletes that check-in", async () => {
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_u, init) =>
        init?.method === "DELETE"
          ? json({ date: TODAY })
          : json([habit({ todayLog: { date: TODAY, status: "completed", value: null, note: null } })]),
      );
    renderPage();
    const box = await screen.findByRole("checkbox", { name: "Read" });
    expect(box).toBeChecked();
    await userEvent.click(box);
    await waitFor(() => expect(f.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(true));
  });

  // A five-a-day goal that is not a prayer: plain numbered boxes.
  const sets = (value: number | null) =>
    habit({
      title: "Pushups",
      trackingType: "quantity",
      targetValue: 5,
      unit: "sets",
      todayLog: value === null ? null : { date: TODAY, status: "incomplete", value, note: null },
    });

  it("gives a small goal one checkbox per count, ticked up to today's count", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json([sets(2)]));
    renderPage();
    const boxes = await screen.findAllByRole("checkbox", { name: /Pushups: \d of 5/ });
    expect(boxes).toHaveLength(5);
    expect(boxes.map((b) => b.getAttribute("aria-checked"))).toEqual([
      "true",
      "true",
      "false",
      "false",
      "false",
    ]);
    expect(screen.getByText("2 of 5 sets today")).toBeInTheDocument();
  });

  it("ticking a later box counts up to it; the last ticked box takes one away; the only one removes the check-in", async () => {
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_u, init) =>
        init?.method === "PUT"
          ? json({ date: TODAY, status: "incomplete", value: 3, note: null })
          : init?.method === "DELETE"
            ? json({ date: TODAY })
            : json([sets(2)]),
      );
    renderPage();
    await userEvent.click(await screen.findByRole("checkbox", { name: "Pushups: 3 of 5" }));
    await waitFor(() => {
      const put = f.mock.calls.find(([, i]) => i?.method === "PUT")!;
      expect(JSON.parse(String(put[1]!.body))).toEqual({ value: 3 });
    });
    await userEvent.click(screen.getByRole("checkbox", { name: "Pushups: 2 of 5" })); // the last ticked one
    await waitFor(() => {
      const puts = f.mock.calls.filter(([, i]) => i?.method === "PUT");
      expect(JSON.parse(String(puts[1]![1]!.body))).toEqual({ value: 1 });
    });
  });

  it("removes the check-in when the only ticked box is unticked", async () => {
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_u, init) =>
        init?.method === "DELETE" ? json({ date: TODAY }) : json([sets(1)]),
      );
    renderPage();
    await userEvent.click(await screen.findByRole("checkbox", { name: "Pushups: 1 of 5" }));
    await waitFor(() => expect(f.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(true));
  });

  describe("prayers", () => {
    const namaz = (value: number | null, note: string | null = null) =>
      habit({
        title: "Namaz",
        trackingType: "quantity",
        targetValue: 5,
        unit: "Prayer",
        todayLog: value === null ? null : { date: TODAY, status: "incomplete", value, note },
      });
    const names = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];

    it("names the five prayers and ticks only the ones that were done", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(json([namaz(2, "Fajr,Isha")]));
      renderPage();
      for (const n of names) expect(await screen.findByText(n)).toBeInTheDocument();
      const state = (n: string) =>
        screen.getByRole("checkbox", { name: `Namaz: ${n}` }).getAttribute("aria-checked");
      expect(names.map(state)).toEqual(["true", "false", "false", "false", "true"]);
      expect(screen.getByText("2 of 5 Prayer today")).toBeInTheDocument();
    });

    it("falls back to the first N prayers when a log has a count but no names", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(json([namaz(2)]));
      renderPage();
      const state = async (n: string) =>
        (await screen.findByRole("checkbox", { name: `Namaz: ${n}` })).getAttribute("aria-checked");
      expect([await state("Fajr"), await state("Dhuhr"), await state("Asr")]).toEqual([
        "true",
        "true",
        "false",
      ]);
    });

    it("ticking one prayer saves just that prayer, keeping the others, with the count", async () => {
      const f = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(async (_u, init) =>
          init?.method === "PUT"
            ? json({ date: TODAY, status: "incomplete", value: 2, note: "Fajr,Asr" })
            : json([namaz(1, "Fajr")]),
        );
      renderPage();
      await userEvent.click(await screen.findByRole("checkbox", { name: "Namaz: Asr" }));
      await waitFor(() => {
        const put = f.mock.calls.find(([, i]) => i?.method === "PUT")!;
        expect(JSON.parse(String(put[1]!.body))).toEqual({ value: 2, note: "Fajr,Asr" });
      });
    });

    it("unticking a prayer leaves the rest, and unticking the last one removes the check-in", async () => {
      const f = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(async (_u, init) =>
          init?.method === "PUT"
            ? json({ date: TODAY, status: "incomplete", value: 1, note: "Fajr" })
            : init?.method === "DELETE"
              ? json({ date: TODAY })
              : json([namaz(2, "Fajr,Asr")]),
        );
      renderPage();
      await userEvent.click(await screen.findByRole("checkbox", { name: "Namaz: Asr" }));
      await waitFor(() => {
        const put = f.mock.calls.find(([, i]) => i?.method === "PUT")!;
        expect(JSON.parse(String(put[1]!.body))).toEqual({ value: 1, note: "Fajr" });
      });
    });

    it("removes the check-in when the only done prayer is unticked", async () => {
      const f = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(async (_u, init) =>
          init?.method === "DELETE" ? json({ date: TODAY }) : json([namaz(1, "Maghrib")]),
        );
      renderPage();
      await userEvent.click(await screen.findByRole("checkbox", { name: "Namaz: Maghrib" }));
      await waitFor(() => expect(f.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(true));
    });
  });

  it("treats a goal of 1 as a single checkbox", async () => {
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_u, init) =>
        init?.method === "PUT"
          ? json({ date: TODAY, status: "completed", value: 1, note: null })
          : json([habit({ title: "Walk", trackingType: "quantity", targetValue: 1 })]),
      );
    renderPage();
    await userEvent.click(await screen.findByRole("checkbox", { name: "Walk" }));
    await waitFor(() => {
      const put = f.mock.calls.find(([, i]) => i?.method === "PUT")!;
      expect(JSON.parse(String(put[1]!.body))).toEqual({ value: 1 });
    });
  });

  it("keeps a counter for big goals: shows progress, adds one per tap, and removing the last count deletes", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) =>
      init?.method === "PUT"
        ? json({ date: TODAY, status: "incomplete", value: 3, note: null })
        : init?.method === "DELETE"
          ? json({ date: TODAY })
          : json([
              habit({
                title: "Pages",
                trackingType: "quantity",
                targetValue: 30,
                unit: "pages",
                todayLog: { date: TODAY, status: "incomplete", value: 2, note: null },
              }),
              habit({
                id: "22222222-2222-4222-8222-222222222222",
                title: "Stretch",
                trackingType: "quantity",
                targetValue: 40,
                todayLog: { date: TODAY, status: "incomplete", value: 1, note: null },
              }),
            ]),
    );
    renderPage();
    expect(await screen.findByText(/2 \/ 30/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add one to Pages" }));
    await waitFor(() => {
      const put = f.mock.calls.find(([, i]) => i?.method === "PUT")!;
      expect(JSON.parse(String(put[1]!.body))).toEqual({ value: 3 });
    });
    await userEvent.click(screen.getByRole("button", { name: "Remove one from Stretch" }));
    await waitFor(() => expect(f.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(true));
  });

  it("counts a habit as done for the day only when it reaches its goal", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json([
        sets(1),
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
    expect(await screen.findByText("1 of 2 done today")).toBeInTheDocument();
  });

  it("does not offer a check-in on an unscheduled day, and says so", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json([habit({ todayScheduled: false })]));
    renderPage();
    expect(await screen.findByText("Not scheduled today")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Read" })).not.toBeInTheDocument();
  });

  describe("week strip", () => {
    const withWeek = (status: "completed" | null, over: Partial<HabitDto> = {}) =>
      habit({
        recent: Array.from({ length: 7 }, (_, i) => ({
          date: `2026-11-${21 + i}`,
          scheduled: true,
          status: i === 5 ? status : null, // 26 Nov
        })),
        ...over,
      });

    it("shows all seven days with weekday letters, today last", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(json([withWeek(null)]));
      renderPage();
      const strip = await screen.findByRole("list", { name: "Read: last 7 days" });
      expect(within(strip).getAllByRole("listitem")).toHaveLength(7);
      expect(strip).toHaveTextContent("2026-11-27: to do");
    });

    it("lets you mark a missed past day done by tapping it", async () => {
      const f = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(async (_u, init) =>
          init?.method === "PUT"
            ? json({ date: "2026-11-26", status: "completed", value: null, note: null })
            : json([withWeek(null)]),
        );
      renderPage();
      await userEvent.click(await screen.findByRole("button", { name: /Mark done: Read on 2026-11-26/ }));
      await waitFor(() => {
        const put = f.mock.calls.find(([, i]) => i?.method === "PUT")!;
        expect(String(put[0])).toContain("/logs/2026-11-26");
        expect(JSON.parse(String(put[1]!.body))).toEqual({ status: "completed" });
      });
    });

    it("lets you undo a done past day, and never makes today a second control", async () => {
      const f = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(async (_u, init) =>
          init?.method === "DELETE" ? json({ date: "2026-11-26" }) : json([withWeek("completed")]),
        );
      renderPage();
      await userEvent.click(await screen.findByRole("button", { name: /Undo: Read on 2026-11-26/ }));
      await waitFor(() => {
        const del = f.mock.calls.find(([, i]) => i?.method === "DELETE")!;
        expect(String(del[0])).toContain("/logs/2026-11-26");
      });
      expect(screen.queryByRole("button", { name: /Read on 2026-11-27/ })).not.toBeInTheDocument();
    });

    it("leaves past days of a minutes habit read-only, since a tap can't know the minutes", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        json([withWeek(null, { title: "Run", trackingType: "duration", targetValue: 20 })]),
      );
      renderPage();
      await screen.findByRole("list", { name: "Run: last 7 days" });
      expect(screen.queryByRole("button", { name: /Run on 2026-11-2/ })).not.toBeInTheDocument();
    });
  });

  it("sums the week across habits in the summary", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json([
        habit({
          recent: Array.from({ length: 7 }, (_, i) => ({
            date: `2026-11-${21 + i}`,
            scheduled: true,
            status: i < 3 ? ("completed" as const) : null,
          })),
        }),
      ]),
    );
    renderPage();
    // 3 done of 6 past days; today (not done yet) isn't counted against you.
    expect(await screen.findByText("This week: 3 of 6 check-ins (50%)")).toBeInTheDocument();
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
