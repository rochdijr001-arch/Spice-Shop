// Pure business rules (prices are per kg in DT, stock is in grams).
export type StockStatus = "ok" | "reorder" | "low";

export function lineTotal(grams: number, pricePerKg: number): number {
  return round3((grams / 1000) * pricePerKg);
}

export function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function cartTotals(lineTotals: number[], discount: number) {
  const subtotal = round3(lineTotals.reduce((s, n) => s + n, 0));
  const d = Math.min(Math.max(discount, 0), subtotal);
  return { subtotal, discount: round3(d), total: round3(subtotal - d) };
}

/** Low stock at or below minimum; reorder soon within 150% of minimum. */
export function stockStatus(stockG: number, minG: number): StockStatus {
  if (stockG <= minG) return "low";
  if (stockG <= minG * 1.5) return "reorder";
  return "ok";
}

export function profitSummary(revenue: number, cogs: number, expenses: number) {
  const gross = round3(revenue - cogs);
  return {
    revenue: round3(revenue),
    cogs: round3(cogs),
    gross,
    expenses: round3(expenses),
    net: round3(gross - expenses),
  };
}

/** Price of one unit (sachet, pot) from a per-kg price: 30 DT/kg, 200 g -> 6 DT. Same rounding as complete_sale. */
export function unitPrice(pricePerKg: number, unitGrams: number): number {
  return round3((pricePerKg * unitGrams) / 1000);
}

export function unitLineTotal(pricePerKg: number, unitGrams: number, units: number): number {
  return round3(unitPrice(pricePerKg, unitGrams) * units);
}

/** Gross margin as % of revenue, null when there is no revenue. */
export function marginPct(revenue: number, grossProfit: number): number | null {
  return revenue > 0 ? (grossProfit / revenue) * 100 : null;
}
