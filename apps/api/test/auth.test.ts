import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, OWNER, resetDb } from "./helpers";

const app = buildApp();
beforeEach(resetDb);
afterAll(() => db.$disconnect());

const cookieOf = (res: request.Response) =>
  (res.headers["set-cookie"] as unknown as string[]).map((c) => c.split(";")[0]).join("; ");

describe("setup", () => {
  it("reports setupRequired before any user exists", async () => {
    const res = await request(app).get("/api/v1/auth/session");
    expect(res.body.data).toEqual({ authenticated: false, setupRequired: true });
  });

  it("creates the owner once and rejects a second setup", async () => {
    const first = await request(app).post("/api/v1/auth/setup").send(OWNER);
    expect(first.status).toBe(201);
    const cookie = first.headers["set-cookie"]![0]!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const second = await request(app)
      .post("/api/v1/auth/setup")
      .send({ email: "other@example.test", password: "another long password" });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("SETUP_COMPLETE");
  });

  it("is race-safe: concurrent setups create exactly one user", async () => {
    const results = await Promise.all(
      [1, 2, 3].map((i) =>
        request(app)
          .post("/api/v1/auth/setup")
          .send({ email: `u${i}@example.test`, password: "long enough password" }),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await db.user.count()).toBe(1);
  });

  it("returns field errors for a weak password", async () => {
    const res = await request(app)
      .post("/api/v1/auth/setup")
      .send({ email: "a@example.test", password: "short" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.fields.password).toMatch(/at least 12/);
    expect(res.body.error.requestId).toBeTruthy();
  });
});

describe("login and sessions", () => {
  it("rejects wrong password and unknown email with the same message", async () => {
    await makeUser();
    const wrong = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: OWNER.email, password: "nope-nope-nope" });
    const unknown = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "x@example.test", password: "nope-nope-nope" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it("signs in again even when an old session cookie is still sent without a CSRF token", async () => {
    await makeUser();
    const first = await request(app).post("/api/v1/auth/login").send(OWNER);
    const staleCookie = cookieOf(first);
    const again = await request(app).post("/api/v1/auth/login").set("Cookie", staleCookie).send(OWNER);
    expect(again.status).toBe(200);
  });

  it("logs in, exposes a CSRF token, and stores only a hash of the session token", async () => {
    const owner = await makeUser();
    const login = await request(app).post("/api/v1/auth/login").send(OWNER);
    expect(login.status).toBe(200);
    const cookie = cookieOf(login);
    const state = await request(app).get("/api/v1/auth/session").set("Cookie", cookie);
    expect(state.body.data.authenticated).toBe(true);
    expect(state.body.data.csrfToken).toBeTruthy();
    expect(state.body.data.preferences).toMatchObject({ timezone: "Asia/Dhaka", currency: "BDT" });
    const token = cookie.split("=")[1]!;
    const rows = await db.session.findMany({ where: { userId: owner.user.id } });
    expect(rows.some((r) => r.tokenHash === token)).toBe(false);
  });

  it("issues a new session id on every login", async () => {
    await makeUser();
    const a = await request(app).post("/api/v1/auth/login").send(OWNER);
    const b = await request(app).post("/api/v1/auth/login").send(OWNER);
    expect(cookieOf(a)).not.toBe(cookieOf(b));
  });

  it("logout invalidates the session server-side", async () => {
    const u = await makeUser();
    const out = await as(app, u).post("/api/v1/auth/logout");
    expect(out.status).toBe(200);
    const after = await request(app).get("/api/v1/settings").set("Cookie", u.cookie);
    expect(after.status).toBe(401);
  });

  it("expired sessions are rejected", async () => {
    const u = await makeUser();
    await db.session.update({
      where: { id: u.session.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const res = await request(app).get("/api/v1/settings").set("Cookie", u.cookie);
    expect(res.status).toBe(401);
  });

  it("changing the password revokes all other sessions", async () => {
    const u = await makeUser();
    const other = await db.session.create({
      data: { userId: u.user.id, tokenHash: "other", csrfToken: "x", expiresAt: new Date(Date.now() + 1e7) },
    });
    const res = await as(app, u)
      .post("/api/v1/auth/password")
      .send({ currentPassword: OWNER.password, newPassword: "a brand new long password" });
    expect(res.status).toBe(200);
    expect((await db.session.findUnique({ where: { id: other.id } }))!.revokedAt).not.toBeNull();
    expect((await db.session.findUnique({ where: { id: u.session.id } }))!.revokedAt).not.toBeNull();
    const relogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: OWNER.email, password: "a brand new long password" });
    expect(relogin.status).toBe(200);
  });

  it("rate limits login attempts", async () => {
    const limited = buildApp({ loginRateLimit: { windowMs: 60_000, max: 3 } });
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) {
      codes.push(
        (await request(limited).post("/api/v1/auth/login").send({ email: "a@example.test", password: "x" }))
          .status,
      );
    }
    expect(codes.slice(3)).toEqual([429, 429]);
  });
});

describe("authorization and ownership", () => {
  it("private routes require authentication", async () => {
    expect((await request(app).get("/api/v1/settings")).status).toBe(401);
    expect((await request(app).get("/api/v1/auth/sessions")).status).toBe(401);
  });

  it("a user cannot list or revoke another user's session (404, not 403)", async () => {
    const a = await makeUser("a@example.test");
    const b = await makeUser("b@example.test");
    const list = await as(app, a).get("/api/v1/auth/sessions");
    expect(list.body.data.map((s: { id: string }) => s.id)).toEqual([a.session.id]);
    const res = await as(app, a).delete(`/api/v1/auth/sessions/${b.session.id}`);
    expect(res.status).toBe(404);
    expect((await db.session.findUnique({ where: { id: b.session.id } }))!.revokedAt).toBeNull();
  });
});

describe("CSRF", () => {
  it("rejects authenticated mutations without a token", async () => {
    const u = await makeUser();
    const res = await request(app).patch("/api/v1/settings").set("Cookie", u.cookie).send({ theme: "DARK" });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("CSRF_FAILED");
  });

  it("rejects a wrong token and a foreign Origin", async () => {
    const u = await makeUser();
    const wrong = await request(app)
      .patch("/api/v1/settings")
      .set("Cookie", u.cookie)
      .set("X-CSRF-Token", "bad")
      .send({ theme: "DARK" });
    expect(wrong.status).toBe(403);
    const foreign = await as(app, u)
      .patch("/api/v1/settings")
      .set("Origin", "https://evil.example")
      .send({ theme: "DARK" });
    expect(foreign.status).toBe(403);
  });

  it("accepts the right token and the configured Origin", async () => {
    const u = await makeUser();
    const res = await as(app, u)
      .patch("/api/v1/settings")
      .set("Origin", "http://localhost:5173")
      .send({ theme: "DARK" });
    expect(res.status).toBe(200);
  });
});
