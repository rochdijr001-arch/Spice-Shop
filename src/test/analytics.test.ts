import { describe, expect, it } from "vitest";
import {
  addDays,
  bucketSeries,
  daysOfCover,
  pctChange,
  periodRanges,
  rangeDays,
  rotation,
} from "@/lib/analytics";

// Wednesday 2 December 2026, 15:00 local time
const NOW = new Date(2026, 11, 2, 15, 0);

describe("periods and comparison", () => {
  it("today vs yesterday", () => {
    expect(periodRanges("today", NOW)).toEqual({
      current: { from: "2026-12-02", to: "2026-12-02" },
      previous: { from: "2026-12-01", to: "2026-12-01" },
    });
  });
  it("this week (Monday to today) vs same days last week", () => {
    expect(periodRanges("week", NOW)).toEqual({
      current: { from: "2026-11-30", to: "2026-12-02" },
      previous: { from: "2026-11-23", to: "2026-11-25" },
    });
  });
  it("week starting on Sunday counts back to Monday", () => {
    expect(periodRanges("week", new Date(2026, 11, 6)).current).toEqual({
      from: "2026-11-30",
      to: "2026-12-06",
    });
  });
  it("this month vs same days last month, clamped to the shorter month", () => {
    expect(periodRanges("month", NOW)).toEqual({
      current: { from: "2026-12-01", to: "2026-12-02" },
      previous: { from: "2026-11-01", to: "2026-11-02" },
    });
    expect(periodRanges("month", new Date(2026, 2, 31)).previous).toEqual({
      from: "2026-02-01",
      to: "2026-02-28",
    });
  });
  it("custom range vs the same length just before", () => {
    expect(periodRanges("custom", NOW, { from: "2026-11-10", to: "2026-11-19" })).toEqual({
      current: { from: "2026-11-10", to: "2026-11-19" },
      previous: { from: "2026-10-31", to: "2026-11-09" },
    });
  });
  it("crosses year boundaries", () => {
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(rangeDays({ from: "2026-12-30", to: "2027-01-02" })).toBe(4);
  });
  it("% change", () => {
    expect(pctChange(150, 100)).toBe(50);
    expect(pctChange(50, 100)).toBe(-50);
    expect(pctChange(10, 0)).toBeNull();
    expect(pctChange(-50, -100)).toBe(50);
  });
});

describe("chart buckets", () => {
  const rows = [
    { day: "2026-11-30", revenue: 10, cogs: 5, gross_profit: 5, orders: 1 },
    { day: "2026-12-02", revenue: 20, cogs: 8, gross_profit: 12, orders: 2 },
  ];
  it("fills every day of the range, empty days included", () => {
    const b = bucketSeries(rows, { from: "2026-11-30", to: "2026-12-02" }, "day");
    expect(b.map((x) => [x.start, x.revenue])).toEqual([
      ["2026-11-30", 10],
      ["2026-12-01", 0],
      ["2026-12-02", 20],
    ]);
  });
  it("groups by week (Monday) and by month", () => {
    expect(bucketSeries(rows, { from: "2026-11-30", to: "2026-12-02" }, "week")).toEqual([
      { start: "2026-11-30", revenue: 30, gross_profit: 17, orders: 3 },
    ]);
    const m = bucketSeries(rows, { from: "2026-11-30", to: "2026-12-02" }, "month");
    expect(m.map((x) => [x.start, x.revenue])).toEqual([
      ["2026-11-01", 10],
      ["2026-12-01", 20],
    ]);
  });
});

describe("stock rotation", () => {
  it("sold quantity over average stock", () => {
    expect(rotation(1000, 3000, 1000)).toBe(0.5);
    expect(rotation(100, 0, 0)).toBeNull();
  });
  it("days of cover at the period's pace", () => {
    expect(daysOfCover(3000, 1000, 7)).toBe(21);
    expect(daysOfCover(3000, 0, 7)).toBeNull();
  });
});
