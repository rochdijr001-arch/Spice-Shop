import { describe, expect, it } from "vitest";
import {
  cartTotals,
  cashSuggestions,
  changeDue,
  gramsForAmount,
  pickFavorites,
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

describe("par montant, monnaie, favoris", () => {
  it("turns an amount in DT into grams", () => {
    expect(gramsForAmount(5, 45)).toBe(111);
    expect(gramsForAmount(10, 40)).toBe(250);
    expect(lineTotal(gramsForAmount(10, 40), 40)).toBe(10);
    expect(gramsForAmount(5, 0)).toBe(0);
    expect(gramsForAmount(-1, 20)).toBe(0);
  });
  it("computes change and what is still missing", () => {
    expect(changeDue(20, 7.35)).toBe(12.65);
    expect(changeDue(5, 7.35)).toBe(-2.35);
  });
  it("suggests Tunisian notes for the amount received", () => {
    expect(cashSuggestions(7.35)).toEqual([7.35, 8, 10, 20, 50]);
    expect(cashSuggestions(20)).toEqual([20, 50, 100]);
    expect(cashSuggestions(0)).toEqual([]);
  });
  it("puts pinned products first, then the best sellers", () => {
    const p = (id: string, pinned = false, active = true) => ({ id, pinned, active });
    const products = [p("a"), p("b", true), p("c"), p("d", false, false), p("e")];
    const sales = new Map([
      ["a", 3],
      ["c", 9],
      ["d", 50],
      ["b", 1],
    ]);
    expect(pickFavorites(products, sales).map((x) => x.id)).toEqual(["b", "c", "a"]);
    expect(pickFavorites(products, sales, 1).map((x) => x.id)).toEqual(["b", "c"]);
  });
});
