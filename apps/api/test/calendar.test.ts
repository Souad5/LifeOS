import type { CalendarDto, EventSavedDto } from "@lifeos/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

type U = Awaited<ReturnType<typeof makeUser>>;
const timed = (title: string, startsAt: string, endsAt: string, extra: object = {}) => ({
  title,
  startsAt,
  endsAt,
  ...extra,
});
const create = async (u: U, body: object) => {
  const res = await as(app, u).post("/api/v1/calendar/events").send(body);
  expect(res.status).toBe(201);
  return res.body.data as EventSavedDto;
};
const view = async (u: U, from: string, to: string) => {
  const res = await as(app, u).get(`/api/v1/calendar?from=${from}&to=${to}`);
  expect(res.status).toBe(200);
  return res.body.data as CalendarDto;
};
const titles = (c: CalendarDto) => c.events.map((e) => e.title).sort();

describe("events", () => {
  it("creates a timed event with location and description, stored in the user's time zone", async () => {
    const u = await makeUser();
    const e = await create(
      u,
      timed("Dentist", "2026-11-27T04:00:00.000Z", "2026-11-27T05:00:00.000Z", {
        location: "Dhanmondi",
        description: "Cleaning",
      }),
    );
    expect(e).toMatchObject({
      title: "Dentist",
      allDay: false,
      location: "Dhanmondi",
      description: "Cleaning",
      timezone: "Asia/Dhaka",
      startsAt: "2026-11-27T04:00:00.000Z",
      endsAt: "2026-11-27T05:00:00.000Z",
      startDate: null,
    });
    expect(e.overlaps).toEqual([]);
  });

  it("creates an all-day event from local dates; a single day defaults the end to the start", async () => {
    const u = await makeUser();
    const e = await create(u, { title: "Eid", allDay: true, startDate: "2026-12-01" });
    expect(e).toMatchObject({
      allDay: true,
      startDate: "2026-12-01",
      endDate: "2026-12-01",
      startsAt: null,
      endsAt: null,
    });
  });

  it("enforces the scheduling rules", async () => {
    const u = await makeUser();
    const post = (b: object) => as(app, u).post("/api/v1/calendar/events").send(b);
    const t = "2026-11-27T04:00:00.000Z";
    expect((await post(timed("x", t, t))).status).toBe(400); // end == start
    expect((await post(timed("x", t, "2026-11-27T03:00:00.000Z"))).body.error.fields.endsAt).toBeTruthy();
    expect((await post({ title: "x", startsAt: t })).body.error.fields.endsAt).toBeTruthy();
    expect((await post({ title: "x" })).status).toBe(400);
    expect((await post({ title: "x", allDay: true })).body.error.fields.startDate).toBeTruthy();
    expect(
      (await post({ title: "x", allDay: true, startDate: "2026-12-05", endDate: "2026-12-04" })).status,
    ).toBe(400);
    expect((await post(timed(" ", t, "2026-11-27T05:00:00.000Z"))).status).toBe(400);
    expect((await post(timed("x", "tomorrow", "later"))).status).toBe(400);
    expect(await db.calendarEvent.count()).toBe(0);
  });

  it("edits, deletes (soft) and isolates owners; non-UUID ids are 404", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const e = await create(a, timed("Meet", "2026-11-27T04:00:00.000Z", "2026-11-27T05:00:00.000Z"));
    const url = `/api/v1/calendar/events/${e.id}`;
    expect((await as(app, b).get(url)).status).toBe(404);
    expect((await as(app, b).patch(url).send({ title: "x" })).status).toBe(404);
    expect((await as(app, b).delete(url)).status).toBe(404);
    expect((await as(app, a).get("/api/v1/calendar/events/nope")).status).toBe(404);
    const edited = await as(app, a).patch(url).send({ title: "Meet 2", endsAt: "2026-11-27T06:00:00.000Z" });
    expect(edited.body.data).toMatchObject({ title: "Meet 2", endsAt: "2026-11-27T06:00:00.000Z" });
    expect((await as(app, a).patch(url).send({ endsAt: "2026-11-27T03:00:00.000Z" })).status).toBe(400); // merged with existing start
    expect((await as(app, a).delete(url)).status).toBe(200);
    expect((await as(app, a).get(url)).status).toBe(404);
    expect(titles(await view(a, "2026-11-01", "2026-11-30"))).toEqual([]);
    expect(await db.calendarEvent.count()).toBe(1); // soft delete keeps the row
  });

  it("switching an event between timed and all-day keeps it valid", async () => {
    const u = await makeUser();
    const e = await create(u, timed("Trip", "2026-11-27T04:00:00.000Z", "2026-11-27T05:00:00.000Z"));
    const res = await as(app, u)
      .patch(`/api/v1/calendar/events/${e.id}`)
      .send({ allDay: true, startDate: "2026-11-27", endDate: "2026-11-29" });
    expect(res.body.data).toMatchObject({
      allDay: true,
      startDate: "2026-11-27",
      endDate: "2026-11-29",
      startsAt: null,
      endsAt: null,
    });
    const back = await as(app, u)
      .patch(`/api/v1/calendar/events/${e.id}`)
      .send({ allDay: false, startsAt: "2026-11-27T04:00:00.000Z", endsAt: "2026-11-27T05:00:00.000Z" });
    expect(back.body.data).toMatchObject({ allDay: false, startDate: null, endDate: null });
    expect((await as(app, u).patch(`/api/v1/calendar/events/${e.id}`).send({ allDay: true })).status).toBe(
      400,
    ); // needs dates
  });

  it("create with the same Idempotency-Key twice makes one event", async () => {
    const u = await makeUser();
    const send = () =>
      as(app, u)
        .post("/api/v1/calendar/events")
        .set("Idempotency-Key", "e1")
        .send(timed("Once", "2026-11-27T04:00:00.000Z", "2026-11-27T05:00:00.000Z"));
    const [r1, r2] = [await send(), await send()];
    expect(r2.body.data.id).toBe(r1.body.data.id);
    expect(await db.calendarEvent.count()).toBe(1);
  });

  it("a later time-zone change does not move existing events", async () => {
    const u = await makeUser();
    const e = await create(u, timed("Call", "2026-11-27T04:00:00.000Z", "2026-11-27T05:00:00.000Z"));
    await as(app, u).patch("/api/v1/settings").send({ timezone: "Europe/London" });
    const after = (await as(app, u).get(`/api/v1/calendar/events/${e.id}`)).body.data;
    expect(after).toMatchObject({ startsAt: "2026-11-27T04:00:00.000Z", timezone: "Asia/Dhaka" });
  });
});

describe("overlap warnings", () => {
  it("warns about overlapping timed events but still saves; back-to-back is not an overlap", async () => {
    const u = await makeUser();
    await create(u, timed("A", "2026-11-27T04:00:00.000Z", "2026-11-27T05:00:00.000Z"));
    const b = await create(u, timed("B", "2026-11-27T04:30:00.000Z", "2026-11-27T05:30:00.000Z"));
    expect(b.overlaps.map((o) => o.title)).toEqual(["A"]);
    const c = await create(u, timed("C", "2026-11-27T05:30:00.000Z", "2026-11-27T06:00:00.000Z")); // starts when B ends
    expect(c.overlaps).toEqual([]);
    expect(await db.calendarEvent.count()).toBe(3);
  });

  it("also warns on edit, ignores itself, and never warns for all-day events", async () => {
    const u = await makeUser();
    const a = await create(u, timed("A", "2026-11-27T04:00:00.000Z", "2026-11-27T05:00:00.000Z"));
    const b = await create(u, timed("B", "2026-11-27T06:00:00.000Z", "2026-11-27T07:00:00.000Z"));
    const moved = await as(app, u)
      .patch(`/api/v1/calendar/events/${b.id}`)
      .send({ startsAt: "2026-11-27T04:30:00.000Z", endsAt: "2026-11-27T05:30:00.000Z" });
    expect(moved.body.data.overlaps.map((o: { id: string }) => o.id)).toEqual([a.id]);
    const retitled = await as(app, u).patch(`/api/v1/calendar/events/${a.id}`).send({ title: "A2" });
    expect(retitled.body.data.overlaps.map((o: { id: string }) => o.id)).toEqual([b.id]);
    const day = await create(u, { title: "Holiday", allDay: true, startDate: "2026-11-27" });
    expect(day.overlaps).toEqual([]);
  });

  it("does not count other users' or deleted events", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    await create(b, timed("Theirs", "2026-11-27T04:00:00.000Z", "2026-11-27T05:00:00.000Z"));
    const gone = await create(a, timed("Gone", "2026-11-27T04:00:00.000Z", "2026-11-27T05:00:00.000Z"));
    await as(app, a).delete(`/api/v1/calendar/events/${gone.id}`);
    expect(
      (await create(a, timed("Mine", "2026-11-27T04:00:00.000Z", "2026-11-27T05:00:00.000Z"))).overlaps,
    ).toEqual([]);
  });
});

describe("calendar range", () => {
  it("uses the user's time zone for day boundaries (Asia/Dhaka = UTC+6)", async () => {
    const u = await makeUser();
    await create(u, timed("late-26th", "2026-11-26T17:00:00.000Z", "2026-11-26T17:30:00.000Z")); // 23:00 on 26 Nov
    await create(u, timed("start-27th", "2026-11-26T18:00:00.000Z", "2026-11-26T18:30:00.000Z")); // 00:00 on 27 Nov
    await create(u, timed("end-27th", "2026-11-27T17:30:00.000Z", "2026-11-27T17:59:00.000Z")); // 23:30 on 27 Nov
    await create(u, timed("start-28th", "2026-11-27T18:00:00.000Z", "2026-11-27T19:00:00.000Z")); // 00:00 on 28 Nov
    const day = await view(u, "2026-11-27", "2026-11-27");
    expect(titles(day)).toEqual(["end-27th", "start-27th"]);
    expect(day.range).toMatchObject({
      timezone: "Asia/Dhaka",
      startInstant: "2026-11-26T18:00:00.000Z",
      endInstant: "2026-11-27T18:00:00.000Z",
    });
  });

  it("includes events that span into or across the range, but not ones ending exactly at its start", async () => {
    const u = await makeUser();
    await create(u, timed("spans", "2026-11-26T12:00:00.000Z", "2026-11-27T12:00:00.000Z")); // crosses the start of the 27th
    await create(u, timed("ends-at-start", "2026-11-26T17:00:00.000Z", "2026-11-26T18:00:00.000Z")); // ends exactly 00:00 on the 27th
    expect(titles(await view(u, "2026-11-27", "2026-11-27"))).toEqual(["spans"]);
  });

  it("shows multi-day all-day events on every day they cover, inclusive", async () => {
    const u = await makeUser();
    await create(u, { title: "Conference", allDay: true, startDate: "2026-12-01", endDate: "2026-12-03" });
    for (const d of ["2026-12-01", "2026-12-02", "2026-12-03"])
      expect(titles(await view(u, d, d))).toEqual(["Conference"]);
    expect(titles(await view(u, "2026-11-30", "2026-11-30"))).toEqual([]);
    expect(titles(await view(u, "2026-12-04", "2026-12-04"))).toEqual([]);
  });

  it("shows task deadlines and scheduled tasks, without cancelled or deleted ones", async () => {
    const u = await makeUser();
    const post = (b: object) => as(app, u).post("/api/v1/tasks").send(b);
    const due = (await post({ title: "Pay rent", dueAt: "2026-11-27T05:00:00.000Z" })).body.data;
    await post({
      title: "Plan day",
      scheduledStartAt: "2026-11-27T03:00:00.000Z",
      scheduledEndAt: "2026-11-27T04:00:00.000Z",
    });
    await post({ title: "Next week", dueAt: "2026-12-05T05:00:00.000Z" });
    const cancelled = (await post({ title: "Cancelled", dueAt: "2026-11-27T05:00:00.000Z" })).body.data;
    const deleted = (await post({ title: "Deleted", dueAt: "2026-11-27T05:00:00.000Z" })).body.data;
    await as(app, u).post(`/api/v1/tasks/${cancelled.id}/cancel`);
    await as(app, u).delete(`/api/v1/tasks/${deleted.id}`);
    await as(app, u).post(`/api/v1/tasks/${due.id}/complete`);
    const day = await view(u, "2026-11-27", "2026-11-27");
    expect(day.tasks.map((t) => t.title).sort()).toEqual(["Pay rent", "Plan day"]);
    expect(day.tasks.find((t) => t.title === "Pay rent")).toMatchObject({
      status: "completed",
      overdue: false,
    });
  });

  it("moving a scheduled task changes its schedule, not the task: one task, shown only on the new day", async () => {
    const u = await makeUser();
    const t = (
      await as(app, u)
        .post("/api/v1/tasks")
        .send({
          title: "Review",
          scheduledStartAt: "2026-11-27T04:00:00.000Z",
          scheduledEndAt: "2026-11-27T05:00:00.000Z",
        })
    ).body.data;
    await as(app, u)
      .patch(`/api/v1/tasks/${t.id}`)
      .send({ scheduledStartAt: "2026-11-29T04:00:00.000Z", scheduledEndAt: "2026-11-29T05:00:00.000Z" });
    expect(await db.task.count()).toBe(1);
    expect((await view(u, "2026-11-27", "2026-11-27")).tasks).toEqual([]);
    expect((await view(u, "2026-11-29", "2026-11-29")).tasks.map((x) => x.id)).toEqual([t.id]);
  });

  it("marks open tasks past their deadline as overdue (derived)", async () => {
    const u = await makeUser();
    await as(app, u).post("/api/v1/tasks").send({ title: "Old", dueAt: "2020-01-01T05:00:00.000Z" });
    const c = await view(u, "2020-01-01", "2020-01-01");
    expect(c.tasks[0]).toMatchObject({ title: "Old", overdue: true });
  });

  it("only shows your own data", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    await create(a, timed("Mine", "2026-11-27T04:00:00.000Z", "2026-11-27T05:00:00.000Z"));
    await as(app, a).post("/api/v1/tasks").send({ title: "My task", dueAt: "2026-11-27T04:00:00.000Z" });
    const theirs = await view(b, "2026-11-01", "2026-11-30");
    expect(theirs.events).toEqual([]);
    expect(theirs.tasks).toEqual([]);
  });

  it("validates the range: format, order, and a 93-day limit; requires authentication", async () => {
    const u = await makeUser();
    const get = (qs: string) => as(app, u).get(`/api/v1/calendar${qs}`);
    expect((await get("")).status).toBe(400);
    expect((await get("?from=2026-11-01")).status).toBe(400);
    expect((await get("?from=nov&to=dec")).status).toBe(400);
    expect((await get("?from=2026-11-10&to=2026-11-01")).status).toBe(400);
    expect((await get("?from=2026-01-01&to=2026-12-31")).status).toBe(400);
    expect((await get("?from=2026-11-01&to=2027-02-01")).status).toBe(200); // 92 days: allowed
    expect(
      (await (await import("supertest")).default(app).get("/api/v1/calendar?from=2026-11-01&to=2026-11-30"))
        .status,
    ).toBe(401);
  });
});
