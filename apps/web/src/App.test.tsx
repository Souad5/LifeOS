import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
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
    dateFormat: "dd MMM yyyy",
    timeFormat: "H12",
    theme: "LIGHT",
  },
};

function mockApi(session: unknown) {
  let current = session;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/auth/session")) return json(current);
    if (url.includes("/auth/login")) {
      current = authed;
      return json({ ok: true });
    }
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
    expect(await screen.findByRole("heading", { name: "Set up LifeOS" })).toBeInTheDocument();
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

  it("moves a signed-in user away from /login to the tasks page", async () => {
    mockApi(authed);
    renderAt("/login");
    expect(await screen.findByRole("heading", { name: "Tasks" })).toBeInTheDocument();
    expect(where()).toBe("/tasks");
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
    await userEvent.click(screen.getByRole("link", { name: "Go to Tasks" }));
    expect(await screen.findByRole("heading", { name: "Tasks" })).toBeInTheDocument();
  });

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
