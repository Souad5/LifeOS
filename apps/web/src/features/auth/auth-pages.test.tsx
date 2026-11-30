import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { Field, Input, PasswordInput } from "@/components/ui/field";
import { LoginPage } from "./auth-pages";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const renderLogin = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("Field", () => {
  it("links label, hint and error to the control for assistive tech", () => {
    render(
      <Field label="Email" error="Enter a valid email">
        {(p) => <Input {...p} />}
      </Field>,
    );
    const input = screen.getByLabelText("Email");
    expect(input).toHaveAttribute("aria-invalid", "true");
    const err = screen.getByRole("alert");
    expect(err).toHaveTextContent("Enter a valid email");
    expect(input.getAttribute("aria-describedby")).toContain(err.id);
  });
});

describe("PasswordInput", () => {
  it("hides the password by default and toggles visibility with an accessible button", async () => {
    render(<Field label="Password">{(p) => <PasswordInput {...p} defaultValue="secret-value" />}</Field>);
    const input = screen.getByLabelText("Password");
    expect(input).toHaveAttribute("type", "password");
    const toggle = screen.getByRole("button", { name: "Show password" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(toggle);
    expect(input).toHaveAttribute("type", "text");
    expect(input).toHaveValue("secret-value");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(input).toHaveAttribute("type", "password");
  });
});

describe("LoginPage remember email", () => {
  const ok = () => new Response(JSON.stringify({ data: { authenticated: true } }), { status: 200 });

  it("saves only the email when 'Remember my email' is checked, and prefills it next time", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok());
    const first = renderLogin();
    await userEvent.type(screen.getByLabelText("Email"), "me@example.test");
    await userEvent.type(screen.getByLabelText("Password"), "super-secret-password");
    await userEvent.click(screen.getByLabelText("Remember my email"));
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(localStorage.getItem("lifeos:remembered-email")).toBe("me@example.test"));
    // The password is never written to any web storage.
    const all = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
    expect(all).not.toContain("super-secret-password");
    first.unmount();

    renderLogin();
    expect(screen.getByLabelText("Email")).toHaveValue("me@example.test");
    expect(screen.getByLabelText("Remember my email")).toBeChecked();
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });

  it("forgets the email when the box is unchecked on the next sign-in", async () => {
    localStorage.setItem("lifeos:remembered-email", "me@example.test");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(ok());
    renderLogin();
    await userEvent.type(screen.getByLabelText("Password"), "super-secret-password");
    await userEvent.click(screen.getByLabelText("Remember my email"));
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(localStorage.getItem("lifeos:remembered-email")).toBeNull());
  });

  it("does not save anything when the sign-in fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED", message: "Nope", requestId: "r" } }), {
        status: 401,
      }),
    );
    renderLogin();
    await userEvent.type(screen.getByLabelText("Email"), "me@example.test");
    await userEvent.type(screen.getByLabelText("Password"), "wrong-password-1");
    await userEvent.click(screen.getByLabelText("Remember my email"));
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Nope")).toBeInTheDocument();
    expect(localStorage.getItem("lifeos:remembered-email")).toBeNull();
  });
});

describe("LoginPage", () => {
  it("shows inline validation errors and does not call the server", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    renderLogin();
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findAllByRole("alert")).not.toHaveLength(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows validation errors immediately while typing, before any submit", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    renderLogin();
    await userEvent.type(screen.getByLabelText("Email"), "not-an-email");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByLabelText("Email"));
    await userEvent.type(screen.getByLabelText("Email"), "me@example.test");
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("keeps what the user typed and shows the server message when sign-in fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: "UNAUTHENTICATED", message: "Incorrect email or password", requestId: "r" },
        }),
        { status: 401 },
      ),
    );
    renderLogin();
    await userEvent.type(screen.getByLabelText("Email"), "me@example.test");
    await userEvent.type(screen.getByLabelText("Password"), "wrong-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Incorrect email or password")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled());
    expect(screen.getByLabelText("Email")).toHaveValue("me@example.test");
    expect(screen.getByLabelText("Password")).toHaveValue("wrong-password");
  });
});
