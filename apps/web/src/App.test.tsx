import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { createQueryClient } from "@/lib/query-client";
import { ErrorBoundary } from "@/components/shared/error-boundary";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
const authed = {
  authenticated: true,
  csrfToken: "csrf",
  user: { id: "u1", email: "me@example.test", displayName: "Me" },
  preferences: {
    timezone: "Asia/Dhaka",
    currency: "BDT",
    weekStartsOn: 6,
    weekendDays: [5, 6],
    dateFormat: "dd MMM yyyy",
    timeFormat: "H12",
    theme: "LIGHT",
  },
};

function mockApi(session: unknown) {
  let current = session;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/auth/sessions")) return json([]);
    if (url.includes("/auth/session")) return json(current);
    if (url.includes("/auth/login")) {
      current = authed;
      return json({ ok: true });
    }
    if (url.includes("/auth/logout")) {
      current = { authenticated: false, setupRequired: false };
      return json({ ok: true });
    }
    if (url.includes("/calendar")) return json({ range: {}, events: [], tasks: [] });
    if (url.includes("/finance/summary"))
      return json({
        transactionCount: 0,
        incomeMinor: 0,
        expensesMinor: 0,
        netCashFlowMinor: 0, borrowedMinor: 0, debtRepaidMinor: 0, debtReceivedMinor: 0,
        budgets: [],
        budgetedMinor: 0,
        unbudgetedSpendMinor: 0,
        expensesByCategory: [],
        accounts: [],
        assetsMinor: 0,
        receivablesMinor: 0,
        liabilitiesMinor: 0,
        netWorthMinor: 0,
      });
    if (url.includes("/finance/transactions")) return json({ items: [], nextCursor: null });
    if (/\/finance\/(accounts|categories|recurring|debts)/.test(url)) return json([]);
    if (url.includes("/habits")) return json([]);
    if (url.includes("/goals")) return json({ items: [], nextCursor: null });
    if (url.includes("/tasks") || url.includes("/projects")) return json({ items: [], nextCursor: null });
    return json({});
  });
}

const Where = () => <p data-testid="where">{useLocation().pathname}</p>;
const renderAt = (path: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Where />
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const where = () => screen.getByTestId("where").textContent;

describe("route protection", () => {
  it("redirects a signed-out visitor from a private page to /login", async () => {
    mockApi({ authenticated: false, setupRequired: false });
    renderAt("/tasks");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(where()).toBe("/login");
  });

  it("redirects every unknown address to /login when signed out (no 404 leak)", async () => {
    mockApi({ authenticated: false, setupRequired: false });
    renderAt("/does/not/exist");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(where()).toBe("/login");
  });

  it("sends visitors to /setup while no owner exists", async () => {
    mockApi({ authenticated: false, setupRequired: true });
    renderAt("/tasks");
    expect(await screen.findByRole("heading", { name: "Set up Sk-Life" })).toBeInTheDocument();
    expect(where()).toBe("/setup");
  });

  it("returns to the page you wanted after signing in", async () => {
    mockApi({ authenticated: false, setupRequired: false });
    renderAt("/projects");
    await userEvent.type(await screen.findByLabelText("Email"), "me@example.test");
    await userEvent.type(screen.getByLabelText("Password"), "correct horse battery");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: "Projects" })).toBeInTheDocument();
    expect(where()).toBe("/projects");
  });

  it("moves a signed-in user away from /login to the dashboard", async () => {
    mockApi(authed);
    renderAt("/login");
    expect(await screen.findByRole("heading", { name: "Hello, Me" })).toBeInTheDocument();
    expect(where()).toBe("/dashboard");
  });
});

describe("expired session", () => {
  it("sends you to /login when an API call returns 401 mid-session", async () => {
    let signedIn = true;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/auth/session"))
        return json(signedIn ? authed : { authenticated: false, setupRequired: false });
      signedIn = false; // the server session expires before the tasks request
      return new Response(
        JSON.stringify({
          error: { code: "UNAUTHENTICATED", message: "Authentication required", requestId: "r" },
        }),
        { status: 401 },
      );
    });
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={["/tasks"]}>
          <Where />
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(where()).toBe("/login");
  });
});

describe("error pages", () => {
  it("shows a not-found page with a way back for a signed-in user", async () => {
    mockApi(authed);
    renderAt("/nope");
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByText("404")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Go to Dashboard" }));
    expect(await screen.findByRole("heading", { name: "Hello, Me" }, { timeout: 4000 })).toBeInTheDocument();
  }, 15_000); // loads two lazy pages; slow when the whole suite runs in parallel

  it("catches a crashing component, shows an error page, and can recover", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let boom = true;
    function Bomb() {
      if (boom) throw new Error("kaboom");
      return <p>All good</p>;
    }
    render(
      <MemoryRouter>
        <ErrorBoundary>
          <Bomb />
        </ErrorBoundary>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "Something went wrong" })).toBeInTheDocument();
    expect(screen.queryByText("kaboom")).not.toBeInTheDocument(); // internals are never shown
    boom = false;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByText("All good")).toBeInTheDocument());
  });
});

describe("sidebar", () => {
  it("lists only built sections, and every one is reachable", async () => {
    mockApi(authed);
    renderAt("/dashboard");
    const side = await screen.findByRole("navigation", { name: "Main" });
    for (const name of [
      "Dashboard",
      "Today & Calendar",
      "Tasks & Projects",
      "Goals & Milestones",
      "Habits",
      "Finance",
      "Analytics & Reports",
      "Settings",
    ]) {
      expect(within(side).getByRole("link", { name: new RegExp(name) })).toBeInTheDocument();
    }
    expect(within(side).queryByText("Soon")).not.toBeInTheDocument();
  });

  it("Tasks & Projects pages are linked by tabs", async () => {
    mockApi(authed);
    renderAt("/projects");
    const tabs = await screen.findByRole("navigation", { name: "Tasks and projects" });
    expect(within(tabs).getByRole("link", { name: "Tasks" })).toHaveAttribute("href", "/tasks");
    expect(within(tabs).getByRole("link", { name: "Projects" })).toHaveAttribute("aria-current", "page");
  });
});

describe("finance", () => {
  it("opens on Transactions, with that tab selected, and Overview has its own address", async () => {
    mockApi(authed);
    renderAt("/finance");
    // Looked up fresh each time: the page settles a moment after the redirect.
    const tab = async (name: string) =>
      within(await screen.findByRole("navigation", { name: "Finance sections" })).findByRole("link", {
        name,
      });
    await waitFor(() => expect(where()).toBe("/finance/transactions"));
    await waitFor(async () => expect(await tab("Transactions")).toHaveAttribute("aria-current", "page"));
    await userEvent.click(await tab("Overview"));
    await waitFor(() => expect(where()).toBe("/finance/overview"));
    await waitFor(async () => expect(await tab("Overview")).toHaveAttribute("aria-current", "page"));
  });
});

describe("phone tab bar", () => {
  it("has Home, Calendar, Tasks, Finance and More, linking to the right pages", async () => {
    mockApi(authed);
    renderAt("/finance");
    const tabs = await screen.findByRole("navigation", { name: "Tabs" });
    const hrefs = Object.fromEntries(
      within(tabs)
        .getAllByRole("link")
        .map((a) => [a.textContent, a.getAttribute("href")]),
    );
    expect(hrefs).toEqual({
      Home: "/dashboard",
      Calendar: "/calendar",
      Tasks: "/tasks",
      Finance: "/finance",
    });
    expect(within(tabs).getByRole("button", { name: "More" })).toBeInTheDocument();
  });

  it("marks the current tab, and marks More when you're on a page that isn't a tab", async () => {
    mockApi(authed);
    const first = renderAt("/tasks");
    let tabs = await screen.findByRole("navigation", { name: "Tabs" });
    expect(within(tabs).getByRole("link", { name: "Tasks" })).toHaveAttribute("aria-current", "page");
    expect(within(tabs).getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
    expect(within(tabs).getByRole("button", { name: "More" })).toHaveAttribute("data-active", "false");
    first.unmount();
    renderAt("/habits");
    tabs = await screen.findByRole("navigation", { name: "Tabs" });
    expect(within(tabs).getByRole("button", { name: "More" })).toHaveAttribute("data-active", "true");
  });

  it("More opens the full menu so every section stays reachable on a phone", async () => {
    const originalWidth = window.innerWidth;
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
    window.matchMedia = ((q: string) => ({
      matches: true,
      media: q,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
      onchange: null,
    })) as typeof window.matchMedia;
    try {
      mockApi(authed);
      renderAt("/tasks");
      const tabs = await screen.findByRole("navigation", { name: "Tabs" });
      await userEvent.click(within(tabs).getByRole("button", { name: "More" }));
      const menu = await screen.findByRole("dialog");
      expect(within(menu).getByRole("link", { name: "Habits" })).toBeInTheDocument();
      expect(within(menu).getByRole("link", { name: /Goals & Milestones/ })).toBeInTheDocument();
    } finally {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: originalWidth });
      window.matchMedia = originalMatchMedia;
    }
  });
});

describe("navbar and sidebar", () => {
  const calls = () =>
    (globalThis.fetch as unknown as { mock: { calls: [string, RequestInit?][] } }).mock.calls;

  it("shows a top navbar with the current page title next to the sidebar navigation", async () => {
    mockApi(authed);
    renderAt("/projects");
    const banner = (await screen.findAllByRole("banner"))[0]!;
    expect(within(banner).getByText("Tasks & Projects")).toBeInTheDocument();
    const side = screen.getByRole("navigation", { name: "Main" });
    const link = within(side).getByRole("link", { name: "Tasks & Projects" });
    expect(link).toHaveAttribute("href", "/tasks");
    expect(link).toHaveAttribute("data-active", "true"); // /projects belongs to this item
  });

  it("each sidebar group is a named group holding its own routes, in order", async () => {
    mockApi(authed);
    renderAt("/tasks");
    await screen.findByRole("navigation", { name: "Main" });
    const expected: Record<string, string[]> = {
      Overview: ["Dashboard"],
      Plan: ["Today & Calendar", "Tasks & Projects", "Goals & Milestones", "Habits", "Office attendance", "Travel map"],
      Money: ["Finance"],
      Insights: ["Analytics & Reports"],
      Preferences: ["Settings"],
    };
    for (const [group, labels] of Object.entries(expected)) {
      const g = screen.getByRole("group", { name: group });
      const links = within(g)
        .getAllByRole("link")
        .map((a) => a.textContent!.replace(/Soon$/, "").trim());
      expect(links).toEqual(labels);
    }
  });

  it("sidebar has a brand header, grouped sections, and a user card", async () => {
    mockApi(authed);
    renderAt("/tasks");
    const side = (await screen.findByRole("navigation", { name: "Main" })).closest(
      '[data-slot="sidebar"]',
    ) as HTMLElement;
    expect(within(side).getByText("Sk-Life")).toBeInTheDocument();
    expect(within(side).getByText("Plan")).toBeInTheDocument();
    expect(within(side).getByText("Preferences")).toBeInTheDocument();
    expect(within(side).getByText("me@example.test")).toBeInTheDocument();
  });

  it("sidebar collapses to icons with the toggle and expands again; links stay reachable by name", async () => {
    mockApi(authed);
    renderAt("/tasks");
    const toggle = (await screen.findAllByRole("button", { name: "Toggle Sidebar" }))[0]!; // header trigger (the rail is a second, mouse-only handle)
    const root = () => document.querySelector('[data-slot="sidebar"]') as HTMLElement;
    expect(root()).toHaveAttribute("data-state", "expanded");
    await userEvent.click(toggle);
    expect(root()).toHaveAttribute("data-state", "collapsed");
    expect(
      within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", {
        name: "Tasks & Projects",
      }),
    ).toBeInTheDocument();
    await userEvent.click(toggle);
    expect(root()).toHaveAttribute("data-state", "expanded");
  });

  it("user menu shows the account, links to Settings, and signs out", async () => {
    mockApi(authed);
    renderAt("/tasks");
    await userEvent.click(await screen.findByRole("button", { name: /account menu/i }));
    expect(within(await screen.findByRole("menu")).getByText("me@example.test")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Settings" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    await waitFor(() =>
      expect(calls().some(([u, i]) => u.includes("/auth/logout") && i?.method === "POST")).toBe(true),
    );
    // ...and you actually land on the sign-in page, not the signed-in app.
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(where()).toBe("/login");
  });

  it("settings is split into tabs, each with its own address", async () => {
    mockApi(authed);
    renderAt("/settings");
    const tabs = await screen.findByRole("navigation", { name: "Settings sections" });
    expect(within(tabs).getByRole("link", { name: "Profile" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: /Download full backup/ })).not.toBeInTheDocument();
    await userEvent.click(within(tabs).getByRole("link", { name: "Your data" }));
    expect(await screen.findByRole("link", { name: /Download full backup/ })).toBeInTheDocument();
    expect(where()).toBe("/settings/data");
    await userEvent.click(within(tabs).getByRole("link", { name: "Security" }));
    expect(await screen.findByText("Active sessions")).toBeInTheDocument();
    expect(where()).toBe("/settings/security");
  });

  it("the New menu lists what you can add, and 'New task' opens the task form from any page", async () => {
    mockApi(authed);
    renderAt("/settings");
    await userEvent.click(await screen.findByRole("button", { name: "Quick add" }));
    const menu = await screen.findByRole("menu");
    for (const name of ["New task", "New event", "New habit", "Add transaction", "New goal"])
      expect(within(menu).getByRole("menuitem", { name })).toBeInTheDocument();
    await userEvent.click(within(menu).getByRole("menuitem", { name: "New task" }));
    expect(await screen.findByRole("dialog", { name: "New task" })).toBeInTheDocument();
    expect(where()).toBe("/tasks"); // the ?new=1 flag is removed once the form is open
  });

  it.each([
    ["New habit", "New habit", "/habits"],
    ["New goal", "New goal", "/goals"],
    ["New event", "New event", "/calendar"],
  ])("the New menu's '%s' opens its form on the right page", async (item, dialog, path) => {
    mockApi(authed);
    renderAt("/settings");
    await userEvent.click(await screen.findByRole("button", { name: "Quick add" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: item }));
    expect(await screen.findByRole("dialog", { name: dialog })).toBeInTheDocument();
    expect(where().startsWith(path)).toBe(true);
    expect(where()).not.toContain("new=1");
  });

  it("changes the theme instantly, without a spinner, while the save is still in flight", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("/settings") && init?.method === "PATCH") {
        await gate; // the server is slow
        return json({});
      }
      if (url.includes("/auth/sessions")) return json([]);
      if (url.includes("/auth/session")) return json(authed);
      if (url.includes("/calendar")) return json({ range: {}, events: [], tasks: [] });
      if (url.includes("/finance/summary"))
        return json({
          transactionCount: 0,
          incomeMinor: 0,
          expensesMinor: 0,
          netCashFlowMinor: 0, borrowedMinor: 0, debtRepaidMinor: 0, debtReceivedMinor: 0,
          budgets: [],
          budgetedMinor: 0,
          unbudgetedSpendMinor: 0,
          expensesByCategory: [],
          accounts: [],
          assetsMinor: 0,
          receivablesMinor: 0,
          liabilitiesMinor: 0,
          netWorthMinor: 0,
        });
      if (url.includes("/habits")) return json([]);
      return json({ items: [], nextCursor: null });
    });
    renderAt("/tasks");
    const toggle = await screen.findByRole("button", { name: "Switch to dark theme" });
    await userEvent.click(toggle);
    expect(document.documentElement.dataset.theme).toBe("dark"); // applied before the server answered
    const after = screen.getByRole("button", { name: "Switch to light theme" });
    expect(after).not.toBeDisabled();
    expect(after).not.toHaveAttribute("aria-busy");
    release();
  });

  it("puts the theme back and says so if saving it fails", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("/settings") && init?.method === "PATCH") {
        return new Response(
          JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "Down", requestId: "r" } }),
          { status: 500 },
        );
      }
      if (url.includes("/auth/sessions")) return json([]);
      if (url.includes("/auth/session")) return json(authed);
      if (url.includes("/calendar")) return json({ range: {}, events: [], tasks: [] });
      if (url.includes("/finance/summary"))
        return json({
          transactionCount: 0,
          incomeMinor: 0,
          expensesMinor: 0,
          netCashFlowMinor: 0, borrowedMinor: 0, debtRepaidMinor: 0, debtReceivedMinor: 0,
          budgets: [],
          budgetedMinor: 0,
          unbudgetedSpendMinor: 0,
          expensesByCategory: [],
          accounts: [],
          assetsMinor: 0,
          receivablesMinor: 0,
          liabilitiesMinor: 0,
          netWorthMinor: 0,
        });
      if (url.includes("/habits")) return json([]);
      return json({ items: [], nextCursor: null });
    });
    renderAt("/tasks");
    await userEvent.click(await screen.findByRole("button", { name: "Switch to dark theme" }));
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("light"));
    expect(await screen.findByRole("button", { name: "Switch to dark theme" })).toBeInTheDocument();
  });

  it("theme toggle switches to dark through the settings API", async () => {
    mockApi(authed);
    renderAt("/tasks");
    await userEvent.click(await screen.findByRole("button", { name: "Switch to dark theme" }));
    await waitFor(() => {
      const patch = calls().find(([u, i]) => u.includes("/settings") && i?.method === "PATCH");
      expect(patch && JSON.parse(String(patch[1]!.body))).toEqual({ theme: "DARK" });
    });
  });
});
