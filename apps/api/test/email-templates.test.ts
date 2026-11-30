import { describe, expect, it } from "vitest";
import { passwordResetEmail } from "../src/lib/email-templates";

describe("password reset email", () => {
  it("shows the code and expiry in both the HTML and the plain-text version", () => {
    const m = passwordResetEmail("048213", 10, "https://sk-life.example/forgot-password");
    expect(m.subject).toBe("Your Sk-Life password reset code");
    expect(m.text).toContain("Your code is 048213. It expires in 10 minutes.");
    expect(m.html).toContain(">048213</div>");
    expect(m.html).toContain('href="https://sk-life.example/forgot-password"');
    expect(m.text).toContain("https://sk-life.example/forgot-password");
    expect(m.html).toContain("expires in 10 minutes");
    expect(m.html).not.toMatch(/<script/i);
  });
});
