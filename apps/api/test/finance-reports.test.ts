import type { AccountDto, BudgetLineDto, FinanceCategoryDto, FinanceSummaryDto } from "@lifeos/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

type U = Awaited<ReturnType<typeof makeUser>>;
const NOV = "2026-11-15T06:00:00.000Z";
const acct = async (u: U, name = "Cash", openingBalanceMinor = 0) =>
  (await as(app, u).post("/api/v1/finance/accounts").send({ name, type: "cash", openingBalanceMinor })).body
    .data as AccountDto;
const cat = async (u: U, name: string, kind = "expense") =>
  (await as(app, u).post("/api/v1/finance/categories").send({ name, kind })).body.data as FinanceCategoryDto;
const tx = (u: U, body: Record<string, unknown>) =>
  as(app, u)
    .post("/api/v1/finance/transactions")
    .send({ occurredAt: NOV, ...body });
const summary = async (u: U, month = "2026-11") =>
  (await as(app, u).get(`/api/v1/finance/summary?month=${month}`)).body.data as FinanceSummaryDto;
const budget = (u: U, month: string, categoryId: string, limitMinor: number) =>
  as(app, u).put("/api/v1/finance/budgets").send({ month, categoryId, limitMinor });

describe("summary: income, expenses, net cash flow", () => {
  it("income − expenses, where refunds reduce expenses, by category", async () => {
    const u = await makeUser();
    const a = await acct(u);
    const salary = await cat(u, "Salary", "income");
    const food = await cat(u, "Food");
    const fun = await cat(u, "Fun");
    await tx(u, { type: "income", accountId: a.id, categoryId: salary.id, amountMinor: 5000000 });
    await tx(u, { type: "expense", accountId: a.id, categoryId: food.id, amountMinor: 120000 });
    await tx(u, { type: "refund", accountId: a.id, categoryId: food.id, amountMinor: 20000 });
    await tx(u, { type: "expense", accountId: a.id, categoryId: fun.id, amountMinor: 30000 });
    const s = await summary(u);
    expect(s).toMatchObject({
      month: "2026-11",
      currency: "BDT",
      transactionCount: 4,
      incomeMinor: 5000000,
      expensesMinor: 130000,
      netCashFlowMinor: 4870000,
    });
    const byCat = Object.fromEntries(s.expensesByCategory.map((c) => [c.categoryId, c.amountMinor]));
    expect(byCat[food.id]).toBe(100000);
    expect(byCat[fun.id]).toBe(30000);
    expect(s.period).toMatchObject({ timezone: "Asia/Dhaka" });
  });

  it("transfers and debt payments never count as income or expense, and don't change net worth", async () => {
    const u = await makeUser();
    const a = await acct(u, "A", 100000);
    const b = await acct(u, "B", 0);
    const debt = (
      await as(app, u)
        .post("/api/v1/finance/debts")
        .send({ direction: "owe", counterparty: "Rahim", originalAmountMinor: 50000 })
    ).body.data;
    const before = (await summary(u)).netWorthMinor;
    await as(app, u)
      .post("/api/v1/finance/transfers")
      .send({ fromAccountId: a.id, toAccountId: b.id, amountMinor: 40000, occurredAt: NOV });
    await as(app, u)
      .post(`/api/v1/finance/debts/${debt.id}/payments`)
      .send({ amountMinor: 20000, paidAt: NOV, accountId: a.id });
    const s = await summary(u);
    expect(s).toMatchObject({ incomeMinor: 0, expensesMinor: 0, netCashFlowMinor: 0, transactionCount: 0 });
    // transfer is neutral; the debt payment lowered cash AND the liability by the same 20000
    expect(s.netWorthMinor).toBe(before);
  });

  it("uses the user's time zone for month boundaries (Asia/Dhaka = UTC+6)", async () => {
    const u = await makeUser();
    const a = await acct(u);
    const at = (iso: string) => tx(u, { type: "income", accountId: a.id, amountMinor: 100, occurredAt: iso });
    await at("2026-10-31T17:59:59.000Z"); // 23:59:59 on 31 Oct in Dhaka -> October
    await at("2026-10-31T18:00:00.000Z"); // 00:00 on 1 Nov -> November
    await at("2026-11-30T17:59:59.000Z"); // last second of November
    await at("2026-11-30T18:00:00.000Z"); // 1 Dec
    expect((await summary(u, "2026-11")).transactionCount).toBe(2);
    expect((await summary(u, "2026-10")).transactionCount).toBe(1);
    expect((await summary(u, "2026-12")).transactionCount).toBe(1);
    expect((await summary(u)).period.start).toBeTruthy();
  });

  it("an empty month reports zero totals with transactionCount 0, and deleted entries are excluded", async () => {
    const u = await makeUser();
    const a = await acct(u);
    expect(await summary(u, "2027-01")).toMatchObject({
      transactionCount: 0,
      incomeMinor: 0,
      expensesMinor: 0,
    });
    const t = (await tx(u, { type: "expense", accountId: a.id, amountMinor: 500 })).body.data;
    await as(app, u).delete(`/api/v1/finance/transactions/${t.id}`);
    expect((await summary(u)).transactionCount).toBe(0);
  });

  it("net worth = account balances + money owed to you − money you owe", async () => {
    const u = await makeUser();
    await acct(u, "Cash", 100000);
    await acct(u, "Bank", 50000);
    await as(app, u)
      .post("/api/v1/finance/debts")
      .send({ direction: "owed", counterparty: "Karim", originalAmountMinor: 30000 });
    await as(app, u)
      .post("/api/v1/finance/debts")
      .send({ direction: "owe", counterparty: "Bank loan", originalAmountMinor: 70000 });
    const s = await summary(u);
    expect(s).toMatchObject({
      assetsMinor: 150000,
      receivablesMinor: 30000,
      liabilitiesMinor: 70000,
      netWorthMinor: 110000,
    });
  });

  it("rejects a malformed month and requires authentication", async () => {
    const u = await makeUser();
    expect((await as(app, u).get("/api/v1/finance/summary?month=2026-13")).status).toBe(400);
    expect((await as(app, u).get("/api/v1/finance/summary?month=nov")).status).toBe(400);
    expect((await (await import("supertest")).default(app).get("/api/v1/finance/summary")).status).toBe(401);
  });

  it("only sums your own data", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const acc = await acct(a);
    await tx(a, { type: "income", accountId: acc.id, amountMinor: 999 });
    expect((await summary(b)).incomeMinor).toBe(0);
  });
});

describe("budgets", () => {
  it("track spent, remaining and percent used; refunds reduce usage; edits and deletes recalculate", async () => {
    const u = await makeUser();
    const a = await acct(u);
    const food = await cat(u, "Food");
    expect((await budget(u, "2026-11", food.id, 100000)).status).toBe(200);
    const e1 = (await tx(u, { type: "expense", accountId: a.id, categoryId: food.id, amountMinor: 60000 }))
      .body.data;
    await tx(u, { type: "refund", accountId: a.id, categoryId: food.id, amountMinor: 10000 });
    const line = (await summary(u)).budgets[0] as BudgetLineDto;
    expect(line).toMatchObject({
      categoryId: food.id,
      limitMinor: 100000,
      spentMinor: 50000,
      remainingMinor: 50000,
      percentUsed: 0.5,
      state: "ok",
    });
    await as(app, u).patch(`/api/v1/finance/transactions/${e1.id}`).send({ amountMinor: 95000 });
    expect(((await summary(u)).budgets[0] as BudgetLineDto).spentMinor).toBe(85000);
    await as(app, u).delete(`/api/v1/finance/transactions/${e1.id}`);
    expect(((await summary(u)).budgets[0] as BudgetLineDto).spentMinor).toBe(-10000 * 1); // only the refund remains
  });

  it("warns at 80% and flags over-budget at 100%", async () => {
    const u = await makeUser();
    const a = await acct(u);
    const food = await cat(u, "Food");
    await budget(u, "2026-11", food.id, 10000);
    const state = async () => ((await summary(u)).budgets[0] as BudgetLineDto).state;
    await tx(u, { type: "expense", accountId: a.id, categoryId: food.id, amountMinor: 7999 });
    expect(await state()).toBe("ok");
    await tx(u, { type: "expense", accountId: a.id, categoryId: food.id, amountMinor: 1 });
    expect(await state()).toBe("warning"); // exactly 80%
    await tx(u, { type: "expense", accountId: a.id, categoryId: food.id, amountMinor: 1999 });
    expect(await state()).toBe("warning"); // 99.99%
    await tx(u, { type: "expense", accountId: a.id, categoryId: food.id, amountMinor: 1 });
    const line = (await summary(u)).budgets[0] as BudgetLineDto;
    expect(line.state).toBe("over");
    expect(line.remainingMinor).toBe(0);
    await tx(u, { type: "expense", accountId: a.id, categoryId: food.id, amountMinor: 500 });
    expect(((await summary(u)).budgets[0] as BudgetLineDto).remainingMinor).toBe(-500); // overspend amount is visible
  });

  it("a zero limit has null percent; spending against it is over", async () => {
    const u = await makeUser();
    const a = await acct(u);
    const fun = await cat(u, "Fun");
    await budget(u, "2026-11", fun.id, 0);
    expect((await summary(u)).budgets[0] as BudgetLineDto).toMatchObject({ percentUsed: null, state: "ok" });
    await tx(u, { type: "expense", accountId: a.id, categoryId: fun.id, amountMinor: 100 });
    expect((await summary(u)).budgets[0] as BudgetLineDto).toMatchObject({
      percentUsed: null,
      state: "over",
    });
  });

  it("unbudgeted spending (other categories and uncategorised) is shown separately", async () => {
    const u = await makeUser();
    const a = await acct(u);
    const food = await cat(u, "Food");
    const fun = await cat(u, "Fun");
    await budget(u, "2026-11", food.id, 50000);
    await tx(u, { type: "expense", accountId: a.id, categoryId: food.id, amountMinor: 1000 });
    await tx(u, { type: "expense", accountId: a.id, categoryId: fun.id, amountMinor: 2000 });
    await tx(u, { type: "expense", accountId: a.id, amountMinor: 300 });
    const s = await summary(u);
    expect(s).toMatchObject({ budgetedMinor: 50000, unbudgetedSpendMinor: 2300, expensesMinor: 3300 });
  });

  it("is per month and category: setting again updates the limit; other months are unaffected", async () => {
    const u = await makeUser();
    const food = await cat(u, "Food");
    await budget(u, "2026-11", food.id, 1000);
    await budget(u, "2026-11", food.id, 2500);
    await budget(u, "2026-12", food.id, 9000);
    expect(await db.budget.count()).toBe(2);
    expect((await summary(u, "2026-11")).budgets[0]).toMatchObject({ limitMinor: 2500 });
    expect((await summary(u, "2026-12")).budgets[0]).toMatchObject({ limitMinor: 9000 });
    const list = await as(app, u).get("/api/v1/finance/budgets?month=2026-11");
    expect(list.body.data).toHaveLength(1);
  });

  it("validates: expense categories only, owned, month format, non-negative whole limit", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const salary = await cat(a, "Salary", "income");
    const food = await cat(a, "Food");
    expect((await budget(a, "2026-11", salary.id, 100)).status).toBe(400);
    expect((await budget(b, "2026-11", food.id, 100)).status).toBe(404);
    expect((await budget(a, "2026-13", food.id, 100)).status).toBe(400);
    expect((await budget(a, "2026-11", food.id, -1)).status).toBe(400);
    expect((await budget(a, "2026-11", food.id, 10.5)).status).toBe(400);
  });

  it("can be removed", async () => {
    const u = await makeUser();
    const food = await cat(u, "Food");
    await budget(u, "2026-11", food.id, 1000);
    expect(
      (await as(app, u).delete(`/api/v1/finance/budgets?month=2026-11&categoryId=${food.id}`)).status,
    ).toBe(200);
    expect((await summary(u)).budgets).toEqual([]);
    expect(
      (await as(app, u).delete(`/api/v1/finance/budgets?month=2026-11&categoryId=${food.id}`)).status,
    ).toBe(404);
  });
});
