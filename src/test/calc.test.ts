import { describe, expect, it } from "vitest";
import {
  cartTotals,
  lineTotal,
  marginPct,
  profitSummary,
  round3,
  stockStatus,
  unitLineTotal,
  unitPrice,
} from "@/lib/calc";

describe("line prices", () => {
  it("prices a weight from a per-kg price", () => {
    expect(lineTotal(250, 24)).toBe(6);
    expect(lineTotal(1000, 20)).toBe(20);
    expect(lineTotal(50, 45)).toBe(2.25);
  });
  it("rounds to the millime like the database", () => {
    expect(lineTotal(333, 22)).toBe(7.326);
    expect(round3(0.1 + 0.2)).toBe(0.3);
  });
  it("prices units from the per-kg price and unit weight", () => {
    expect(unitPrice(30, 200)).toBe(6);
    expect(unitLineTotal(30, 200, 3)).toBe(18);
    expect(unitLineTotal(25, 200, 2)).toBe(10);
  });
});

describe("cart totals and discount", () => {
  it("sums lines and subtracts the discount", () => {
    expect(cartTotals([6, 4.5], 0.5)).toEqual({ subtotal: 10.5, discount: 0.5, total: 10 });
  });
  it("discount cannot exceed the subtotal", () => {
    expect(cartTotals([6, 4], 15)).toEqual({ subtotal: 10, discount: 10, total: 0 });
  });
  it("negative discount is ignored", () => {
    expect(cartTotals([6, 4], -3)).toEqual({ subtotal: 10, discount: 0, total: 10 });
  });
  it("empty cart is zero", () => {
    expect(cartTotals([], 2)).toEqual({ subtotal: 0, discount: 0, total: 0 });
  });
});

describe("profit", () => {
  it("keeps revenue, cost, gross, expenses and net separate", () => {
    expect(profitSummary(100, 60, 15)).toEqual({
      revenue: 100,
      cogs: 60,
      gross: 40,
      expenses: 15,
      net: 25,
    });
  });
  it("net profit can be negative", () => {
    expect(profitSummary(30, 20.3, 850).net).toBe(-840.3);
  });
  it("margin % of revenue", () => {
    expect(marginPct(30, 9.7)).toBeCloseTo(32.333, 3);
    expect(marginPct(0, 0)).toBeNull();
  });
});

describe("stock status", () => {
  it("low at or below minimum, reorder within 150 %", () => {
    expect(stockStatus(1000, 1000)).toBe("low");
    expect(stockStatus(1400, 1000)).toBe("reorder");
    expect(stockStatus(2000, 1000)).toBe("ok");
  });
});
