import type { AccountDto, FinanceCategoryDto, RecurringDto, TransactionDto } from "@lifeos/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

type U = Awaited<ReturnType<typeof makeUser>>;
const acct = async (u: U, name = "Cash") =>
  (await as(app, u).post("/api/v1/finance/accounts").send({ name, type: "cash" })).body.data as AccountDto;
const cat = async (u: U, name: string, kind: string) =>
  (await as(app, u).post("/api/v1/finance/categories").send({ name, kind })).body.data as FinanceCategoryDto;
const make = async (u: U, over: Record<string, unknown> = {}) => {
  const a = (over.accountId as string) ?? (await acct(u)).id;
  const res = await as(app, u)
    .post("/api/v1/finance/recurring")
    .send({
      type: "expense",
      accountId: a,
      amountMinor: 1500000,
      description: "House rent",
      dayOfMonth: 5,
      startDate: "2026-01-01",
      ...over,
    });
  return res;
};
const list = async (u: U) => (await as(app, u).get("/api/v1/finance/recurring")).body.data as RecurringDto[];
const txs = async (u: U) =>
  (await as(app, u).get("/api/v1/finance/transactions")).body.data.items as TransactionDto[];

describe("recurring transactions", () => {
  it("creates a monthly template with the first due date on or after the start", async () => {
    const u = await makeUser();
    const res = await make(u, { startDate: "2026-01-10", dayOfMonth: 5 });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      type: "expense",
      amountMinor: 1500000,
      description: "House rent",
      dayOfMonth: 5,
      nextDue: "2026-02-05",
      active: true,
      due: true, // long overdue relative to today
    });
  });

  it("marks future ones as not due yet, and paused ones as not due", async () => {
    const u = await makeUser();
    const a = await acct(u);
    const future = (await make(u, { accountId: a.id, startDate: "2099-01-01", description: "Later" })).body
      .data;
    expect(future.due).toBe(false);
    const paused = (await make(u, { accountId: a.id, description: "Paused" })).body.data;
    await as(app, u).patch(`/api/v1/finance/recurring/${paused.id}`).send({ active: false });
    const byName = Object.fromEntries((await list(u)).map((r) => [r.description, r]));
    expect(byName["Later"]!.due).toBe(false);
    expect(byName["Paused"]!.due).toBe(false);
  });

  it("records a normal transaction on the due date and moves to next month", async () => {
    const u = await makeUser();
    const r = (await make(u, { startDate: "2026-01-01", dayOfMonth: 5 })).body.data as RecurringDto;
    expect(r.nextDue).toBe("2026-01-05");
    const res = await as(app, u)
      .post(`/api/v1/finance/recurring/${r.id}/post`)
      .send({ dueDate: "2026-01-05" });
    expect(res.status).toBe(200);
    expect(res.body.data.recurring.nextDue).toBe("2026-02-05");
    expect(res.body.data.transaction).toMatchObject({
      type: "expense",
      amountMinor: 1500000,
      description: "House rent",
      occurredAt: "2026-01-05T06:00:00.000Z", // noon in Dhaka
    });
    expect(await txs(u)).toHaveLength(1);
  });

  it("lets you record a different amount this time without changing the template", async () => {
    const u = await makeUser();
    const r = (await make(u, { description: "Electricity" })).body.data as RecurringDto;
    const res = await as(app, u)
      .post(`/api/v1/finance/recurring/${r.id}/post`)
      .send({ dueDate: r.nextDue, amountMinor: 234500 });
    expect(res.body.data.transaction.amountMinor).toBe(234500);
    expect((await list(u))[0]!.amountMinor).toBe(1500000);
  });

  it("never records the same month twice, even on a repeat or a race", async () => {
    const u = await makeUser();
    const r = (await make(u)).body.data as RecurringDto;
    const send = () => as(app, u).post(`/api/v1/finance/recurring/${r.id}/post`).send({ dueDate: r.nextDue });
    const results = await Promise.all([send(), send(), send()]);
    expect(results.filter((x) => x.status === 200)).toHaveLength(1);
    expect(results.filter((x) => x.status === 409)).toHaveLength(2);
    expect(await txs(u)).toHaveLength(1);
    expect((await send()).status).toBe(409); // a later repeat of the old due date
  });

  it("skips a month without recording anything", async () => {
    const u = await makeUser();
    const r = (await make(u)).body.data as RecurringDto;
    const res = await as(app, u).post(`/api/v1/finance/recurring/${r.id}/skip`).send({ dueDate: r.nextDue });
    expect(res.status).toBe(200);
    expect(res.body.data.nextDue).toBe("2026-02-05");
    expect(await txs(u)).toHaveLength(0);
  });

  it("income uses an income category; wrong-kind and other users' accounts are rejected", async () => {
    const u = await makeUser();
    const other = await makeUser("b@example.test");
    const a = await acct(u);
    const food = await cat(u, "Food", "expense");
    const pay = await cat(u, "Salary", "income");
    const bad = await make(u, {
      type: "income",
      accountId: a.id,
      categoryId: food.id,
      description: "Salary",
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error.fields.categoryId).toBeTruthy();
    expect(
      (await make(u, { type: "income", accountId: a.id, categoryId: pay.id, description: "Salary" })).status,
    ).toBe(201);
    const foreign = await as(app, other)
      .post("/api/v1/finance/recurring")
      .send({ type: "expense", accountId: a.id, amountMinor: 100, description: "x", dayOfMonth: 1 });
    expect(foreign.status).toBe(404);
  });

  it("edits the template, deletes it, and keeps other users out", async () => {
    const u = await makeUser();
    const other = await makeUser("b@example.test");
    const r = (await make(u)).body.data as RecurringDto;
    const upd = await as(app, u)
      .patch(`/api/v1/finance/recurring/${r.id}`)
      .send({ amountMinor: 1600000, dayOfMonth: 7 });
    expect(upd.body.data).toMatchObject({ amountMinor: 1600000, dayOfMonth: 7 });
    expect((await as(app, other).get("/api/v1/finance/recurring")).body.data).toEqual([]);
    expect((await as(app, other).delete(`/api/v1/finance/recurring/${r.id}`)).status).toBe(404);
    expect((await as(app, u).delete(`/api/v1/finance/recurring/${r.id}`)).status).toBe(200);
    expect(await list(u)).toEqual([]);
  });

  it("validates input", async () => {
    const u = await makeUser();
    const a = await acct(u);
    for (const over of [{ dayOfMonth: 0 }, { amountMinor: 0 }, { description: " " }, { startDate: "nope" }])
      expect((await make(u, { accountId: a.id, ...over })).status).toBe(400);
  });
});
