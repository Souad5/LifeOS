import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";

const base = { DATABASE_URL: "postgresql://u:p@localhost:5433/lifeos_test", SESSION_SECRET: "x".repeat(40) };

describe("WEB_ORIGIN", () => {
  it("defaults to the local dev server", () => {
    expect(loadConfig({ ...base }).WEB_ORIGIN).toBe("http://localhost:5173");
  });

  it("an explicit WEB_ORIGIN always wins", () => {
    const c = loadConfig({
      ...base,
      WEB_ORIGIN: "https://lifeos.example.com",
      VERCEL_ENV: "production",
      VERCEL_PROJECT_PRODUCTION_URL: "lifeos.vercel.app",
    });
    expect(c.WEB_ORIGIN).toBe("https://lifeos.example.com");
  });

  it("on Vercel production it is the project's production address", () => {
    const c = loadConfig({
      ...base,
      VERCEL_ENV: "production",
      VERCEL_PROJECT_PRODUCTION_URL: "lifeos.vercel.app",
      VERCEL_URL: "lifeos-abc123.vercel.app",
    });
    expect(c.WEB_ORIGIN).toBe("https://lifeos.vercel.app");
  });

  it("on a Vercel preview it is that deployment's own address", () => {
    const c = loadConfig({
      ...base,
      VERCEL_ENV: "preview",
      VERCEL_PROJECT_PRODUCTION_URL: "lifeos.vercel.app",
      VERCEL_URL: "lifeos-abc123.vercel.app",
    });
    expect(c.WEB_ORIGIN).toBe("https://lifeos-abc123.vercel.app");
  });

  it("is always https when derived from Vercel", () => {
    expect(loadConfig({ ...base, VERCEL_URL: "x.vercel.app" }).WEB_ORIGIN.startsWith("https://")).toBe(true);
  });
});
