import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, buildApp, db, makeUser, OWNER, resetDb, sentMail } from "./helpers";

const app = buildApp();
const NEW_PASSWORD = "a brand new passphrase";
beforeEach(async () => {
  await resetDb();
  sentMail.length = 0;
});
afterAll(() => db.$disconnect());

const forgot = (email: string) => request(app).post("/api/v1/auth/password/forgot").send({ email });
const reset = (body: { email?: string; code: string; newPassword?: string }) =>
  request(app)
    .post("/api/v1/auth/password/reset")
    .send({ email: OWNER.email, newPassword: NEW_PASSWORD, ...body });
const codeFromMail = () => {
  const m = sentMail.at(-1)?.text.match(/code is (\d{6})/);
  if (!m) throw new Error("no code in the last email");
  return m[1]!;
};
/** Lets the cooldown pass without a real wait. */
const pastCooldown = () =>
  db.passwordResetCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });

describe("forgot password (OTP)", () => {
  it("answers the same for an unknown email and sends nothing", async () => {
    const res = await forgot("nobody@example.test");
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ sent: true });
    expect(sentMail).toHaveLength(0);
  });

  it("emails a 6-digit code for a known account", async () => {
    await makeUser();
    const res = await forgot(OWNER.email);
    expect(res.body.data).toEqual({ sent: true });
    expect(sentMail).toHaveLength(1);
    expect(sentMail[0]!.to).toBe(OWNER.email);
    expect(codeFromMail()).toMatch(/^\d{6}$/);
  });

  it("stores only a keyed hash of the code, never the code", async () => {
    await makeUser();
    await forgot(OWNER.email);
    const row = await db.passwordResetCode.findFirstOrThrow();
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.codeHash).not.toContain(codeFromMail());
  });

  it("waits a minute between codes", async () => {
    await makeUser();
    await forgot(OWNER.email);
    await forgot(OWNER.email);
    expect(sentMail).toHaveLength(1);
    await pastCooldown();
    await forgot(OWNER.email);
    expect(sentMail).toHaveLength(2);
  });

  it("a new code replaces the old one", async () => {
    await makeUser();
    await forgot(OWNER.email);
    await pastCooldown();
    await forgot(OWNER.email);
    expect(await db.passwordResetCode.count({ where: { usedAt: null } })).toBe(1);
    expect((await reset({ code: codeFromMail() })).status).toBe(200);
  });
});

describe("reset password with the code", () => {
  it("sets the new password, then the code cannot be used again", async () => {
    await makeUser();
    await forgot(OWNER.email);
    const code = codeFromMail();
    expect((await reset({ code })).body.data).toEqual({ reset: true });

    expect((await request(app).post("/api/v1/auth/login").send(OWNER)).status).toBe(401);
    expect(
      (await request(app).post("/api/v1/auth/login").send({ email: OWNER.email, password: NEW_PASSWORD })).status,
    ).toBe(200);
    expect((await reset({ code })).status).toBe(400);
  });

  it("signs out every existing session", async () => {
    const u = await makeUser();
    const before = as(app, u);
    expect((await before.get("/api/v1/auth/session")).body.data.authenticated).toBe(true);

    await forgot(OWNER.email);
    await reset({ code: codeFromMail() });

    const session = await request(app).get("/api/v1/auth/session").set("Cookie", u.cookie);
    expect(session.body.data.authenticated).toBe(false);
  });

  it("rejects a wrong code", async () => {
    await makeUser();
    await forgot(OWNER.email);
    const real = codeFromMail();
    const wrong = real === "000000" ? "000001" : "000000";
    const res = await reset({ code: wrong });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.code).toBe("That code is invalid or has expired");
  });

  it("locks the code after five wrong tries, even the right one", async () => {
    await makeUser();
    await forgot(OWNER.email);
    const real = codeFromMail();
    const wrong = real === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i++) expect((await reset({ code: wrong })).status).toBe(400);
    expect((await reset({ code: real })).status).toBe(400);
  });

  it("rejects an expired code", async () => {
    await makeUser();
    await forgot(OWNER.email);
    const code = codeFromMail();
    await db.passwordResetCode.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await reset({ code })).status).toBe(400);
  });

  it("rejects a short new password with the usual rule", async () => {
    await makeUser();
    await forgot(OWNER.email);
    const res = await reset({ code: codeFromMail(), newPassword: "short" });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.newPassword).toMatch(/at least 12/);
  });

  it("gives an unknown email the same error as a wrong code", async () => {
    const res = await reset({ email: "nobody@example.test", code: "123456" });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.code).toBe("That code is invalid or has expired");
  });
});
