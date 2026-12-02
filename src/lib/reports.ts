// Owner reports: reorder suggestions, cash count and the texts shared on WhatsApp.
// Pure functions (no React, no Supabase) so they are easy to test.
import { round3 } from "./calc";
import { fmtDT, fmtWeight } from "./format";

type Tx = (fr: string, ar: string) => string;

// ------------------------------------------------------------------ bon de commande

/**
 * Quantity to order: enough to get back to twice the minimum stock, rounded up to
 * the next 500 g so it is easy to ask the supplier. 0 when nothing is needed.
 * stock 1,5 kg, minimum 2 kg -> 4 - 1,5 = 2,5 kg.
 */
export function suggestOrderGrams(stockG: number, minG: number): number {
  if (!(minG > 0)) return 0;
  const need = 2 * minG - Math.max(stockG, 0);
  return need > 0 ? Math.ceil(need / 500) * 500 : 0;
}

export interface OrderLine {
  name: string;
  grams: number;
}

export function purchaseOrderText(shop: string, day: string, lines: OrderLine[], tx: Tx): string {
  const items = lines.filter((l) => l.grams > 0).map((l) => `• ${l.name} : ${fmtWeight(l.grams)}`);
  return [
    `${tx("Bon de commande", "طلب شراء")} — ${shop}`,
    day,
    "",
    ...items,
    "",
    tx(`${items.length} article(s). Merci !`, `${items.length} مادة. شكرا!`),
  ].join("\n");
}

// ------------------------------------------------------------------ crédit client

export function creditReminderText(name: string, balance: number, shop: string, tx: Tx): string {
  return tx(
    `Bonjour ${name}, petit rappel de ${shop} : votre solde à régler est de ${fmtDT(balance)}. Merci et à bientôt !`,
    `السلام عليكم ${name}، تذكير من ${shop}: المبلغ المتبقي عليك هو ${fmtDT(balance)}. شكرا وإلى اللقاء!`,
  );
}

// ------------------------------------------------------------------ clôture de caisse

/** Tunisian notes and coins, in DT. */
export const TN_DENOMINATIONS = [50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05] as const;

export function sumDenominations(counts: Partial<Record<number, number>>): number {
  return round3(
    TN_DENOMINATIONS.reduce((s, d) => s + d * Math.max(0, Math.floor(counts[d] ?? 0)), 0),
  );
}

/** Cash that should be in the drawer: float + cash sales + credit repaid in cash - cash taken out. */
export function expectedCash(x: {
  openingFloat: number;
  cashSales: number;
  cashPayments: number;
  cashOut: number;
}): number {
  return round3(x.openingFloat + x.cashSales + x.cashPayments - x.cashOut);
}

// ------------------------------------------------------------------ résumé du jour

export interface DailySummary {
  dayLabel: string;
  shop: string;
  revenue: number;
  grossProfit: number | null;
  orders: number;
  expenses: number;
  byPayment: { cash: number; card: number; credit: number };
  top: { name: string; grams: number; revenue: number }[];
  lowStock: { name: string; stockG: number; minG: number }[];
}

export function averageBasket(revenue: number, orders: number): number {
  return orders > 0 ? round3(revenue / orders) : 0;
}

export function dailySummaryText(s: DailySummary, tx: Tx): string {
  const lines = [
    `${tx("Résumé du jour", "ملخص اليوم")} — ${s.shop}`,
    s.dayLabel,
    "",
    `${tx("Chiffre d'affaires", "رقم المعاملات")} : ${fmtDT(s.revenue)}`,
  ];
  if (s.grossProfit !== null)
    lines.push(`${tx("Marge brute", "الربح الإجمالي")} : ${fmtDT(s.grossProfit)}`);
  lines.push(
    `${tx("Commandes", "الطلبات")} : ${s.orders} (${tx("panier moyen", "معدل السلة")} ${fmtDT(averageBasket(s.revenue, s.orders))})`,
    `${tx("Espèces", "نقدا")} ${fmtDT(s.byPayment.cash)} · ${tx("Carte", "بطاقة")} ${fmtDT(s.byPayment.card)} · ${tx("Crédit", "دين")} ${fmtDT(s.byPayment.credit)}`,
  );
  if (s.expenses > 0) lines.push(`${tx("Dépenses", "المصاريف")} : ${fmtDT(s.expenses)}`);
  if (s.top.length) {
    lines.push("", tx("Meilleures ventes :", "الأكثر مبيعا:"));
    for (const t of s.top) lines.push(`• ${t.name} : ${fmtWeight(t.grams)} (${fmtDT(t.revenue)})`);
  }
  lines.push("");
  if (s.lowStock.length) {
    lines.push(tx(`Stock bas (${s.lowStock.length}) :`, `مخزون منخفض (${s.lowStock.length}):`));
    for (const l of s.lowStock) {
      const [stock, min] = [fmtWeight(l.stockG), fmtWeight(l.minG)];
      lines.push(
        tx(
          `• ${l.name} : stock ${stock}, minimum ${min}`,
          `• ${l.name} : المخزون ${stock}، الحد الأدنى ${min}`,
        ),
      );
    }
  } else lines.push(tx("Stock : aucune alerte.", "المخزون: لا توجد تنبيهات."));
  return lines.join("\n");
}
