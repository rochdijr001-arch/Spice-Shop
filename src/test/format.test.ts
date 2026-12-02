import { describe, expect, it } from "vitest";
import { daysUntil, fmtDT, fmtWeight, parseDecimal, saleNo } from "@/lib/format";

describe("formatting", () => {
  it("formats money in DT with 3 decimals and spaced thousands", () => {
    expect(fmtDT(1250)).toBe("1 250,000 DT");
    expect(fmtDT(6.5)).toBe("6,500 DT");
    expect(fmtDT(0)).toBe("0,000 DT");
    expect(fmtDT(1234567.891)).toBe("1 234 567,891 DT");
    expect(fmtDT(-12.5)).toBe("-12,500 DT");
  });
  it("shows grams under 1 kg and kg above", () => {
    expect(fmtWeight(250)).toBe("250 g");
    expect(fmtWeight(999)).toBe("999 g");
    expect(fmtWeight(1000)).toBe("1 kg");
    expect(fmtWeight(1250)).toBe("1,25 kg");
    expect(fmtWeight(18000)).toBe("18 kg");
    expect(fmtWeight(1234500)).toBe("1 234,5 kg");
    expect(fmtWeight(-400)).toBe("-400 g");
  });
  it("parses decimals typed with a comma", () => {
    expect(parseDecimal("1,5")).toBe(1.5);
    expect(parseDecimal(" 2.25 ")).toBe(2.25);
    expect(parseDecimal("")).toBeNaN();
  });
  it("counts days to a calendar date", () => {
    const now = new Date(2026, 11, 2, 18, 0);
    expect(daysUntil("2026-12-02", now)).toBe(0);
    expect(daysUntil("2026-12-12", now)).toBe(10);
    expect(daysUntil("2026-11-30", now)).toBe(-2);
  });
  it("numbers receipts", () => {
    expect(saleNo(42)).toBe("V00042");
  });
});
