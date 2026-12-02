import type { AccountDto, TransactionDto } from "@lifeos/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

const NOV = "2026-11-10T06:00:00.000Z";
const acct = async (u: Awaited<ReturnType<typeof makeUser>>, openingBalanceMinor = 0) =>
  (await as(app, u).post("/api/v1/finance/accounts").send({ name: "Cash", type: "cash", openingBalanceMinor })).body
    .data as AccountDto;
const balance = async (u: Awaited<ReturnType<typeof makeUser>>, id: string) =>
  ((await as(app, u).get("/api/v1/finance/accounts")).body.data as AccountDto[]).find((a) => a.id === id)!.balanceMinor;
const summary = async (u: Awaited<ReturnType<typeof makeUser>>) =>
  (await as(app, u).get("/api/v1/finance/summary?month=2026-11")).body.data;

describe("borrowed money", () => {
  it("borrowing into an account adds cash, but is not income", async () => {
    const u = await makeUser();
    const a = await acct(u, 2000000);
    const res = await as(app, u)
      .post("/api/v1/finance/debts")
      .send({ direction: "owe", counterparty: "Rahim", originalAmountMinor: 500000, accountId: a.id, receivedAt: NOV });
    expect(res.status).toBe(201);
    expect(await balance(u, a.id)).toBe(2500000);
    const s = await summary(u);
    expect(s).toMatchObject({ incomeMinor: 0, expensesMinor: 0, borrowedMinor: 500000 });
    const row = (await db.transaction.findMany())[0]!;
    expect(row.type).toBe("BORROWED");
    expect(row.debtId).toBe(res.body.data.id);
  });

  it("the full same-month cycle: borrow, buy with it, repay; spending and left add up", async () => {
    const u = await makeUser();
    const a = await acct(u, 0);
    const d = (
      await as(app, u)
        .post("/api/v1/finance/debts")
        .send({ direction: "owe", counterparty: "Rahim", originalAmountMinor: 500000, accountId: a.id, receivedAt: NOV })
    ).body.data;
    await as(app, u)
      .post("/api/v1/finance/transactions")
      .send({ type: "expense", accountId: a.id, amountMinor: 300000, occurredAt: NOV, description: "Laptop" });
    await as(app, u)
      .post(`/api/v1/finance/debts/${d.id}/payments`)
      .send({ amountMinor: 500000, paidAt: NOV, accountId: a.id });
    const s = await summary(u);
    // Borrowed 5000 in; bought 3000; repaid 5000 (spending 8000). Left = 0 income + 5000 - 8000 = -3000.
    expect(s).toMatchObject({ borrowedMinor: 500000, expensesMinor: 800000, netCashFlowMinor: -300000 });
    expect(await balance(u, a.id)).toBe(-300000);
  });

  it("a borrowed row can't be edited or deleted from the transactions list", async () => {
    const u = await makeUser();
    const a = await acct(u);
    await as(app, u)
      .post("/api/v1/finance/debts")
      .send({ direction: "owe", counterparty: "Rahim", originalAmountMinor: 500, accountId: a.id });
    const row = (await as(app, u).get("/api/v1/finance/transactions?type=borrowed")).body.data.items as TransactionDto[];
    expect(row).toHaveLength(1);
    expect((await as(app, u).delete(`/api/v1/finance/transactions/${row[0]!.id}`)).status).toBe(409);
  });

  it("only money you borrow can be received into an account", async () => {
    const u = await makeUser();
    const a = await acct(u);
    const res = await as(app, u)
      .post("/api/v1/finance/debts")
      .send({ direction: "owed", counterparty: "Karim", originalAmountMinor: 500, accountId: a.id });
    expect(res.status).toBe(400);
  });
});
