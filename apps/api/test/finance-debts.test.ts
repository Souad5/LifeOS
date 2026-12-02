import type { AccountDto, DebtDto, SavingsGoalDto } from "@lifeos/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

type U = Awaited<ReturnType<typeof makeUser>>;
const NOW = "2026-11-15T06:00:00.000Z";
const acct = async (u: U, name = "Cash", openingBalanceMinor = 0) =>
  (await as(app, u).post("/api/v1/finance/accounts").send({ name, type: "cash", openingBalanceMinor })).body
    .data as AccountDto;
const balance = async (u: U, id: string) =>
  ((await as(app, u).get("/api/v1/finance/accounts")).body.data as AccountDto[]).find((a) => a.id === id)!
    .balanceMinor;
const debt = async (u: U, body: Record<string, unknown> = {}) => {
  const res = await as(app, u)
    .post("/api/v1/finance/debts")
    .send({ direction: "owe", counterparty: "Rahim", originalAmountMinor: 100000, ...body });
  expect(res.status).toBe(201);
  return res.body.data as DebtDto;
};
const pay = (u: U, id: string, body: Record<string, unknown>) =>
  as(app, u)
    .post(`/api/v1/finance/debts/${id}/payments`)
    .send({ paidAt: NOW, ...body });
const get = async (u: U, id: string) =>
  ((await as(app, u).get("/api/v1/finance/debts")).body.data as DebtDto[]).find((d) => d.id === id)!;

describe("debts and receivables", () => {
  it("track the original, paid and outstanding amounts", async () => {
    const u = await makeUser();
    const d = await debt(u, { dueDate: "2026-12-31", note: "laptop" });
    expect(d).toMatchObject({
      direction: "owe",
      counterparty: "Rahim",
      originalAmountMinor: 100000,
      paidMinor: 0,
      outstandingMinor: 100000,
      status: "open",
      dueDate: "2026-12-31",
    });
    await pay(u, d.id, { amountMinor: 30000 });
    expect(await get(u, d.id)).toMatchObject({ paidMinor: 30000, outstandingMinor: 70000, status: "open" });
  });

  it("a repayment without an account creates no ledger entry; with an account it moves cash; repayments I make are expenses, repayments to me are not income", async () => {
    const u = await makeUser();
    const a = await acct(u, "Cash", 100000);
    const owe = await debt(u, { direction: "owe" });
    const owed = await debt(u, { direction: "owed", counterparty: "Karim" });
    await pay(u, owe.id, { amountMinor: 10000 });
    expect(await db.transaction.count()).toBe(0);
    await pay(u, owe.id, { amountMinor: 20000, accountId: a.id });
    expect(await balance(u, a.id)).toBe(80000); // I repaid: cash down
    await pay(u, owed.id, { amountMinor: 5000, accountId: a.id });
    expect(await balance(u, a.id)).toBe(85000); // they repaid me: cash up
    const types = (await db.transaction.findMany({ orderBy: { createdAt: "asc" } })).map((t) => t.type);
    expect(types).toEqual(["DEBT_PAYMENT_OUT", "DEBT_PAYMENT_IN"]);
    const s = (await as(app, u).get("/api/v1/finance/summary?month=2026-11")).body.data;
    // both repayments I made (10000 + 20000) are spending; the one paid to me is not income
    expect(s).toMatchObject({ incomeMinor: 0, expensesMinor: 30000, debtRepaidMinor: 30000, debtReceivedMinor: 5000 });
  });

  it("rejects overpayment and writes nothing", async () => {
    const u = await makeUser();
    const a = await acct(u, "Cash", 100000);
    const d = await debt(u, { originalAmountMinor: 10000 });
    await pay(u, d.id, { amountMinor: 6000 });
    const res = await pay(u, d.id, { amountMinor: 4001, accountId: a.id });
    expect([400, 409]).toContain(res.status);
    expect(await db.debtPayment.count()).toBe(1);
    expect(await db.transaction.count()).toBe(0);
    expect(await balance(u, a.id)).toBe(100000);
  });

  it("paying exactly the outstanding amount settles it; a settled or cancelled debt takes no payments", async () => {
    const u = await makeUser();
    const d = await debt(u, { originalAmountMinor: 10000 });
    await pay(u, d.id, { amountMinor: 10000 });
    expect(await get(u, d.id)).toMatchObject({ status: "settled", outstandingMinor: 0 });
    expect((await pay(u, d.id, { amountMinor: 1 })).status).toBe(409);
    const c = await debt(u, { counterparty: "Other" });
    await as(app, u).patch(`/api/v1/finance/debts/${c.id}`).send({ cancelled: true });
    expect((await get(u, c.id)).status).toBe("cancelled");
    expect((await pay(u, c.id, { amountMinor: 1 })).status).toBe(409);
    await as(app, u).patch(`/api/v1/finance/debts/${c.id}`).send({ cancelled: false });
    expect((await get(u, c.id)).status).toBe("open");
  });

  it("the payment account must be yours and active, and a failure leaves no payment row", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const theirs = await acct(b, "Theirs");
    const mine = await acct(a, "Mine");
    const d = await debt(a);
    expect((await pay(a, d.id, { amountMinor: 100, accountId: theirs.id })).status).toBe(404);
    await as(app, a).patch(`/api/v1/finance/accounts/${mine.id}`).send({ archived: true });
    expect((await pay(a, d.id, { amountMinor: 100, accountId: mine.id })).status).toBe(409);
    expect(await db.debtPayment.count()).toBe(0);
  });

  it("a retried payment (same Idempotency-Key) is applied once", async () => {
    const u = await makeUser();
    const a = await acct(u, "Cash", 100000);
    const d = await debt(u);
    const send = () =>
      as(app, u)
        .post(`/api/v1/finance/debts/${d.id}/payments`)
        .set("Idempotency-Key", "p-1")
        .send({ amountMinor: 20000, paidAt: NOW, accountId: a.id });
    await send();
    await send();
    expect(await db.debtPayment.count()).toBe(1);
    expect(await db.transaction.count()).toBe(1);
    expect(await balance(u, a.id)).toBe(80000);
  });

  it("removing a payment reverses its ledger entry and reopens a settled debt", async () => {
    const u = await makeUser();
    const a = await acct(u, "Cash", 100000);
    const d = await debt(u, { originalAmountMinor: 10000 });
    const p = (await pay(u, d.id, { amountMinor: 10000, accountId: a.id })).body.data.payments[0];
    expect((await get(u, d.id)).status).toBe("settled");
    expect((await as(app, u).delete(`/api/v1/finance/debts/${d.id}/payments/${p.id}`)).status).toBe(200);
    expect(await get(u, d.id)).toMatchObject({ status: "open", paidMinor: 0 });
    expect(await balance(u, a.id)).toBe(100000);
  });

  it("a payment's ledger entry can't be edited or deleted from the transactions list", async () => {
    const u = await makeUser();
    const a = await acct(u, "Cash", 100000);
    const d = await debt(u);
    await pay(u, d.id, { amountMinor: 1000, accountId: a.id });
    const t = await db.transaction.findFirstOrThrow();
    expect(
      (await as(app, u).patch(`/api/v1/finance/transactions/${t.id}`).send({ amountMinor: 1 })).status,
    ).toBe(409);
    expect((await as(app, u).delete(`/api/v1/finance/transactions/${t.id}`)).status).toBe(409);
  });

  it("validates input and isolates owners; deleting hides the debt from lists and net worth", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const post = (b2: object) => as(app, a).post("/api/v1/finance/debts").send(b2);
    expect((await post({ direction: "owe", counterparty: " ", originalAmountMinor: 100 })).status).toBe(400);
    expect((await post({ direction: "owe", counterparty: "x", originalAmountMinor: 0 })).status).toBe(400);
    expect((await post({ direction: "lend", counterparty: "x", originalAmountMinor: 5 })).status).toBe(400);
    expect(
      (await post({ direction: "owe", counterparty: "x", originalAmountMinor: 5, dueDate: "soon" })).status,
    ).toBe(400);
    const d = await debt(a);
    expect((await pay(b, d.id, { amountMinor: 1 })).status).toBe(404);
    expect((await as(app, b).patch(`/api/v1/finance/debts/${d.id}`).send({ counterparty: "x" })).status).toBe(
      404,
    );
    expect((await as(app, b).delete(`/api/v1/finance/debts/${d.id}`)).status).toBe(404);
    expect((await as(app, b).get("/api/v1/finance/debts")).body.data).toEqual([]);
    await as(app, a).delete(`/api/v1/finance/debts/${d.id}`);
    expect((await as(app, a).get("/api/v1/finance/debts")).body.data).toEqual([]);
    expect((await as(app, a).get("/api/v1/finance/summary")).body.data.liabilitiesMinor).toBe(0);
  });
});

describe("savings goals", () => {
  const goal = async (u: U, body: Record<string, unknown> = {}) => {
    const res = await as(app, u)
      .post("/api/v1/finance/savings")
      .send({ name: "Emergency fund", targetAmountMinor: 100000, ...body });
    expect(res.status).toBe(201);
    return res.body.data as SavingsGoalDto;
  };
  const contribute = (u: U, id: string, body: Record<string, unknown>) =>
    as(app, u)
      .post(`/api/v1/finance/savings/${id}/contributions`)
      .send({ contributedAt: NOW, ...body });

  it("count only explicit contributions toward the target", async () => {
    const u = await makeUser();
    const g = await goal(u, { targetDate: "2027-06-01" });
    expect(g).toMatchObject({ savedMinor: 0, percent: 0, targetDate: "2027-06-01" });
    await contribute(u, g.id, { amountMinor: 25000, note: "Nov" });
    await contribute(u, g.id, { amountMinor: 25000 });
    const list = (await as(app, u).get("/api/v1/finance/savings")).body.data as SavingsGoalDto[];
    expect(list[0]).toMatchObject({ savedMinor: 50000, percent: 50 });
    expect(list[0]!.contributions).toHaveLength(2);
  });

  it("caps the percentage at 100 but keeps the exact saved amount", async () => {
    const u = await makeUser();
    const g = await goal(u, { targetAmountMinor: 1000 });
    await contribute(u, g.id, { amountMinor: 1500 });
    expect(
      ((await as(app, u).get("/api/v1/finance/savings")).body.data as SavingsGoalDto[])[0],
    ).toMatchObject({ savedMinor: 1500, percent: 100 });
  });

  it("can remove a contribution, edit and delete the goal; owners are isolated; input is validated", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const g = await goal(a);
    const c = (await contribute(a, g.id, { amountMinor: 500 })).body.data;
    expect((await contribute(b, g.id, { amountMinor: 5 })).status).toBe(404);
    expect((await contribute(a, g.id, { amountMinor: 0 })).status).toBe(400);
    expect(
      (await as(app, a).post("/api/v1/finance/savings").send({ name: " ", targetAmountMinor: 5 })).status,
    ).toBe(400);
    expect((await as(app, a).delete(`/api/v1/finance/savings/${g.id}/contributions/${c.id}`)).status).toBe(
      200,
    );
    expect(
      ((await as(app, a).get("/api/v1/finance/savings")).body.data as SavingsGoalDto[])[0]!.savedMinor,
    ).toBe(0);
    const edited = await as(app, a)
      .patch(`/api/v1/finance/savings/${g.id}`)
      .send({ name: "Rainy day", targetAmountMinor: 200000 });
    expect(edited.body.data).toMatchObject({ name: "Rainy day", targetAmountMinor: 200000 });
    expect((await as(app, b).delete(`/api/v1/finance/savings/${g.id}`)).status).toBe(404);
    expect((await as(app, a).delete(`/api/v1/finance/savings/${g.id}`)).status).toBe(200);
    expect((await as(app, a).get("/api/v1/finance/savings")).body.data).toEqual([]);
  });
});
