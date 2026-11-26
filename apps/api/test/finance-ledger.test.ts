import type { AccountDto, FinanceCategoryDto, TransactionDto } from "@lifeos/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

type U = Awaited<ReturnType<typeof makeUser>>;
const NOW = "2026-11-15T06:00:00.000Z";
const acct = async (u: U, name = "Cash", openingBalanceMinor = 0, type = "cash") => {
  const res = await as(app, u).post("/api/v1/finance/accounts").send({ name, type, openingBalanceMinor });
  expect(res.status).toBe(201);
  return res.body.data as AccountDto;
};
const cat = async (u: U, name = "Food", kind = "expense") =>
  (await as(app, u).post("/api/v1/finance/categories").send({ name, kind })).body.data as FinanceCategoryDto;
const tx = (u: U, body: Record<string, unknown>) =>
  as(app, u)
    .post("/api/v1/finance/transactions")
    .send({ occurredAt: NOW, ...body });
const balance = async (u: U, id: string) =>
  ((await as(app, u).get("/api/v1/finance/accounts")).body.data as AccountDto[]).find((a) => a.id === id)!
    .balanceMinor;
const total = async (u: U) =>
  ((await as(app, u).get("/api/v1/finance/accounts")).body.data as AccountDto[]).reduce(
    (s, a) => s + a.balanceMinor,
    0,
  );

describe("accounts", () => {
  it("creates with an opening balance (may be negative) and derives the balance", async () => {
    const u = await makeUser();
    const a = await acct(u, "bKash", 150000, "mobile_wallet");
    expect(a).toMatchObject({
      name: "bKash",
      type: "mobile_wallet",
      currency: "BDT",
      openingBalanceMinor: 150000,
      balanceMinor: 150000,
      archived: false,
    });
    const od = await acct(u, "Overdrawn", -25000, "bank");
    expect(od.balanceMinor).toBe(-25000);
  });

  it("validates name, type and amounts; duplicate names (case-insensitive) are 409", async () => {
    const u = await makeUser();
    const post = (b: object) => as(app, u).post("/api/v1/finance/accounts").send(b);
    expect((await post({ name: " ", type: "cash" })).status).toBe(400);
    expect((await post({ name: "x", type: "crypto" })).status).toBe(400);
    expect((await post({ name: "x", type: "cash", openingBalanceMinor: 1.5 })).status).toBe(400);
    await post({ name: "Wallet", type: "cash" });
    expect((await post({ name: "wallet", type: "bank" })).status).toBe(409);
  });

  it("isolates owners: other owner's account is 404 and absent from lists", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const acc = await acct(a);
    expect((await as(app, b).patch(`/api/v1/finance/accounts/${acc.id}`).send({ name: "x" })).status).toBe(
      404,
    );
    expect((await as(app, b).delete(`/api/v1/finance/accounts/${acc.id}`)).status).toBe(404);
    expect((await as(app, b).get("/api/v1/finance/accounts")).body.data).toEqual([]);
    expect((await as(app, a).patch("/api/v1/finance/accounts/nope").send({ name: "x" })).status).toBe(404);
  });

  it("archives (no new transactions) and only deletes accounts with no history", async () => {
    const u = await makeUser();
    const used = await acct(u, "Used");
    const empty = await acct(u, "Empty");
    await tx(u, { type: "income", accountId: used.id, amountMinor: 1000 });
    expect((await as(app, u).delete(`/api/v1/finance/accounts/${used.id}`)).status).toBe(409);
    expect((await as(app, u).delete(`/api/v1/finance/accounts/${empty.id}`)).status).toBe(200);
    await as(app, u).patch(`/api/v1/finance/accounts/${used.id}`).send({ archived: true });
    expect((await tx(u, { type: "income", accountId: used.id, amountMinor: 1 })).status).toBe(409);
    const all = (await as(app, u).get("/api/v1/finance/accounts?includeArchived=true")).body
      .data as AccountDto[];
    expect(all.find((x) => x.id === used.id)).toMatchObject({ archived: true, balanceMinor: 1000 });
    expect(
      ((await as(app, u).get("/api/v1/finance/accounts")).body.data as AccountDto[]).map((x) => x.id),
    ).not.toContain(used.id);
  });

  it("editing the opening balance changes the derived balance and nothing else", async () => {
    const u = await makeUser();
    const a = await acct(u, "Cash", 1000);
    await tx(u, { type: "expense", accountId: a.id, amountMinor: 300 });
    await as(app, u).patch(`/api/v1/finance/accounts/${a.id}`).send({ openingBalanceMinor: 5000 });
    expect(await balance(u, a.id)).toBe(4700);
  });
});

describe("finance categories", () => {
  it("are per user and kind, unique case-insensitively, and can't be deleted while used", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const food = await cat(a, "Food", "expense");
    await cat(b, "Food", "expense"); // same name, other user: fine
    expect(
      (await as(app, a).post("/api/v1/finance/categories").send({ name: "food", kind: "expense" })).status,
    ).toBe(409);
    expect(
      (await as(app, a).post("/api/v1/finance/categories").send({ name: "Food", kind: "income" })).status,
    ).toBe(201); // other kind: fine
    const acc = await acct(a);
    await tx(a, { type: "expense", accountId: acc.id, categoryId: food.id, amountMinor: 500 });
    expect((await as(app, a).delete(`/api/v1/finance/categories/${food.id}`)).status).toBe(409);
    expect((await as(app, b).patch(`/api/v1/finance/categories/${food.id}`).send({ name: "x" })).status).toBe(
      404,
    );
    expect(
      (
        (await as(app, a).get("/api/v1/finance/categories?kind=income")).body.data as FinanceCategoryDto[]
      ).every((c) => c.kind === "income"),
    ).toBe(true);
  });
});

describe("income, expense and refund move the balance exactly once", () => {
  it("add expense lowers the balance; edit replaces the old amount; delete restores it", async () => {
    const u = await makeUser();
    const a = await acct(u, "Cash", 100000);
    const food = await cat(u);
    const t = (await tx(u, { type: "expense", accountId: a.id, categoryId: food.id, amountMinor: 25050 }))
      .body.data as TransactionDto;
    expect(t).toMatchObject({ type: "expense", amountMinor: 25050, categoryId: food.id });
    expect(await balance(u, a.id)).toBe(74950);
    await as(app, u).patch(`/api/v1/finance/transactions/${t.id}`).send({ amountMinor: 10000 });
    expect(await balance(u, a.id)).toBe(90000); // old 25050 removed, new 10000 applied once
    expect((await as(app, u).delete(`/api/v1/finance/transactions/${t.id}`)).status).toBe(200);
    expect(await balance(u, a.id)).toBe(100000);
    expect((await as(app, u).get(`/api/v1/finance/transactions/${t.id}`)).status).toBe(404);
  });

  it("income raises and a refund raises the balance too", async () => {
    const u = await makeUser();
    const a = await acct(u, "Bank", 0, "bank");
    const salary = await cat(u, "Salary", "income");
    const food = await cat(u, "Food", "expense");
    await tx(u, { type: "income", accountId: a.id, categoryId: salary.id, amountMinor: 5000000 });
    await tx(u, { type: "expense", accountId: a.id, categoryId: food.id, amountMinor: 120000 });
    await tx(u, { type: "refund", accountId: a.id, categoryId: food.id, amountMinor: 20000 });
    expect(await balance(u, a.id)).toBe(5000000 - 120000 + 20000);
  });

  it("moving a transaction to another account moves its effect", async () => {
    const u = await makeUser();
    const a = await acct(u, "A", 1000);
    const b = await acct(u, "B", 1000);
    const t = (await tx(u, { type: "expense", accountId: a.id, amountMinor: 400 })).body
      .data as TransactionDto;
    await as(app, u).patch(`/api/v1/finance/transactions/${t.id}`).send({ accountId: b.id });
    expect([await balance(u, a.id), await balance(u, b.id)]).toEqual([1000, 600]);
  });

  it("uses exact integers: ten payments of 10 paisa are exactly 100 paisa", async () => {
    const u = await makeUser();
    const a = await acct(u, "Cash", 0);
    for (let i = 0; i < 10; i++) await tx(u, { type: "income", accountId: a.id, amountMinor: 10 });
    expect(await balance(u, a.id)).toBe(100);
  });

  it("rejects zero, negative, fractional and absurd amounts, and bad dates", async () => {
    const u = await makeUser();
    const a = await acct(u);
    for (const amountMinor of [0, -5, 10.5, 10_000_000_000_001, "12"]) {
      expect((await tx(u, { type: "expense", accountId: a.id, amountMinor })).status).toBe(400);
    }
    expect(
      (await tx(u, { type: "expense", accountId: a.id, amountMinor: 5, occurredAt: "yesterday" })).status,
    ).toBe(400);
    expect((await tx(u, { type: "transfer_out", accountId: a.id, amountMinor: 5 })).status).toBe(400);
    expect(await db.transaction.count()).toBe(0);
  });

  it("category must exist, belong to you, and match the type (income vs expense)", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const acc = await acct(a);
    const food = await cat(a, "Food", "expense");
    const salary = await cat(a, "Salary", "income");
    const theirs = await cat(b, "Theirs", "expense");
    expect(
      (await tx(a, { type: "income", accountId: acc.id, categoryId: food.id, amountMinor: 5 })).status,
    ).toBe(400);
    expect(
      (await tx(a, { type: "expense", accountId: acc.id, categoryId: salary.id, amountMinor: 5 })).status,
    ).toBe(400);
    expect(
      (await tx(a, { type: "expense", accountId: acc.id, categoryId: theirs.id, amountMinor: 5 })).status,
    ).toBe(404);
    expect(
      (await tx(a, { type: "expense", accountId: acc.id, categoryId: food.id, amountMinor: 5 })).status,
    ).toBe(201);
    expect((await tx(a, { type: "expense", accountId: acc.id, amountMinor: 5 })).status).toBe(201); // uncategorised is allowed
  });

  it("another owner's account and transaction are 404", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const acc = await acct(a);
    const t = (await tx(a, { type: "income", accountId: acc.id, amountMinor: 5 })).body
      .data as TransactionDto;
    expect((await tx(b, { type: "income", accountId: acc.id, amountMinor: 5 })).status).toBe(404);
    for (const method of ["get", "delete"] as const) {
      expect((await as(app, b)[method](`/api/v1/finance/transactions/${t.id}`)).status).toBe(404);
    }
    expect(
      (await as(app, b).patch(`/api/v1/finance/transactions/${t.id}`).send({ amountMinor: 9 })).status,
    ).toBe(404);
    expect(await balance(a, acc.id)).toBe(5);
  });

  it("create with the same Idempotency-Key twice records one transaction; a different payload is rejected", async () => {
    const u = await makeUser();
    const a = await acct(u);
    const send = (amountMinor: number) =>
      as(app, u)
        .post("/api/v1/finance/transactions")
        .set("Idempotency-Key", "k-1")
        .send({ type: "expense", accountId: a.id, amountMinor, occurredAt: NOW });
    const [r1, r2] = [await send(700), await send(700)];
    expect(r2.body.data.id).toBe(r1.body.data.id);
    expect(await db.transaction.count()).toBe(1);
    expect(await balance(u, a.id)).toBe(-700);
    expect((await send(800)).status).toBe(422);
  });
});

describe("transfers", () => {
  it("move money between owned accounts: two legs, no change in total owned funds", async () => {
    const u = await makeUser();
    const a = await acct(u, "Cash", 100000);
    const b = await acct(u, "bKash", 5000, "mobile_wallet");
    const before = await total(u);
    const res = await as(app, u)
      .post("/api/v1/finance/transfers")
      .send({ fromAccountId: a.id, toAccountId: b.id, amountMinor: 30000, occurredAt: NOW });
    expect(res.status).toBe(201);
    const legs = res.body.data as TransactionDto[];
    expect(legs.map((l) => l.type).sort()).toEqual(["transfer_in", "transfer_out"]);
    expect(legs[0]!.transferGroupId).toBe(legs[1]!.transferGroupId);
    expect([await balance(u, a.id), await balance(u, b.id)]).toEqual([70000, 35000]);
    expect(await total(u)).toBe(before);
  });

  it("same account, other owner's account and archived accounts are rejected with no partial write", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const x = await acct(a, "X", 1000);
    const y = await acct(a, "Y", 1000);
    const theirs = await acct(b, "Theirs", 1000);
    const post = (body: object) =>
      as(app, a)
        .post("/api/v1/finance/transfers")
        .send({ occurredAt: NOW, amountMinor: 100, ...body });
    expect((await post({ fromAccountId: x.id, toAccountId: x.id })).status).toBe(400);
    expect((await post({ fromAccountId: x.id, toAccountId: theirs.id })).status).toBe(404);
    await as(app, a).patch(`/api/v1/finance/accounts/${y.id}`).send({ archived: true });
    expect((await post({ fromAccountId: x.id, toAccountId: y.id })).status).toBe(409);
    expect(await db.transaction.count()).toBe(0); // atomic: no stray source leg
    expect(await balance(a, x.id)).toBe(1000);
  });

  it("a retried transfer (same Idempotency-Key) is applied once", async () => {
    const u = await makeUser();
    const a = await acct(u, "A", 10000);
    const b = await acct(u, "B", 0);
    const send = () =>
      as(app, u)
        .post("/api/v1/finance/transfers")
        .set("Idempotency-Key", "t-1")
        .send({ fromAccountId: a.id, toAccountId: b.id, amountMinor: 4000, occurredAt: NOW });
    await send();
    await send();
    expect(await db.transaction.count()).toBe(2);
    expect([await balance(u, a.id), await balance(u, b.id)]).toEqual([6000, 4000]);
  });

  it("editing a transfer updates both legs; deleting it removes both and restores balances", async () => {
    const u = await makeUser();
    const a = await acct(u, "A", 10000);
    const b = await acct(u, "B", 0);
    const legs = (
      await as(app, u)
        .post("/api/v1/finance/transfers")
        .send({ fromAccountId: a.id, toAccountId: b.id, amountMinor: 4000, occurredAt: NOW })
    ).body.data as TransactionDto[];
    const group = legs[0]!.transferGroupId!;
    const edited = await as(app, u).patch(`/api/v1/finance/transfers/${group}`).send({ amountMinor: 1500 });
    expect(edited.status).toBe(200);
    expect([await balance(u, a.id), await balance(u, b.id)]).toEqual([8500, 1500]);
    expect((await as(app, u).delete(`/api/v1/finance/transfers/${group}`)).status).toBe(200);
    expect([await balance(u, a.id), await balance(u, b.id)]).toEqual([10000, 0]);
    expect((await as(app, u).delete(`/api/v1/finance/transfers/${group}`)).status).toBe(404);
  });

  it("single legs of a transfer can't be edited or deleted on their own", async () => {
    const u = await makeUser();
    const a = await acct(u, "A", 10000);
    const b = await acct(u, "B", 0);
    const legs = (
      await as(app, u)
        .post("/api/v1/finance/transfers")
        .send({ fromAccountId: a.id, toAccountId: b.id, amountMinor: 4000, occurredAt: NOW })
    ).body.data as TransactionDto[];
    expect(
      (await as(app, u).patch(`/api/v1/finance/transactions/${legs[0]!.id}`).send({ amountMinor: 1 })).status,
    ).toBe(409);
    expect((await as(app, u).delete(`/api/v1/finance/transactions/${legs[0]!.id}`)).status).toBe(409);
  });
});

describe("listing", () => {
  it("filters by account, category, type and date range; hides deleted; paginates stably", async () => {
    const u = await makeUser();
    const a = await acct(u, "A", 0);
    const b = await acct(u, "B", 0);
    const food = await cat(u);
    await tx(u, {
      type: "expense",
      accountId: a.id,
      categoryId: food.id,
      amountMinor: 1,
      occurredAt: "2026-11-01T00:00:00.000Z",
    });
    await tx(u, { type: "expense", accountId: b.id, amountMinor: 2, occurredAt: "2026-11-10T00:00:00.000Z" });
    await tx(u, { type: "income", accountId: a.id, amountMinor: 3, occurredAt: "2026-11-20T00:00:00.000Z" });
    const dead = (await tx(u, { type: "income", accountId: a.id, amountMinor: 4 })).body
      .data as TransactionDto;
    await as(app, u).delete(`/api/v1/finance/transactions/${dead.id}`);
    const list = async (qs: string) =>
      (await as(app, u).get(`/api/v1/finance/transactions${qs}`)).body.data as {
        items: TransactionDto[];
        nextCursor: string | null;
      };
    expect((await list("")).items).toHaveLength(3);
    expect((await list(`?accountId=${b.id}`)).items.map((t) => t.amountMinor)).toEqual([2]);
    expect((await list(`?categoryId=${food.id}`)).items.map((t) => t.amountMinor)).toEqual([1]);
    expect((await list("?type=income")).items.map((t) => t.amountMinor)).toEqual([3]);
    expect(
      (await list("?from=2026-11-05T00:00:00.000Z&to=2026-11-15T00:00:00.000Z")).items.map(
        (t) => t.amountMinor,
      ),
    ).toEqual([2]);
    const p1 = await list("?limit=2");
    const p2 = await list(`?limit=2&cursor=${p1.nextCursor}`);
    expect(new Set([...p1.items, ...p2.items].map((t) => t.id)).size).toBe(3);
    expect((await as(app, u).get("/api/v1/finance/transactions?cursor=abc")).status).toBe(400);
    // newest first
    expect(p1.items[0]!.amountMinor).toBe(3);
  });

  it("requires authentication", async () => {
    const res = await (await import("supertest")).default(app).get("/api/v1/finance/accounts");
    expect(res.status).toBe(401);
  });
});
