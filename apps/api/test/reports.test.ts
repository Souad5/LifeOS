import type { ReportsDto } from "@lifeos/shared";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { addDays, todayIn } from "../src/modules/tasks/series";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

type U = Awaited<ReturnType<typeof makeUser>>;
const get = async (u: U, q = "") => {
  const res = await as(app, u).get(`/api/v1/reports${q}`);
  expect(res.status).toBe(200);
  return res.body.data as ReportsDto;
};
const thisMonth = () => todayIn("Asia/Dhaka").slice(0, 7);
const monthsAgo = (n: number) => {
  const [y, m] = thisMonth().split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 - n, 15, 6));
  return d;
};
const seedFinance = async (u: U) => {
  const a = (await as(app, u).post("/api/v1/finance/accounts").send({ name: "Cash", type: "cash" })).body
    .data;
  const food = (await as(app, u).post("/api/v1/finance/categories").send({ name: "Food", kind: "expense" }))
    .body.data;
  const post = (type: string, amountMinor: number, at: Date, categoryId?: string) =>
    as(app, u)
      .post("/api/v1/finance/transactions")
      .send({ type, accountId: a.id, amountMinor, occurredAt: at.toISOString(), categoryId });
  await post("income", 5000000, monthsAgo(0));
  await post("expense", 1000000, monthsAgo(0), food.id);
  await post("refund", 100000, monthsAgo(0), food.id);
  await post("expense", 700000, monthsAgo(1)); // uncategorised, no income that month
  return { food };
};

describe("reports", () => {
  it("requires sign-in and validates months", async () => {
    expect((await request(app).get("/api/v1/reports")).status).toBe(401);
    const u = await makeUser();
    expect((await as(app, u).get("/api/v1/reports?months=0")).status).toBe(400);
    expect((await as(app, u).get("/api/v1/reports?months=13")).status).toBe(400);
  });

  it("gives one row per month, oldest first, using the same income/expense rules as Finance", async () => {
    const u = await makeUser();
    await seedFinance(u);
    const r = await get(u, "?months=3");
    expect(r.months.map((m) => m.month)).toEqual([
      monthsAgo(2).toISOString().slice(0, 7),
      monthsAgo(1).toISOString().slice(0, 7),
      thisMonth(),
    ]);
    expect(r.months[2]).toMatchObject({
      incomeMinor: 5000000,
      expensesMinor: 900000, // refunds reduce expenses
      netMinor: 4100000,
      savingsRate: 0.82,
    });
    expect(r.months[1]).toMatchObject({ incomeMinor: 0, expensesMinor: 700000, savingsRate: null });
    expect(r.months[0]).toMatchObject({ incomeMinor: 0, expensesMinor: 0, netMinor: 0 });
  });

  it("ranks spending categories across the months, with uncategorised named", async () => {
    const u = await makeUser();
    await seedFinance(u);
    const r = await get(u, "?months=3");
    expect(r.topCategories).toEqual([
      expect.objectContaining({ name: "Food", amountMinor: 900000 }),
      expect.objectContaining({ name: "Uncategorized", amountMinor: 700000, categoryId: null }),
    ]);
  });

  it("counts completed tasks per week for the last 8 weeks and the overdue ones now", async () => {
    const u = await makeUser();
    const mk = async (title: string, extra: object = {}) =>
      (
        await as(app, u)
          .post("/api/v1/tasks")
          .send({ title, ...extra })
      ).body.data.id as string;
    const done = async (id: string, at: Date) =>
      db.task.update({ where: { id }, data: { status: "COMPLETED", completedAt: at } });
    await done(await mk("a"), new Date());
    await done(await mk("b"), new Date());
    await done(await mk("c"), new Date(Date.now() - 8 * 7 * 86_400_000 * 2)); // far outside the window
    await mk("late", { dueAt: new Date(Date.now() - 86_400_000).toISOString() });
    const r = await get(u);
    expect(r.tasks.completedByWeek).toHaveLength(8);
    expect(r.tasks.completedByWeek.at(-1)!.completed).toBe(2);
    expect(r.tasks.totalCompleted).toBe(2);
    expect(r.tasks.overdueNow).toBe(1);
    const starts = r.tasks.completedByWeek.map((w) => w.weekStart);
    expect(starts).toEqual([...starts].sort());
    // Saturday-start weeks (the default): every start is a Saturday.
    for (const s of starts) expect(new Date(`${s}T00:00:00Z`).getUTCDay()).toBe(6);
    expect(addDays(starts.at(-1)!, 6) >= todayIn("Asia/Dhaka")).toBe(true);
  });

  it("lists habits with 30-day adherence and streaks", async () => {
    const u = await makeUser();
    const h = (await as(app, u).post("/api/v1/habits").send({ title: "Read" })).body.data;
    await as(app, u)
      .put(`/api/v1/habits/${h.id}/logs/${todayIn("Asia/Dhaka")}`)
      .send({ status: "completed" });
    const r = await get(u);
    expect(r.habits).toEqual([
      expect.objectContaining({ id: h.id, title: "Read", currentStreak: 1, adherence: 1 }),
    ]);
  });

  it("only reports your own data", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    await seedFinance(a);
    await as(app, a).post("/api/v1/habits").send({ title: "Read" });
    const r = await get(b);
    expect(r.months.every((m) => m.incomeMinor === 0 && m.expensesMinor === 0)).toBe(true);
    expect(r.topCategories).toEqual([]);
    expect(r.habits).toEqual([]);
  });
});
