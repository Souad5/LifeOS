import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { runIdempotent } from "../src/lib/idempotency";
import { db, makeUser, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

describe("runIdempotent", () => {
  it("executes once and replays the stored response on retry", async () => {
    const u = await makeUser();
    let runs = 0;
    const call = () =>
      runIdempotent(
        db,
        { userId: u.user.id, key: "k1", operation: "test.create", payload: { a: 1 } },
        async () => {
          runs++;
          return { status: 201, body: { id: "abc" } };
        },
      );
    const first = await call();
    const second = await call();
    expect(runs).toBe(1);
    expect(first.replayed).toBe(false);
    expect(second).toMatchObject({ replayed: true, status: 201, body: { id: "abc" } });
  });

  it("collapses concurrent retries into a single execution", async () => {
    const u = await makeUser();
    let runs = 0;
    const call = () =>
      runIdempotent(db, { userId: u.user.id, key: "race", operation: "op", payload: {} }, async () => {
        runs++;
        await new Promise((r) => setTimeout(r, 100));
        return { status: 201, body: { ok: true } };
      });
    const results = await Promise.all([call(), call(), call()]);
    expect(runs).toBe(1);
    expect(results.filter((r) => r.replayed)).toHaveLength(2);
  });

  it("rejects reuse of a key with a different payload", async () => {
    const u = await makeUser();
    const run = (payload: unknown) =>
      runIdempotent(db, { userId: u.user.id, key: "k2", operation: "op", payload }, async () => ({
        status: 201,
        body: {},
      }));
    await run({ amount: 100 });
    await expect(run({ amount: 999 })).rejects.toMatchObject({ code: "IDEMPOTENCY_KEY_REUSED" });
  });

  it("a failed operation leaves no key behind, so a retry can succeed", async () => {
    const u = await makeUser();
    const opts = { userId: u.user.id, key: "k3", operation: "op", payload: {} };
    await expect(
      runIdempotent(db, opts, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await db.idempotencyKey.count()).toBe(0);
    const retry = await runIdempotent(db, opts, async () => ({ status: 201, body: { ok: 1 } }));
    expect(retry.replayed).toBe(false);
  });

  it("keys are scoped per user", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    let runs = 0;
    for (const u of [a, b]) {
      await runIdempotent(db, { userId: u.user.id, key: "same", operation: "op", payload: {} }, async () => {
        runs++;
        return { status: 200, body: {} };
      });
    }
    expect(runs).toBe(2);
  });
});
