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

/**
 * "Par montant": grams to weigh so the line costs about `amount` DT.
 * 5 DT of cumin at 45 DT/kg -> 111 g. 0 when the price is unknown.
 */
export function gramsForAmount(amount: number, pricePerKg: number): number {
  if (!(amount > 0) || !(pricePerKg > 0)) return 0;
  return Math.round((amount * 1000) / pricePerKg);
}

/** Change to give back in cash: positive = give back, negative = still missing. */
export function changeDue(received: number, total: number): number {
  return round3(received - total);
}

/**
 * Quick "amount received" buttons for a cash total, using Tunisian notes and coins:
 * the exact amount, the next whole dinar, then the next 5, 10, 20 and 50 DT up.
 * 7,350 -> [7,35 ; 8 ; 10 ; 20 ; 50].
 */
export function cashSuggestions(total: number, max = 5): number[] {
  const t = round3(total);
  if (!(t > 0)) return [];
  const out = [t];
  for (const step of [1, 5, 10, 20, 50, 100]) {
    const v = Math.ceil(t / step) * step;
    if (!out.includes(v)) out.push(v);
  }
  return out.slice(0, max);
}

/**
 * "Favoris" row of the till: products the owner pinned, then the best sellers of the
 * last 30 days (by number of sales) up to `autoCount`. Inactive products are skipped.
 */
export function pickFavorites<P extends { id: string; active: boolean; pinned?: boolean }>(
  products: P[],
  salesCount: Map<string, number>,
  autoCount = 8,
): P[] {
  const active = products.filter((p) => p.active);
  const pinned = active.filter((p) => p.pinned);
  const auto = active
    .filter((p) => !p.pinned && (salesCount.get(p.id) ?? 0) > 0)
    .sort((a, b) => (salesCount.get(b.id) ?? 0) - (salesCount.get(a.id) ?? 0))
    .slice(0, autoCount);
  return [...pinned, ...auto];
}
