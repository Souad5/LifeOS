import { describe, expect, it } from "vitest";
import { formatMoney, parseMoneyInput } from "./money";

describe("parseMoneyInput (taka text -> integer paisa, never floats)", () => {
  it.each([
    ["1250", 125000],
    ["1,250.5", 125050],
    ["৳ 99", 9900],
    ["BDT 12.34", 1234],
    ["0", 0],
    ["-50", -5000],
    ["  7  ", 700],
  ])("%s -> %s", (text, minor) => expect(parseMoneyInput(text)).toBe(minor));

  it("rounds half-up at 2 decimals, only at the input boundary", () => {
    expect(parseMoneyInput("0.004")).toBe(0);
    expect(parseMoneyInput("0.005")).toBe(1);
    expect(parseMoneyInput("12.345")).toBe(1235);
    expect(parseMoneyInput("12.344")).toBe(1234);
    expect(parseMoneyInput("0.1")).toBe(10); // no 0.1+0.2 style drift
    expect(parseMoneyInput("19.99")).toBe(1999);
    expect(parseMoneyInput("1.005")).toBe(101); // a float would give 100
  });

  it.each(["", "abc", "1.2.3", "12e3", "--5", "1,2,3x", "NaN", "Infinity", "."])("rejects %j", (bad) =>
    expect(parseMoneyInput(bad)).toBeNull(),
  );

  it("rejects amounts that don't fit a safe integer", () => {
    expect(parseMoneyInput("99999999999999999999")).toBeNull();
  });
});

describe("formatMoney", () => {
  it("shows taka with 2 decimals and lakh/crore grouping", () => {
    expect(formatMoney(125050)).toBe("৳1,250.50");
    expect(formatMoney(123456700)).toBe("৳12,34,567.00");
    expect(formatMoney(0)).toBe("৳0.00");
    expect(formatMoney(5)).toBe("৳0.05");
  });
  it("puts the minus sign before the symbol", () => {
    expect(formatMoney(-5000)).toBe("-৳50.00");
  });
  it("can omit the symbol", () => {
    expect(formatMoney(125050, { symbol: false })).toBe("1,250.50");
  });
});
