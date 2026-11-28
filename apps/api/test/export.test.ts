import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

type U = Awaited<ReturnType<typeof makeUser>>;
const NOW = "2026-11-15T06:00:00.000Z"; // 12:00 in Dhaka
const seed = async (u: U) => {
  const a = (
    await as(app, u)
      .post("/api/v1/finance/accounts")
      .send({ name: "Cash", type: "cash", openingBalanceMinor: 100000 })
  ).body.data;
  const c = (await as(app, u).post("/api/v1/finance/categories").send({ name: "Food", kind: "expense" })).body
    .data;
  await as(app, u).post("/api/v1/finance/transactions").send({
    type: "expense",
    accountId: a.id,
    categoryId: c.id,
    amountMinor: 125050,
    occurredAt: NOW,
    description: 'Lunch, "special"',
  });
  await as(app, u).post("/api/v1/tasks").send({ title: "Pay rent" });
  await as(app, u)
    .post("/api/v1/habits")
    .send({ title: "Prayer", trackingType: "quantity", targetValue: 5, unit: "prayers" });
  await as(app, u).post("/api/v1/holidays").send({ date: "2026-12-16", name: "Victory Day" });
};

describe("full backup", () => {
  it("requires sign-in", async () => {
    expect((await request(app).get("/api/v1/export")).status).toBe(401);
  });

  it("downloads everything you own as a JSON file, with money as exact paisa and no secrets", async () => {
    const u = await makeUser();
    await seed(u);
    const res = await as(app, u).get("/api/v1/export");
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toMatch(
      /^attachment; filename="sk-life-backup-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    expect(res.headers["cache-control"]).toMatch(/no-store/);
    const d = JSON.parse(res.text);
    expect(d.app).toBe("Sk-Life");
    expect(d.version).toBe(1);
    expect(d.data.tasks.map((t: { title: string }) => t.title)).toEqual(["Pay rent"]);
    expect(d.data.habits[0]).toMatchObject({ title: "Prayer", targetValue: 5 });
    expect(d.data.holidays[0]).toMatchObject({ name: "Victory Day" });
    expect(d.data.accounts[0].openingBalanceMinor).toBe("100000"); // BigInt as an exact string
    expect(d.data.transactions[0].amountMinor).toBe("125050");
    expect(d.data.preferences.weekendDays).toEqual([5, 6]);
    expect(res.text).not.toMatch(/passwordHash|tokenHash|csrfToken|argon2/i);
  });

  it("never includes another user's data", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    await seed(a);
    const d = JSON.parse((await as(app, b).get("/api/v1/export")).text);
    expect(d.data.tasks).toEqual([]);
    expect(d.data.transactions).toEqual([]);
    expect(d.data.holidays).toEqual([]);
  });
});

describe("transactions CSV", () => {
  it("exports readable rows: local date, taka amount, names, quoted commas and quotes", async () => {
    const u = await makeUser();
    await seed(u);
    const res = await as(app, u).get("/api/v1/export/transactions.csv");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/csv/);
    expect(res.headers["content-disposition"]).toMatch(/attachment; filename="sk-life-transactions-/);
    const lines = res.text
      .replace(/^\uFEFF/, "")
      .trim()
      .split("\r\n");
    expect(lines[0]).toBe("Date,Time,Type,Amount (BDT),Account,Category,Description");
    expect(lines[1]).toBe('2026-11-15,12:00,expense,1250.50,Cash,Food,"Lunch, ""special"""');
  });

  it("neutralises spreadsheet formulas in text cells", async () => {
    const u = await makeUser();
    const a = (await as(app, u).post("/api/v1/finance/accounts").send({ name: "Cash", type: "cash" })).body
      .data;
    await as(app, u).post("/api/v1/finance/transactions").send({
      type: "expense",
      accountId: a.id,
      amountMinor: 100,
      occurredAt: NOW,
      description: '=HYPERLINK("http://evil")',
    });
    const res = await as(app, u).get("/api/v1/export/transactions.csv");
    expect(res.text).toContain("'=HYPERLINK");
    expect(res.text).not.toMatch(/,=HYPERLINK/);
  });

  it("leaves out deleted transactions", async () => {
    const u = await makeUser();
    await seed(u);
    const tx = (await db.transaction.findFirstOrThrow()).id;
    await as(app, u).delete(`/api/v1/finance/transactions/${tx}`);
    const res = await as(app, u).get("/api/v1/export/transactions.csv");
    expect(
      res.text
        .replace(/^\uFEFF/, "")
        .trim()
        .split("\r\n"),
    ).toHaveLength(1);
  });
});
