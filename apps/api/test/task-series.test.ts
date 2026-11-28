import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

type U = Awaited<ReturnType<typeof makeUser>>;
const dhakaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
const plus = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const ymd = (d: Date | null) => d!.toISOString().slice(0, 10);

const mkSeries = async (u: U, rule: object = { kind: "daily" }, extra: object = {}) => {
  const res = await as(app, u)
    .post("/api/v1/tasks")
    .send({
      title: "Standup",
      priority: "low",
      recurrence: { rule, localTime: "09:00", startDate: dhakaToday() },
      ...extra,
    });
  expect(res.status).toBe(201);
  return res.body.data as { id: string; seriesId: string; occurrenceDate: string; dueAt: string };
};
const rows = (seriesId?: string) =>
  db.task.findMany({ where: seriesId ? { seriesId } : {}, orderBy: { occurrenceDate: "asc" } });
const nth = async (n: number, seriesId: string) => (await rows(seriesId))[n]!;

describe("generation", () => {
  it("creating a recurring task generates today + the next 60 days once", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    const all = await rows(first.seriesId);
    expect(all).toHaveLength(61);
    expect(first.occurrenceDate).toBe(dhakaToday());
    expect(first.dueAt).toBe(`${dhakaToday()}T03:00:00.000Z`); // 09:00 Asia/Dhaka
  });

  it("listing twice does not add rows", async () => {
    const u = await makeUser();
    await mkSeries(u);
    await as(app, u).get("/api/v1/tasks?limit=100");
    await as(app, u).get("/api/v1/tasks?limit=100");
    expect(await db.task.count()).toBe(61);
  });

  it("20 concurrent list calls restore missing rows with exactly one per occurrence date", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    const doomed = (await rows(first.seriesId)).slice(10).map((r) => r.id);
    await db.task.deleteMany({ where: { id: { in: doomed } } });
    const res = await Promise.all(Array.from({ length: 20 }, () => as(app, u).get("/api/v1/tasks?limit=1")));
    expect(res.every((r) => r.status === 200)).toBe(true);
    const all = await rows(first.seriesId);
    expect(all).toHaveLength(61);
    expect(new Set(all.map((r) => ymd(r.occurrenceDate))).size).toBe(61);
  });

  it("count=3 never exceeds 3 rows across repeated generation", async () => {
    const u = await makeUser();
    const first = await mkSeries(u, { kind: "daily", count: 3 });
    await as(app, u).get("/api/v1/tasks");
    await as(app, u).get("/api/v1/tasks");
    expect(await rows(first.seriesId)).toHaveLength(3);
  });

  it("series stops at until (inclusive)", async () => {
    const u = await makeUser();
    const first = await mkSeries(u, { kind: "daily", until: plus(dhakaToday(), 4) });
    expect(await rows(first.seriesId)).toHaveLength(5);
  });

  it("rejects a rule that yields no occurrences", async () => {
    const u = await makeUser();
    const res = await as(app, u)
      .post("/api/v1/tasks")
      .send({
        title: "x",
        recurrence: {
          rule: { kind: "daily", until: plus(dhakaToday(), -3) },
          localTime: "09:00",
          startDate: plus(dhakaToday(), -10),
        },
      });
    expect(res.status).toBe(400);
  });

  it("completing an occurrence leaves siblings open", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    await as(app, u).post(`/api/v1/tasks/${first.id}/complete`);
    const all = await rows(first.seriesId);
    expect(all.filter((r) => r.status === "COMPLETED")).toHaveLength(1);
    expect(all.filter((r) => r.status === "TODO")).toHaveLength(60);
  });

  it("user timezone change does not move generated rows; series keeps its own timezone", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    const before = (await rows(first.seriesId)).map((r) => r.dueAt!.toISOString());
    await as(app, u).patch("/api/v1/settings").send({ timezone: "Europe/London" });
    await as(app, u).get("/api/v1/tasks");
    expect((await rows(first.seriesId)).map((r) => r.dueAt!.toISOString())).toEqual(before);
    expect((await db.taskSeries.findUniqueOrThrow({ where: { id: first.seriesId } })).timezone).toBe(
      "Asia/Dhaka",
    );
  });
});

describe("grouping repeats in the task list", () => {
  const list = async (u: U, qs = "") =>
    (await as(app, u).get(`/api/v1/tasks?limit=100${qs}`)).body.data.items as {
      id: string;
      title: string;
      seriesId: string | null;
      occurrenceDate: string | null;
      status: string;
      seriesSummary: string | null;
    }[];

  it("groupRepeats shows one row per series (its next open occurrence) and leaves one-off tasks alone", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    await as(app, u)
      .post("/api/v1/tasks")
      .send({ title: "One-off", dueAt: `${plus(dhakaToday(), 45)}T05:00:00.000Z` });
    await as(app, u).post("/api/v1/tasks").send({ title: "No date" });
    expect((await list(u)).filter((t) => t.seriesId)).toHaveLength(61); // default is unchanged
    const grouped = await list(u, "&groupRepeats=true");
    const repeats = grouped.filter((t) => t.seriesId);
    expect(repeats).toHaveLength(1);
    expect(repeats[0]).toMatchObject({
      seriesId: first.seriesId,
      occurrenceDate: dhakaToday(),
      seriesSummary: "Every day at 09:00",
    });
    expect(grouped.map((t) => t.title)).toEqual(expect.arrayContaining(["One-off", "No date"]));
  });

  it("each series gets its own row", async () => {
    const u = await makeUser();
    await mkSeries(u);
    await mkSeries(u, { kind: "weekdays", days: [0, 1, 2, 3, 4, 5, 6] }, { title: "Stretch" });
    const repeats = (await list(u, "&groupRepeats=true")).filter((t) => t.seriesId);
    expect(new Set(repeats.map((t) => t.seriesId)).size).toBe(2);
    expect(repeats).toHaveLength(2);
  });

  it("completing the shown occurrence reveals the next one; completed history is listed normally", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    await as(app, u).post(`/api/v1/tasks/${first.id}/complete`);
    const open = (await list(u, "&groupRepeats=true&status=todo")).filter((t) => t.seriesId);
    expect(open).toHaveLength(1);
    expect(open[0]!.occurrenceDate).toBe(plus(dhakaToday(), 1));
    const done = (await list(u, "&groupRepeats=true&status=completed")).filter((t) => t.seriesId);
    expect(done.map((t) => t.id)).toEqual([first.id]);
  });

  it("an overdue earlier occurrence is the one shown, so it can't hide", async () => {
    const u = await makeUser();
    const first = await mkSeries(u, { kind: "daily" }, {});
    // Make today's occurrence overdue by moving its due time into the past; it is still the earliest open one.
    await db.task.update({ where: { id: first.id }, data: { dueAt: new Date("2020-01-01T00:00:00Z") } });
    const shown = (await list(u, "&groupRepeats=true")).filter((t) => t.seriesId);
    expect(shown.map((t) => t.id)).toEqual([first.id]);
  });

  it("deleted occurrences and other owners' series are never shown", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const first = await mkSeries(a);
    await mkSeries(b);
    await as(app, a).delete(`/api/v1/tasks/${first.id}?scope=this`);
    const mine = (await list(a, "&groupRepeats=true")).filter((t) => t.seriesId);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.occurrenceDate).toBe(plus(dhakaToday(), 1));
    expect((await list(b, "&groupRepeats=true")).filter((t) => t.seriesId)).toHaveLength(1);
  });

  it("non-recurring tasks have no summary", async () => {
    const u = await makeUser();
    await as(app, u).post("/api/v1/tasks").send({ title: "Plain" });
    expect((await list(u))[0]!.seriesSummary).toBeNull();
  });
});

describe("edit scopes", () => {
  it("scope=this edits one row and marks it detached; siblings unchanged", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    const target = await nth(3, first.seriesId);
    const res = await as(app, u).patch(`/api/v1/tasks/${target.id}?scope=this`).send({ title: "Special" });
    expect(res.body.data.title).toBe("Special");
    const all = await rows(first.seriesId);
    expect(all.filter((r) => r.title === "Special")).toHaveLength(1);
    expect(all.find((r) => r.id === target.id)!.detached).toBe(true);
  });

  it("scope=series updates open untouched rows but not completed/detached/cancelled", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    const all = await rows(first.seriesId);
    await as(app, u).post(`/api/v1/tasks/${all[1]!.id}/complete`);
    await as(app, u).post(`/api/v1/tasks/${all[2]!.id}/cancel`);
    await as(app, u).patch(`/api/v1/tasks/${all[3]!.id}?scope=this`).send({ priority: "low" });
    const res = await as(app, u)
      .patch(`/api/v1/tasks/${all[0]!.id}?scope=series`)
      .send({ priority: "urgent", title: "Daily sync" });
    expect(res.status).toBe(200);
    const after = await rows(first.seriesId);
    expect(after[0]!.priority).toBe("URGENT");
    expect(after[5]!).toMatchObject({ priority: "URGENT", title: "Daily sync" });
    for (const i of [1, 2, 3]) expect(after[i]).toMatchObject({ title: "Standup", priority: "LOW" });
    // And rows generated later use the updated template.
    await db.task.deleteMany({ where: { id: after[60]!.id } });
    await as(app, u).get("/api/v1/tasks?limit=1");
    expect((await rows(first.seriesId))[60]).toMatchObject({ title: "Daily sync" });
  });

  it("scope=series with a new dueAt changes the time of day for open rows", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    const newDue = `${dhakaToday()}T06:30:00.000Z`; // 12:30 in Dhaka
    await as(app, u).patch(`/api/v1/tasks/${first.id}?scope=series`).send({ dueAt: newDue });
    const after = await rows(first.seriesId);
    expect(after[5]!.dueAt!.toISOString()).toBe(`${ymd(after[5]!.occurrenceDate)}T06:30:00.000Z`);
  });

  it("scope=future on a middle occurrence ends the old series the day before and starts a new one", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    const all = await rows(first.seriesId);
    const cut = all[10]!;
    const res = await as(app, u).patch(`/api/v1/tasks/${cut.id}?scope=future`).send({ title: "New era" });
    expect(res.status).toBe(200);
    const old = await db.taskSeries.findUniqueOrThrow({ where: { id: first.seriesId } });
    expect(ymd(old.endDate)).toBe(plus(ymd(cut.occurrenceDate), -1));
    const after = await rows();
    expect(after).toHaveLength(61);
    expect(new Set(after.map((r) => ymd(r.occurrenceDate))).size).toBe(61);
    const newSeriesId = after[10]!.seriesId!;
    expect(newSeriesId).not.toBe(first.seriesId);
    expect(after.slice(0, 10).every((r) => r.seriesId === first.seriesId && r.title === "Standup")).toBe(
      true,
    );
    expect(after.slice(10).every((r) => r.seriesId === newSeriesId && r.title === "New era")).toBe(true);
    // Later listing does not create duplicates in either series.
    await as(app, u).get("/api/v1/tasks?limit=1");
    expect(await db.task.count()).toBe(61);
  });

  it("scope=future keeps completed rows after the cut and never duplicates their dates", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    const all = await rows(first.seriesId);
    await as(app, u).post(`/api/v1/tasks/${all[12]!.id}/complete`);
    await as(app, u).patch(`/api/v1/tasks/${all[10]!.id}?scope=future`).send({ title: "New era" });
    await as(app, u).get("/api/v1/tasks?limit=1");
    const after = await rows();
    expect(after).toHaveLength(61);
    const done = after[12]!;
    expect(done).toMatchObject({ status: "COMPLETED", title: "Standup", seriesId: first.seriesId });
  });

  it("scope=future on the first occurrence updates the whole series without losing history", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    const all = await rows(first.seriesId);
    await as(app, u).post(`/api/v1/tasks/${all[3]!.id}/complete`);
    await as(app, u).patch(`/api/v1/tasks/${all[0]!.id}?scope=future`).send({ title: "Renamed" });
    expect(await db.taskSeries.count()).toBe(1);
    const after = await rows(first.seriesId);
    expect(after[3]).toMatchObject({ status: "COMPLETED", title: "Standup" });
    expect(after[0]!.title).toBe("Renamed");
    expect(after[4]!.title).toBe("Renamed");
  });

  it("scope=future with count splits the remaining count across both series", async () => {
    const u = await makeUser();
    const first = await mkSeries(u, { kind: "daily", count: 10 });
    const all = await rows(first.seriesId);
    await as(app, u).patch(`/api/v1/tasks/${all[4]!.id}?scope=future`).send({ title: "Tail" });
    await as(app, u).get("/api/v1/tasks?limit=1");
    const after = await rows();
    expect(after).toHaveLength(10);
    expect(after.filter((r) => r.title === "Tail")).toHaveLength(6);
  });

  it("rejects per-occurrence-only fields for series/future scope", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    const res = await as(app, u).patch(`/api/v1/tasks/${first.id}?scope=series`).send({ actualMinutes: 5 });
    expect(res.status).toBe(400);
  });

  it("rejects an unknown scope", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    expect((await as(app, u).patch(`/api/v1/tasks/${first.id}?scope=all`).send({ title: "x" })).status).toBe(
      400,
    );
  });
});

describe("delete scopes", () => {
  it("scope=this soft-deletes one occurrence and it is not regenerated", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    const t = await nth(4, first.seriesId);
    await as(app, u).delete(`/api/v1/tasks/${t.id}?scope=this`);
    await as(app, u).get("/api/v1/tasks?limit=1");
    expect(await db.task.count({ where: { deletedAt: null } })).toBe(60);
    expect(await db.task.count()).toBe(61);
  });

  it("scope=series soft-deletes open future rows only and stops the series", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    const all = await rows(first.seriesId);
    await as(app, u).post(`/api/v1/tasks/${all[0]!.id}/complete`);
    await as(app, u).delete(`/api/v1/tasks/${all[2]!.id}?scope=series`);
    const after = await rows(first.seriesId);
    expect(after[0]!.deletedAt).toBeNull();
    expect(after.slice(1).every((r) => r.deletedAt !== null)).toBe(true);
    await as(app, u).get("/api/v1/tasks?limit=1");
    expect(await db.task.count()).toBe(61);
  });

  it("scope=future deletes from the occurrence onward and keeps earlier ones", async () => {
    const u = await makeUser();
    const first = await mkSeries(u);
    const all = await rows(first.seriesId);
    await as(app, u).delete(`/api/v1/tasks/${all[5]!.id}?scope=future`);
    const after = await rows(first.seriesId);
    expect(after.slice(0, 5).every((r) => r.deletedAt === null)).toBe(true);
    expect(after.slice(5).every((r) => r.deletedAt !== null)).toBe(true);
    await as(app, u).get("/api/v1/tasks?limit=1");
    expect(await db.task.count()).toBe(61);
  });
});

describe("ownership", () => {
  it("other owner's series is 404", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const first = await mkSeries(a);
    expect(
      (await as(app, b).patch(`/api/v1/tasks/${first.id}?scope=series`).send({ title: "x" })).status,
    ).toBe(404);
    expect((await as(app, b).delete(`/api/v1/tasks/${first.id}?scope=series`)).status).toBe(404);
    expect((await as(app, b).get("/api/v1/tasks?limit=1")).body.data.items).toEqual([]);
  });
});
