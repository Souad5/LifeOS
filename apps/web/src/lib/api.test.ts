import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, setCsrfToken } from "./api";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

afterEach(() => {
  vi.restoreAllMocks();
  setCsrfToken(null);
});

describe("api client", () => {
  it("sends the CSRF token on mutations but not on reads", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, { data: {} }));
    setCsrfToken("tok");
    await api("/x");
    await api("/x", { method: "PATCH", body: { a: 1 } });
    const [get, patch] = spy.mock.calls.map((c) => (c[1] as RequestInit).headers as Record<string, string>);
    expect(get!["x-csrf-token"]).toBeUndefined();
    expect(patch!["x-csrf-token"]).toBe("tok");
  });

  it("maps server errors, including field errors and request id", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json(400, {
        error: { code: "VALIDATION_ERROR", message: "bad", fields: { email: "nope" }, requestId: "r1" },
      }),
    );
    await expect(api("/x", { method: "POST", body: {} })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      fields: { email: "nope" },
      requestId: "r1",
    });
  });

  it("rejects a success response that isn't the expected envelope", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("<html>", { status: 200 }));
    await expect(api("/x")).rejects.toMatchObject({ code: "INTERNAL_ERROR" });
  });

  it("turns a network failure into a friendly ApiError", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));
    const err = (await api("/x").catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe("NETWORK_ERROR");
  });
});
