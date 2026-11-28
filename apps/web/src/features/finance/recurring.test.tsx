import type { AccountDto, RecurringDto } from "@lifeos/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecurringPage } from "./recurring-page";
import { AMOUNT_ERROR } from "./shared";

afterEach(() => vi.restoreAllMocks());
const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });

const CASH: AccountDto = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  name: "Cash",
  type: "cash",
  currency: "BDT",
  openingBalanceMinor: 0,
  balanceMinor: 0,
  archived: false,
};
const rent = (over: Partial<RecurringDto> = {}): RecurringDto => ({
  id: "11111111-1111-4111-8111-111111111111",
  type: "expense",
  accountId: CASH.id,
  categoryId: null,
  amountMinor: 1500000,
  description: "House rent",
  dayOfMonth: 5,
  nextDue: "2026-12-05",
  active: true,
  due: true,
  ...over,
});

function mock(items: RecurringDto[], onPost?: (url: string, body: unknown) => Response) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (init?.method === "POST" || init?.method === "PATCH" || init?.method === "DELETE")
      return onPost ? onPost(url, init.body ? JSON.parse(String(init.body)) : null) : json({});
    if (url.includes("/finance/recurring")) return json(items);
    if (url.includes("/finance/accounts")) return json([CASH]);
    if (url.includes("/finance/categories")) return json([]);
    return json({});
  });
}
const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <RecurringPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("RecurringPage", () => {
  it("shows an empty state with a way to add", async () => {
    mock([]);
    renderPage();
    expect(await screen.findByText("No monthly items yet")).toBeInTheDocument();
  });

  it("lists what is due now with the due date, and what is upcoming separately", async () => {
    mock([
      rent(),
      rent({
        id: "22222222-2222-4222-8222-222222222222",
        description: "Internet",
        dayOfMonth: 10,
        due: false,
        nextDue: "2099-01-10",
      }),
    ]);
    renderPage();
    const due = await screen.findByRole("region", { name: "Due now" });
    expect(within(due).getByText("House rent")).toBeInTheDocument();
    expect(within(due).getByText(/due 5 Dec 2026/)).toBeInTheDocument();
    const up = screen.getByRole("region", { name: "Upcoming" });
    expect(within(up).getByText("Internet")).toBeInTheDocument();
    expect(within(up).getByText(/every 10th/)).toBeInTheDocument();
  });

  it("records the template amount for the due date, and a changed amount as an override", async () => {
    const f = mock([rent()], () => json({ transaction: {}, recurring: rent() }));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Record expense" }));
    await waitFor(() => {
      const post = f.mock.calls.find(([u]) => String(u).endsWith("/post"))!;
      expect(JSON.parse(String(post[1]!.body))).toEqual({ dueDate: "2026-12-05" });
    });
    const amount = screen.getByLabelText("House rent amount (৳)");
    await userEvent.clear(amount);
    await userEvent.type(amount, "14,200.50");
    await userEvent.click(screen.getByRole("button", { name: "Record expense" }));
    await waitFor(() => {
      const posts = f.mock.calls.filter(([u]) => String(u).endsWith("/post"));
      expect(JSON.parse(String(posts[1]![1]!.body))).toEqual({ dueDate: "2026-12-05", amountMinor: 1420050 });
    });
  });

  it("rejects an unreadable amount and sends nothing", async () => {
    const f = mock([rent()]);
    renderPage();
    const amount = await screen.findByLabelText("House rent amount (৳)");
    await userEvent.clear(amount);
    await userEvent.type(amount, "abc");
    await userEvent.click(screen.getByRole("button", { name: "Record expense" }));
    expect(f.mock.calls.some(([u]) => String(u).endsWith("/post"))).toBe(false);
    expect(await screen.findByText(AMOUNT_ERROR)).toBeInTheDocument();
  });

  it("skips this month's item", async () => {
    const f = mock([rent()], () => json(rent({ nextDue: "2027-01-05" })));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /Skip House rent for 5 Dec 2026/ }));
    await waitFor(() => {
      const post = f.mock.calls.find(([u]) => String(u).endsWith("/skip"))!;
      expect(JSON.parse(String(post[1]!.body))).toEqual({ dueDate: "2026-12-05" });
    });
  });
});
