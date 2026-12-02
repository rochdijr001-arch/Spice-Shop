// Pure helpers for the Analytics page: periods, comparisons, chart buckets, stock rotation.
import { dayKey, parseDay } from "./format";

/** Inclusive calendar range, "YYYY-MM-DD". */
export interface Range {
  from: string;
  to: string;
}
export type PeriodKind = "today" | "week" | "month" | "custom";
export type Granularity = "day" | "week" | "month";

export function addDays(day: string, n: number): string {
  const d = parseDay(day);
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
}

/** Number of days in an inclusive range. */
export function rangeDays(r: Range): number {
  return Math.round((parseDay(r.to).getTime() - parseDay(r.from).getTime()) / 86400000) + 1;
}

/**
 * Current period and the previous period it is compared with:
 * today vs yesterday; this week (Monday to today) vs the same days last week;
 * this month (1st to today) vs the same days last month; a custom range vs the
 * range of equal length just before it.
 */
export function periodRanges(
  kind: PeriodKind,
  now: Date,
  custom?: Range,
): { current: Range; previous: Range } {
  const today = dayKey(now);
  if (kind === "today")
    return {
      current: { from: today, to: today },
      previous: { from: addDays(today, -1), to: addDays(today, -1) },
    };
  if (kind === "week") {
    const monday = addDays(today, -((now.getDay() + 6) % 7));
    return {
      current: { from: monday, to: today },
      previous: { from: addDays(monday, -7), to: addDays(today, -7) },
    };
  }
  if (kind === "month") {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    const prevFirst = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevLastDay = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    const prevTo = new Date(
      now.getFullYear(),
      now.getMonth() - 1,
      Math.min(now.getDate(), prevLastDay),
    );
    return {
      current: { from: dayKey(first), to: today },
      previous: { from: dayKey(prevFirst), to: dayKey(prevTo) },
    };
  }
  const c = custom && custom.from <= custom.to ? custom : { from: today, to: today };
  const len = rangeDays(c);
  return { current: c, previous: { from: addDays(c.from, -len), to: addDays(c.from, -1) } };
}

/** % change from previous to current; null when there is nothing to compare with. */
export function pctChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export interface DayPoint {
  day: string;
  revenue: number;
  cogs: number;
  gross_profit: number;
  orders: number;
}
export interface Bucket {
  /** First day of the bucket. */
  start: string;
  revenue: number;
  gross_profit: number;
  orders: number;
}

function bucketStart(day: string, g: Granularity): string {
  if (g === "day") return day;
  const d = parseDay(day);
  if (g === "month") return dayKey(new Date(d.getFullYear(), d.getMonth(), 1));
  return addDays(day, -((d.getDay() + 6) % 7)); // Monday
}

/** Groups daily rows into day / week / month buckets covering the whole range, empty buckets included. */
export function bucketSeries(rows: DayPoint[], range: Range, g: Granularity): Bucket[] {
  const buckets = new Map<string, Bucket>();
  for (let d = range.from; d <= range.to; d = addDays(d, 1)) {
    const s = bucketStart(d, g);
    if (!buckets.has(s)) buckets.set(s, { start: s, revenue: 0, gross_profit: 0, orders: 0 });
  }
  for (const r of rows) {
    const b = buckets.get(bucketStart(r.day, g));
    if (!b) continue;
    b.revenue += Number(r.revenue) || 0;
    b.gross_profit += Number(r.gross_profit) || 0;
    b.orders += Number(r.orders) || 0;
  }
  return [...buckets.values()];
}

/** How many times the average stock was sold during the period; null without stock. */
export function rotation(
  soldGrams: number,
  stockStartGrams: number,
  stockEndGrams: number,
): number | null {
  const avg = (stockStartGrams + stockEndGrams) / 2;
  return avg > 0 ? soldGrams / avg : null;
}

/** Days the current stock lasts at the period's selling pace; null when nothing was sold. */
export function daysOfCover(
  stockGrams: number,
  soldGrams: number,
  periodDays: number,
): number | null {
  if (soldGrams <= 0 || periodDays <= 0) return null;
  return stockGrams / (soldGrams / periodDays);
}

// ---- shapes returned by the analytics_sales / analytics_stock SQL functions

export interface SalesAnalytics {
  kpis: {
    revenue: number;
    subtotal: number;
    discounts: number;
    discounted_orders: number;
    cogs: number;
    gross_profit: number;
    orders: number;
    grams_sold: number;
    expenses: number;
    returned_count: number;
    returned_total: number;
    cancelled_count: number;
    cancelled_total: number;
  };
  by_day: DayPoint[];
  by_price_type: {
    price_type: "retail" | "wholesale";
    orders: number;
    revenue: number;
    gross_profit: number;
  }[];
  by_payment: { payment_method: "cash" | "card" | "credit"; orders: number; revenue: number }[];
  by_product: {
    item_id: string;
    item_type: "product" | "blend";
    name_fr: string;
    name_ar: string;
    category_id: number | null;
    grams: number;
    revenue: number;
    cogs: number;
    gross_profit: number;
    orders: number;
  }[];
  customers: {
    id: string;
    name: string;
    is_wholesale: boolean;
    credit_balance: number;
    orders: number;
    revenue: number;
  }[];
}

export interface StockAnalytics {
  products: {
    id: string;
    name_fr: string;
    name_ar: string;
    category_id: number | null;
    active: boolean;
    created_at: string;
    stock_grams: number;
    min_stock_grams: number;
    cost_per_kg: number;
    stock_value: number;
    stock_start: number;
    stock_end: number;
    sold_period_grams: number;
    sold_30d_grams: number;
    last_sale_at: string | null;
  }[];
  losses: {
    product_id: string;
    name_fr: string;
    name_ar: string;
    reason: "damaged" | "spilled" | "expired";
    grams: number;
    value: number;
  }[];
}
