import type { AccountDto, DebtDto, TransactionDto } from "@lifeos/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

type U = Awaited<ReturnType<typeof makeUser>>;
const acct = async (u: U, name = "Cash", openingBalanceMinor = 1_000_000) =>
  (await as(app, u).post("/api/v1/finance/accounts").send({ name, type: "cash", openingBalanceMinor })).body
    .data as AccountDto;
const debt = async (u: U, body: Record<string, unknown>) =>
  (
    await as(app, u)
      .post("/api/v1/finance/debts")
      .send({ originalAmountMinor: 500_000, counterparty: "Rahim", ...body })
  ).body.data as DebtDto;
const repay = (u: U, id: string, body: Record<string, unknown>) =>
  as(app, u).post(`/api/v1/finance/debts/${id}/payments`).send(body);
const spend = (u: U, accountId: string, occurredAt: string, amountMinor = 1000) =>
  as(app, u).post("/api/v1/finance/transactions").send({
    type: "expense",
    accountId,
    amountMinor,
    occurredAt,
  });
const list = async (u: U, query = "") =>
  (await as(app, u).get(`/api/v1/finance/transactions${query}`)).body.data as {
    items: TransactionDto[];
    nextCursor: string | null;
  };

describe("repayments in the transactions list", () => {
  it("shows a repayment with no account, with no account on the row", async () => {
    const u = await makeUser();
    const d = await debt(u, { direction: "owe", counterparty: "Rahim" });
    await repay(u, d.id, { paidAt: "2026-11-10T06:00:00.000Z", amountMinor: 20_000 });
    const all = await list(u);
    expect(all.items).toHaveLength(1);
    expect(all.items[0]).toMatchObject({
      type: "debt_payment_out",
      accountId: null,
      amountMinor: 20_000,
      description: "Repayment to Rahim",
    });
  });

  it("puts repayments made to me in as money in, and keeps them out of the Expenses filter", async () => {
    const u = await makeUser();
    const owed = await debt(u, { direction: "owed", counterparty: "Karim" });
    await repay(u, owed.id, { paidAt: "2026-11-10T06:00:00.000Z", amountMinor: 5_000 });
    expect((await list(u)).items[0]).toMatchObject({ type: "debt_payment_in", description: "Repayment from Karim" });
    expect((await list(u, "?type=expense")).items).toHaveLength(0);
  });

  it("the Expenses filter includes repayments I made, with or without an account", async () => {
    const u = await makeUser();
    const a = await acct(u);
    const owe = await debt(u, { direction: "owe" });
    await repay(u, owe.id, { paidAt: "2026-11-10T06:00:00.000Z", amountMinor: 10_000 });
    await repay(u, owe.id, { paidAt: "2026-11-11T06:00:00.000Z", amountMinor: 20_000, accountId: a.id });
    await spend(u, a.id, "2026-11-12T06:00:00.000Z");
    const expenses = await list(u, "?type=expense");
    expect(expenses.items.map((t) => t.type)).toEqual(["expense", "debt_payment_out", "debt_payment_out"]);
  });

  it("an account filter leaves out repayments with no account", async () => {
    const u = await makeUser();
    const a = await acct(u);
    const owe = await debt(u, { direction: "owe" });
    await repay(u, owe.id, { paidAt: "2026-11-10T06:00:00.000Z", amountMinor: 10_000 });
    expect((await list(u, `?accountId=${a.id}`)).items).toHaveLength(0);
  });

  it("pages through ledger rows and repayments together, in one order, with no gaps or repeats", async () => {
    const u = await makeUser();
    const a = await acct(u);
    const owe = await debt(u, { direction: "owe" });
    const times = [
      "2026-11-01T06:00:00.000Z",
      "2026-11-02T06:00:00.000Z",
      "2026-11-03T06:00:00.000Z",
      "2026-11-04T06:00:00.000Z",
      "2026-11-05T06:00:00.000Z",
    ];
    // Interleave: repayments at days 1, 3 and ledger rows at 2, 4, 5.
    const [t1, t2, t3, t4, t5] = times as [string, string, string, string, string];
    await repay(u, owe.id, { paidAt: t1, amountMinor: 1_000 });
    await spend(u, a.id, t2);
    await repay(u, owe.id, { paidAt: t3, amountMinor: 1_000 });
    await spend(u, a.id, t4);
    await spend(u, a.id, t5);

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await list(u, `?limit=2${cursor ? `&cursor=${cursor}` : ""}`);
      seen.push(...page.items.map((t) => t.occurredAt));
      cursor = page.nextCursor;
    } while (cursor);

    expect(seen).toEqual([...times].reverse());
  });
});
