import type {
  AccountDto,
  BudgetLineDto,
  DebtDto,
  FinanceCategoryDto,
  FinanceSummaryDto,
  SavingsGoalDto,
  TransactionDto,
} from "@lifeos/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountsPage } from "./accounts-page";
import { BudgetsPage } from "./budgets-page";
import { DebtsPage } from "./debts-page";
import { OverviewPage } from "./overview-page";
import { SavingsPage } from "./savings-page";
import { TransactionsPage } from "./transactions-page";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
const err = (code: string, message: string, status: number, fields?: Record<string, string>) =>
  new Response(JSON.stringify({ error: { code, message, fields, requestId: "r" } }), { status });

const CASH: AccountDto = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  name: "Cash",
  type: "cash",
  currency: "BDT",
  openingBalanceMinor: 0,
  balanceMinor: 125050,
  archived: false,
};
const BKASH: AccountDto = {
  ...CASH,
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  name: "bKash",
  type: "mobile_wallet",
  balanceMinor: 5000,
};
const FOOD: FinanceCategoryDto = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  name: "Food",
  kind: "expense",
};

const summary = (over: Partial<FinanceSummaryDto> = {}): FinanceSummaryDto => ({
  month: "2026-11",
  period: { start: "2026-10-31T18:00:00.000Z", end: "2026-11-30T18:00:00.000Z", timezone: "Asia/Dhaka" },
  currency: "BDT",
  transactionCount: 4,
  incomeMinor: 5000000,
  expensesMinor: 130000,
  netCashFlowMinor: 4870000, borrowedMinor: 0, debtRepaidMinor: 0, debtReceivedMinor: 0,
  expensesByCategory: [{ categoryId: FOOD.id, amountMinor: 100000 }],
  budgets: [],
  budgetedMinor: 0,
  unbudgetedSpendMinor: 130000,
  accounts: [{ id: CASH.id, name: "Cash", balanceMinor: 125050 }],
  assetsMinor: 125050,
  receivablesMinor: 0,
  liabilitiesMinor: 0,
  netWorthMinor: 125050,
  ...over,
});

function route(handlers: Record<string, (init?: RequestInit) => Response>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const key = Object.keys(handlers).find(
      (k) => url.includes(k) && (init?.method ?? "GET") === (k.startsWith("POST ") ? "POST" : "GET"),
    );
    for (const [k, h] of Object.entries(handlers)) {
      const [method, path] = k.includes(" ") ? k.split(" ") : ["GET", k];
      if ((init?.method ?? "GET") === method && url.includes(path!)) return h(init);
    }
    void key;
    return json([]);
  });
}

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/finance"]}>
        <Routes>
          <Route path="/finance" element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

const pick = async (dialog: HTMLElement, label: string, option: string | RegExp) => {
  await userEvent.click(within(dialog).getByRole("combobox", { name: label }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
};

describe("OverviewPage: monthly or all time", () => {
  it("can show every month together, without the monthly budgets, and go back to this month", async () => {
    const f = route({
      "/finance/summary": () =>
        json(
          summary({
            incomeMinor: 100000,
            expensesMinor: 50000,
            netCashFlowMinor: 50000, borrowedMinor: 0, debtRepaidMinor: 0, debtReceivedMinor: 0,
            transactionCount: 3,
          }),
        ),
    });
    wrap(<OverviewPage />);
    expect(await screen.findByRole("region", { name: "Budgets" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show all time" }));
    await waitFor(() =>
      expect(f.mock.calls.some(([u]) => String(u).includes("/finance/summary?month=all"))).toBe(true),
    );
    expect(await screen.findByText("All time")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Budgets" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Back to this month" }));
    expect(await screen.findByRole("button", { name: "Previous month" })).toBeInTheDocument();
  });
});

describe("OverviewPage", () => {
  it("shows income, expenses, net cash flow and net worth in taka from the API's paisa", async () => {
    route({ "/finance/summary": () => json(summary()) });
    wrap(<OverviewPage />);
    expect(await screen.findByText("৳50,000.00")).toBeInTheDocument();
    expect(screen.getAllByText("৳1,300.00").length).toBeGreaterThan(0);
    expect(screen.getByText("৳48,700.00")).toBeInTheDocument();
    expect(screen.getAllByText("৳1,250.50").length).toBeGreaterThan(0); // net worth and the Cash account
  });

  it("explains zero income when money was spent, so an opening balance isn't mistaken for salary", async () => {
    route({
      "/finance/summary": () =>
        json(
          summary({ incomeMinor: 0, expensesMinor: 104800, netCashFlowMinor: -104800, borrowedMinor: 0, debtRepaidMinor: 0, debtReceivedMinor: 0, transactionCount: 3 }),
        ),
    });
    wrap(<OverviewPage />);
    expect(await screen.findByText(/No income recorded this month/)).toBeInTheDocument();
    expect(screen.getByText(/opening balance is not counted as income/)).toBeInTheDocument();
  });

  it("says nothing was recorded instead of showing zeros for an empty month", async () => {
    route({
      "/finance/summary": () =>
        json(
          summary({
            transactionCount: 0,
            incomeMinor: 0,
            expensesMinor: 0,
            netCashFlowMinor: 0, borrowedMinor: 0, debtRepaidMinor: 0, debtReceivedMinor: 0,
            expensesByCategory: [],
            unbudgetedSpendMinor: 0,
          }),
        ),
    });
    wrap(<OverviewPage />);
    expect(await screen.findByText("No transactions recorded this month")).toBeInTheDocument();
    expect(screen.queryByText("৳0.00")).not.toBeInTheDocument();
  });

  it("shows budget progress with text states: ok, near limit and over budget with the overspend", async () => {
    const line = (spent: number, state: "ok" | "warning" | "over", id: string) => ({
      categoryId: id,
      limitMinor: 10000,
      spentMinor: spent,
      remainingMinor: 10000 - spent,
      percentUsed: spent / 10000,
      repeats: false,
      fromMonth: "2026-11",
      state,
    });
    route({
      "/finance/summary": () =>
        json(
          summary({
            budgets: [line(2000, "ok", FOOD.id), line(8500, "warning", "d1"), line(10500, "over", "d2")],
          }),
        ),
      "/finance/categories": () =>
        json([FOOD, { id: "d1", name: "Fun", kind: "expense" }, { id: "d2", name: "Rent", kind: "expense" }]),
    });
    wrap(<OverviewPage />);
    expect(await screen.findByText("Over budget by ৳5.00")).toBeInTheDocument();
    expect(screen.getByText("Near limit")).toBeInTheDocument();
    expect(screen.getByText("৳80.00 left")).toBeInTheDocument();
  });

  it("says 'At limit' (not 'Over budget by ৳0.00') when spending exactly matches the budget", async () => {
    route({
      "/finance/summary": () =>
        json(
          summary({
            budgets: [
              {
                categoryId: FOOD.id,
                limitMinor: 10000,
                spentMinor: 10000,
                remainingMinor: 0,
                percentUsed: 1,
                repeats: false,
                fromMonth: "2026-11",
                state: "over",
              },
            ],
          }),
        ),
      "/finance/categories": () => json([FOOD]),
    });
    wrap(<OverviewPage />);
    expect(await screen.findByText("At limit")).toBeInTheDocument();
    expect(screen.queryByText(/Over budget by/)).not.toBeInTheDocument();
  });

  it("shows an error state with retry", async () => {
    let summaryCalls = 0;
    route({
      "/finance/summary": () => (++summaryCalls === 1 ? err("INTERNAL_ERROR", "Boom", 500) : json(summary())),
    });
    wrap(<OverviewPage />);
    expect(await screen.findByText("Boom")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("৳50,000.00")).toBeInTheDocument();
    expect(summaryCalls).toBe(2);
  });
});

describe("TransactionsPage: add an expense", () => {
  const base = {
    "/finance/accounts": () => json([CASH, BKASH]),
    "/finance/categories": () => json([FOOD]),
    "/finance/transactions": () => json({ items: [], nextCursor: null }),
  };

  it("rejects an unreadable amount with a message and sends nothing", async () => {
    const f = route(base);
    wrap(<TransactionsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Add transaction" }));
    const dialog = await screen.findByRole("dialog", { name: "Add transaction" });
    await userEvent.type(within(dialog).getByLabelText("Amount (৳)"), "12e3");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save transaction" }));
    expect(await within(dialog).findByText("Enter a valid amount, like 250 or 1,250.50")).toBeInTheDocument();
    expect(f.mock.calls.some(([, i]) => i?.method === "POST")).toBe(false);
  });

  it("converts taka text to integer paisa and posts type, account and category", async () => {
    const f = route({ ...base, "POST /finance/transactions": () => json({}, 201) });
    wrap(<TransactionsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Add transaction" }));
    const dialog = await screen.findByRole("dialog", { name: "Add transaction" });
    await userEvent.type(within(dialog).getByLabelText("Amount (৳)"), "1,250.50");
    await pick(dialog, "Account", "Cash");
    await userEvent.click(within(dialog).getByRole("button", { name: "Food" }));
    await userEvent.type(within(dialog).getByLabelText("Description"), "Lunch");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save transaction" }));
    await waitFor(() => {
      const post = f.mock.calls.find(([, i]) => i?.method === "POST")!;
      expect(JSON.parse(String(post[1]!.body))).toMatchObject({
        type: "expense",
        accountId: CASH.id,
        categoryId: FOOD.id,
        amountMinor: 125050,
        description: "Lunch",
      });
    });
  });

  it("Save & add another posts, clears amount and description, keeps account and category, and uses a new key", async () => {
    const f = route({ ...base, "POST /finance/transactions": () => json({}, 201) });
    wrap(<TransactionsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Add transaction" }));
    const dialog = await screen.findByRole("dialog", { name: "Add transaction" });
    expect(within(dialog).getByLabelText("Amount (৳)")).toHaveFocus();
    await userEvent.type(within(dialog).getByLabelText("Amount (৳)"), "80");
    await pick(dialog, "Account", "Cash");
    await userEvent.click(within(dialog).getByRole("button", { name: "Food" }));
    await userEvent.type(within(dialog).getByLabelText("Description"), "Tea");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save & add another" }));
    await waitFor(() => expect(within(dialog).getByLabelText("Amount (৳)")).toHaveValue(""));
    expect(within(dialog).getByLabelText("Description")).toHaveValue("");
    expect(within(dialog).getByRole("button", { name: "Food" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.type(within(dialog).getByLabelText("Amount (৳)"), "40");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save transaction" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add transaction" })).toBeNull());
    const posts = f.mock.calls.filter(([, i]) => i?.method === "POST");
    expect(posts).toHaveLength(2);
    const keyOf = (c: (typeof posts)[number]) => new Headers(c[1]!.headers).get("Idempotency-Key");
    expect(keyOf(posts[0]!)).not.toBe(keyOf(posts[1]!));
    expect(JSON.parse(String(posts[1]![1]!.body))).toMatchObject({
      accountId: CASH.id,
      categoryId: FOOD.id,
      amountMinor: 4000,
    });
  });

  it("keeps what you typed when saving fails, and a retry reuses the same Idempotency-Key", async () => {
    let calls = 0;
    const f = route({
      ...base,
      "POST /finance/transactions": () =>
        ++calls === 1 ? err("INTERNAL_ERROR", "Server down", 500) : json({}, 201),
    });
    wrap(<TransactionsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Add transaction" }));
    const dialog = await screen.findByRole("dialog", { name: "Add transaction" });
    await userEvent.type(within(dialog).getByLabelText("Amount (৳)"), "99");
    await pick(dialog, "Account", "Cash");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save transaction" }));
    expect(await within(dialog).findByText("Server down")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Amount (৳)")).toHaveValue("99");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save transaction" }));
    await waitFor(() => expect(calls).toBe(2));
    const keys = f.mock.calls
      .filter(([, i]) => i?.method === "POST")
      .map(([, i]) => (i!.headers as Record<string, string>)["Idempotency-Key"]);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });
});

describe("TransactionsPage: transfers", () => {
  it("needs two different accounts and posts the transfer in paisa", async () => {
    const f = route({
      "/finance/accounts": () => json([CASH, BKASH]),
      "/finance/categories": () => json([FOOD]),
      "/finance/transactions": () => json({ items: [], nextCursor: null }),
      "POST /finance/transfers": () => json([], 201),
    });
    wrap(<TransactionsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Add transaction" }));
    const dialog = await screen.findByRole("dialog", { name: "Add transaction" });
    await pick(dialog, "Type", "Transfer between accounts");
    await userEvent.type(within(dialog).getByLabelText("Amount (৳)"), "300");
    await pick(dialog, "From account", "Cash");
    await pick(dialog, "To account", "Cash");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save transaction" }));
    expect(await within(dialog).findByText("Choose two different accounts")).toBeInTheDocument();
    expect(f.mock.calls.some(([, i]) => i?.method === "POST")).toBe(false);
    await pick(dialog, "To account", "bKash");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save transaction" }));
    await waitFor(() => {
      const post = f.mock.calls.find(([, i]) => i?.method === "POST")!;
      expect(String(post[0])).toContain("/finance/transfers");
      expect(JSON.parse(String(post[1]!.body))).toMatchObject({
        fromAccountId: CASH.id,
        toAccountId: BKASH.id,
        amountMinor: 30000,
      });
    });
  });

  it("lists entries with their signed amounts, marking transfers as transfers", async () => {
    const item = (over: Partial<TransactionDto>): TransactionDto => ({
      id: crypto.randomUUID(),
      type: "expense",
      accountId: CASH.id,
      categoryId: FOOD.id,
      amountMinor: 25050,
      occurredAt: "2026-11-15T06:00:00.000Z",
      description: "Lunch",
      tags: [],
      transferGroupId: null,
      counterAccountId: null,
      ...over,
    });
    route({
      "/finance/accounts": () => json([CASH, BKASH]),
      "/finance/categories": () => json([FOOD]),
      "/finance/transactions": () =>
        json({
          items: [
            item({}),
            item({ type: "income", categoryId: null, amountMinor: 100000, description: "Salary" }),
            item({
              type: "transfer_out",
              categoryId: null,
              amountMinor: 30000,
              description: null,
              transferGroupId: "g1",
              counterAccountId: BKASH.id,
            }),
          ],
          nextCursor: null,
        }),
    });
    wrap(<TransactionsPage />);
    expect(await screen.findByText("Lunch")).toBeInTheDocument();
    expect(screen.getByText("-৳250.50")).toBeInTheDocument();
    expect(screen.getByText("+৳1,000.00")).toBeInTheDocument();
    expect(screen.getByText(/Transfer to bKash/)).toBeInTheDocument();
  });
});

describe("TransactionsPage: table and row actions", () => {
  it("shows a table with a right-aligned amount column, and puts edit/delete in one row menu", async () => {
    const item: TransactionDto = {
      id: "11111111-1111-4111-8111-111111111111",
      type: "expense",
      accountId: CASH.id,
      categoryId: FOOD.id,
      amountMinor: 25050,
      occurredAt: "2026-11-15T06:00:00.000Z",
      description: "Lunch",
      tags: [],
      transferGroupId: null,
      counterAccountId: null,
    };
    const f = route({
      "/finance/accounts": () => json([CASH]),
      "/finance/categories": () => json([FOOD]),
      "/finance/transactions": () => json({ items: [item], nextCursor: null }),
      "DELETE /finance/transactions/": () => json({ id: item.id }),
    });
    wrap(<TransactionsPage />);
    const table = await screen.findByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((h) => h.textContent?.trim()),
    ).toEqual(["Date", "Description", "Account", "Amount", "Actions"]);
    expect(within(table).getByText("-৳250.50").closest("td")!.className).toMatch(/text-right/);
    expect(screen.queryByRole("button", { name: "Delete Lunch" })).not.toBeInTheDocument(); // not loose on the row
    await userEvent.click(screen.getByRole("button", { name: "More actions for Lunch" }));
    expect(await screen.findByRole("menuitem", { name: "Edit" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(f.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(false);
    await userEvent.click(within(confirm).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(f.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(true));
  });
});

describe("TransactionsPage: long lists and month filter", () => {
  const tx = (n: number): TransactionDto => ({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    type: "expense",
    accountId: CASH.id,
    categoryId: FOOD.id,
    amountMinor: 1000 + n,
    occurredAt: "2026-11-15T06:00:00.000Z",
    description: `Item ${n}`,
    tags: [],
    transferGroupId: null,
    counterAccountId: null,
  });

  it("loads older transactions instead of silently stopping at the first page", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/finance/accounts")) return json([CASH]);
      if (url.includes("/finance/categories")) return json([FOOD]);
      if (url.includes("cursor=next")) return json({ items: [tx(2)], nextCursor: null });
      return json({ items: [tx(1)], nextCursor: "next" });
    });
    wrap(<TransactionsPage />);
    await screen.findByText("Item 1");
    expect(screen.queryByText("Item 2")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Load older transactions" }));
    expect(await screen.findByText("Item 2")).toBeInTheDocument();
    expect(screen.getByText("Item 1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load older transactions" })).not.toBeInTheDocument();
    expect(f).toHaveBeenCalled();
  });

  it("shows one month at a time, using that month's start and end in the user's time zone", async () => {
    const f = route({
      "/finance/accounts": () => json([CASH]),
      "/finance/categories": () => json([FOOD]),
      "/finance/transactions": () => json({ items: [tx(1)], nextCursor: null }),
    });
    const txUrls = () =>
      f.mock.calls.map(([u]) => String(u)).filter((u) => u.includes("/finance/transactions"));
    wrap(<TransactionsPage />);
    await screen.findByText("Item 1");
    // Opens on the current month: the request is bounded by from/to.
    expect(txUrls().some((u) => u.includes("from=") && u.includes("to="))).toBe(true);
    const before = txUrls().length;
    await userEvent.click(screen.getByRole("button", { name: "Previous month" }));
    await waitFor(() => expect(txUrls().length).toBeGreaterThan(before));
    // "Show all time" drops the bounds.
    await userEvent.click(screen.getByRole("button", { name: "Show all time" }));
    await waitFor(() => {
      const last = txUrls().at(-1)!;
      expect(last.includes("from=") || last.includes("to=")).toBe(false);
    });
    expect(screen.getByRole("button", { name: "Back to this month" })).toBeInTheDocument();
  });
});

describe("AccountsPage", () => {
  it("shows derived balances and creates an account with an opening balance in paisa", async () => {
    const f = route({
      "/finance/accounts": () => json([CASH, BKASH]),
      "POST /finance/accounts": () => json(CASH, 201),
    });
    wrap(<AccountsPage />);
    expect(await screen.findByText("৳1,250.50")).toBeInTheDocument();
    expect(screen.getByText("৳50.00")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "New account" }));
    const dialog = await screen.findByRole("dialog", { name: "New account" });
    await userEvent.type(within(dialog).getByLabelText("Name"), "Nagad");
    await pick(dialog, "Type", "Mobile wallet");
    await userEvent.type(within(dialog).getByLabelText("Opening balance (৳)"), "1,000");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save account" }));
    await waitFor(() => {
      const post = f.mock.calls.find(([, i]) => i?.method === "POST")!;
      expect(JSON.parse(String(post[1]!.body))).toEqual({
        name: "Nagad",
        type: "mobile_wallet",
        openingBalanceMinor: 100000,
      });
    });
  });

  it("edits an account's name and opening balance", async () => {
    const start = { ...CASH, openingBalanceMinor: 1500000, balanceMinor: 452000 };
    const f = route({
      "PATCH /finance/accounts/": () => json(start),
      "/finance/accounts": () => json([start]),
    });
    wrap(<AccountsPage />);
    expect(await screen.findAllByText("৳4,520.00")).toHaveLength(2); // the row and the total
    await userEvent.click(screen.getByRole("button", { name: "More actions for Cash" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit account" });
    const opening = within(dialog).getByLabelText("Opening balance (৳)");
    expect(opening).toHaveValue("15000.00");
    await userEvent.clear(opening);
    await userEvent.type(opening, "0");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      const patch = f.mock.calls.find(([, i]) => i?.method === "PATCH")!;
      expect(JSON.parse(String(patch[1]!.body))).toEqual({
        name: "Cash",
        type: "cash",
        openingBalanceMinor: 0,
      });
    });
  });
});

describe("BudgetsPage", () => {
  it("sets a monthly limit for an expense category", async () => {
    const f = route({
      "/finance/categories": () => json([FOOD]),
      "/finance/budgets": () => json([]),
      "PUT /finance/budgets": () => json({}),
    });
    wrap(<BudgetsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Set Food budget" }));
    await userEvent.type(screen.getByLabelText("Food budget (৳)"), "5,000");
    await userEvent.click(screen.getByRole("button", { name: "Save Food budget" }));
    await waitFor(() => {
      const put = f.mock.calls.find(([, i]) => i?.method === "PUT")!;
      expect(JSON.parse(String(put[1]!.body))).toMatchObject({
        categoryId: FOOD.id,
        limitMinor: 500000,
        repeats: false,
      });
    });
  });

  it("can keep the same budget for every month from this one on", async () => {
    const f = route({
      "/finance/categories": () => json([FOOD]),
      "/finance/budgets": () => json([]),
      "PUT /finance/budgets": () => json({}),
    });
    wrap(<BudgetsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Set Food budget" }));
    await userEvent.type(screen.getByLabelText("Food budget (৳)"), "5,000");
    await userEvent.click(screen.getByRole("checkbox", { name: "Repeat every month" }));
    await userEvent.click(screen.getByRole("button", { name: "Save Food budget" }));
    await waitFor(() => {
      const put = f.mock.calls.find(([, i]) => i?.method === "PUT")!;
      expect(JSON.parse(String(put[1]!.body))).toMatchObject({ limitMinor: 500000, repeats: true });
    });
  });

  it("shows a saved budget with icon actions, and Edit opens the amount for Save", async () => {
    const f = route({
      "/finance/categories": () => json([FOOD]),
      "/finance/budgets": () =>
        json([
          {
            categoryId: FOOD.id,
            limitMinor: 500000,
            spentMinor: 0,
            remainingMinor: 500000,
            percentUsed: 0,
            repeats: false,
            fromMonth: "2026-11",
            state: "ok",
          },
        ]),
      "PUT /finance/budgets": () => json({}),
    });
    wrap(<BudgetsPage />);
    // A saved budget shows its figures; the amount field only appears after Edit.
    expect(
      await screen.findByRole("button", { name: "Food budget ৳5,000.00, click to change" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Food budget (৳)")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save Food budget" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Edit Food budget" }));
    const input = screen.getByLabelText("Food budget (৳)");
    expect(input).toHaveValue("5000.00");
    await userEvent.clear(input);
    await userEvent.type(input, "6,000");
    await userEvent.click(screen.getByRole("button", { name: "Save Food budget" }));
    await waitFor(() => {
      const put = f.mock.calls.find(([, i]) => i?.method === "PUT")!;
      expect(JSON.parse(String(put[1]!.body))).toMatchObject({ limitMinor: 600000 });
    });
  });

  it("Cancel discards an edit and closes the amount field", async () => {
    route({
      "/finance/categories": () => json([FOOD]),
      "/finance/budgets": () =>
        json([
          {
            categoryId: FOOD.id,
            limitMinor: 500000,
            spentMinor: 0,
            remainingMinor: 500000,
            percentUsed: 0,
            repeats: false,
            fromMonth: "2026-11",
            state: "ok",
          },
        ]),
    });
    wrap(<BudgetsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Edit Food budget" }));
    const input = screen.getByLabelText("Food budget (৳)");
    await userEvent.clear(input);
    await userEvent.type(input, "1");
    await userEvent.click(screen.getByRole("button", { name: "Cancel editing Food budget" }));
    expect(screen.queryByLabelText("Food budget (৳)")).not.toBeInTheDocument();
    // Opening it again shows the saved amount, not the discarded edit.
    await userEvent.click(screen.getByRole("button", { name: "Edit Food budget" }));
    expect(screen.getByLabelText("Food budget (৳)")).toHaveValue("5000.00");
  });

  it("shows a carried-over repeating budget as ticked, says where it started, and offers to stop it", async () => {
    const f = route({
      "/finance/categories": () => json([FOOD]),
      "/finance/budgets": () =>
        json([
          {
            categoryId: FOOD.id,
            limitMinor: 500000,
            spentMinor: 0,
            remainingMinor: 500000,
            percentUsed: 0,
            repeats: true,
            fromMonth: "2020-01",
            state: "ok",
          },
        ]),
      "DELETE /finance/budgets": () => json({}),
    });
    wrap(<BudgetsPage />);
    const toggle = await screen.findByRole("switch", { name: "Food budget repeats every month" });
    expect(toggle).toBeChecked();
    expect(screen.getByText(/Carried over from January 2020/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove Food budget" }));
    await waitFor(() => expect(f.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(true));
  });

  it("turning 'Every month' off keeps this month's budget and ends the repeating from next month", async () => {
    const f = route({
      "/finance/categories": () => json([FOOD]),
      "/finance/budgets": () =>
        json([
          {
            categoryId: FOOD.id,
            limitMinor: 500000,
            spentMinor: 0,
            remainingMinor: 500000,
            percentUsed: 0,
            repeats: true,
            fromMonth: "2020-01",
            state: "ok",
          },
        ]),
      "PUT /finance/budgets": () => json({}),
      "DELETE /finance/budgets": () => json({}),
    });
    wrap(<BudgetsPage />);
    await userEvent.click(await screen.findByRole("switch", { name: "Food budget repeats every month" }));
    await waitFor(() => {
      const del = f.mock.calls.find(([, i]) => i?.method === "DELETE");
      expect(del).toBeDefined();
      expect(String(del![0])).toContain("scope=repeat");
    });
    const put = f.mock.calls.find(([, i]) => i?.method === "PUT")!;
    expect(JSON.parse(String(put[1]!.body))).toMatchObject({ limitMinor: 500000, repeats: false });
  });

  it("summarises what needs attention, and copies last month's budgets into months that lack them", async () => {
    const line = (over: Partial<BudgetLineDto>): BudgetLineDto => ({
      categoryId: FOOD.id,
      limitMinor: 10000,
      spentMinor: 12000,
      remainingMinor: -2000,
      percentUsed: 1.2,
      repeats: false,
      fromMonth: "2026-11",
      state: "over",
      ...over,
    });
    const f = route({
      "/finance/categories": () => json([FOOD, { id: "d1", name: "Fun", kind: "expense" }]),
      "/finance/budgets?month=2026-11": () => json([line({})]),
      "/finance/budgets?month=2026-10": () =>
        json([
          line({ fromMonth: "2026-10" }),
          line({ categoryId: "d1", state: "ok", spentMinor: 0, remainingMinor: 10000, percentUsed: 0 }),
        ]),
      "PUT /finance/budgets": () => json({}),
    });
    // The page opens on the current month; pin the clock's date so "last month" is October 2026.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-15T06:00:00.000Z"));
    wrap(<BudgetsPage />);
    expect(await screen.findByText("1 over budget")).toBeInTheDocument();
    // Ring, overspend and pace: over budget there is no daily allowance, only the days left (15 Nov of 30).
    expect(screen.getByRole("progressbar", { name: "All budgets used" })).toHaveAttribute("aria-valuenow", "100");
    expect(screen.getByText("Over by")).toBeInTheDocument();
    expect(screen.getByText(/16 days left this month/)).toBeInTheDocument();
    expect(screen.getAllByTestId("pace-marker").length).toBeGreaterThan(0);
    // Food already has a budget this month; only Fun is copied.
    await userEvent.click(await screen.findByRole("button", { name: /Copy from October 2026/ }));
    await waitFor(() => {
      const puts = f.mock.calls.filter(([, i]) => i?.method === "PUT");
      expect(puts).toHaveLength(1);
      expect(JSON.parse(String(puts[0]![1]!.body))).toMatchObject({
        categoryId: "d1",
        month: "2026-11",
        repeats: false,
      });
    });
  });
});

describe("DebtsPage", () => {
  const debt: DebtDto = {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    direction: "owe",
    counterparty: "Rahim",
    originalAmountMinor: 100000,
    paidMinor: 30000,
    outstandingMinor: 70000,
    dueDate: "2026-12-31",
    status: "open",
    note: null,
    payments: [],
  };

  it("shows who owes whom with outstanding amounts", async () => {
    route({
      "/finance/debts": () =>
        json([
          debt,
          {
            ...debt,
            id: "e",
            direction: "owed",
            counterparty: "Karim",
            outstandingMinor: 20000,
            paidMinor: 0,
            originalAmountMinor: 20000,
          },
        ]),
      "/finance/accounts": () => json([CASH]),
    });
    wrap(<DebtsPage />);
    const row = (await screen.findByText("Rahim")).closest("li")!;
    expect(within(row).getByText("You owe")).toBeInTheDocument();
    expect(within(row).getByText("৳700.00 outstanding")).toBeInTheDocument();
    const other = screen.getByText("Karim").closest("li")!;
    expect(within(other).getByText("Owes you")).toBeInTheDocument();
  });

  it("records a repayment in paisa and shows the server's message when it is more than owed", async () => {
    const f = route({
      "/finance/debts": () => json([debt]),
      "/finance/accounts": () => json([CASH]),
      "POST /finance/debts/dddddddd-dddd-4ddd-8ddd-dddddddddddd/payments": () =>
        err("VALIDATION_ERROR", "Some fields are invalid", 400, {
          amountMinor: "That is more than the outstanding amount",
        }),
    });
    wrap(<DebtsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Record payment for Rahim" }));
    const dialog = await screen.findByRole("dialog", { name: "Record payment" });
    await userEvent.type(within(dialog).getByLabelText("Amount (৳)"), "900");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save payment" }));
    expect(await within(dialog).findByText("That is more than the outstanding amount")).toBeInTheDocument();
    const post = f.mock.calls.find(([, i]) => i?.method === "POST")!;
    expect(JSON.parse(String(post[1]!.body))).toMatchObject({ amountMinor: 90000 });
    expect(within(dialog).getByLabelText("Amount (৳)")).toHaveValue("900");
  });
});

describe("SavingsPage", () => {
  const goal: SavingsGoalDto = {
    id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
    name: "Emergency fund",
    targetAmountMinor: 100000,
    savedMinor: 25000,
    percent: 25,
    targetDate: null,
    contributions: [],
  };

  it("shows progress toward the target and adds a contribution in paisa", async () => {
    const f = route({
      "/finance/savings": () => json([goal]),
      "POST /finance/savings/ffffffff-ffff-4fff-8fff-ffffffffffff/contributions": () => json({}, 201),
    });
    wrap(<SavingsPage />);
    expect(await screen.findByText("৳250.00 of ৳1,000.00")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Emergency fund progress" })).toHaveAttribute(
      "aria-valuenow",
      "25",
    );
    await userEvent.click(screen.getByRole("button", { name: "Add to Emergency fund" }));
    const dialog = await screen.findByRole("dialog", { name: "Add to savings" });
    await userEvent.type(within(dialog).getByLabelText("Amount (৳)"), "100");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save contribution" }));
    await waitFor(() => {
      const post = f.mock.calls.find(([, i]) => i?.method === "POST")!;
      expect(JSON.parse(String(post[1]!.body))).toMatchObject({ amountMinor: 10000 });
    });
  });
});
