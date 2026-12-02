// Owner backup: every table the app uses, one Excel tab each, read 1000 rows at a time.
// This is a readable copy for the owner (and the accountant). The full technical backup
// is Supabase's own daily backup (see README, "Sauvegardes").
import { downloadXlsx, type SheetSpec } from "./excel";
import type { Cell } from "./import";
import { supabase } from "./supabase/client";

type Tx = (fr: string, ar: string) => string;

interface TableSpec {
  table: string;
  sheet: string;
  /** Columns readable by the owner (cost columns are hidden on some tables). */
  columns: string;
  order: string;
  /** Missing on older databases (migration not run yet): skipped, not an error. */
  optional?: boolean;
}

const TABLES: TableSpec[] = [
  {
    table: "products",
    sheet: "Produits",
    columns:
      "id, name_fr, name_ar, aliases, category_id, sold_by, unit_grams, stock_grams, min_stock_grams, retail_price_per_kg, wholesale_price_per_kg, expiry_date, active, created_at, updated_at",
    order: "name_fr",
  },
  {
    table: "product_costs",
    sheet: "Coûts produits",
    columns: "product_id, cost_per_kg",
    order: "product_id",
  },
  {
    table: "categories",
    sheet: "Catégories",
    columns: "id, name_fr, name_ar, sort_order",
    order: "id",
  },
  {
    table: "sales",
    sheet: "Ventes",
    columns:
      "id, sale_number, sale_date, price_type, subtotal, discount, total, payment_method, customer_id, status, cashier_id, note, status_changed_at, created_at",
    order: "sale_number",
  },
  {
    table: "sale_items",
    sheet: "Lignes de vente",
    columns: "id, sale_id, product_id, name_fr, name_ar, grams, units, unit_price, line_total",
    order: "id",
  },
  {
    table: "stock_movements",
    sheet: "Mouvements de stock",
    columns:
      "id, product_id, type, grams, stock_after, reason, note, sale_id, movement_date, user_id",
    order: "id",
  },
  {
    table: "customers",
    sheet: "Clients",
    columns: "id, name, phone, is_wholesale, credit_balance, notes, created_at",
    order: "name",
  },
  {
    table: "customer_payments",
    sheet: "Paiements clients",
    columns: "id, customer_id, amount, method, note, paid_at, created_by, cancelled_at",
    order: "paid_at",
    optional: true,
  },
  {
    table: "expenses",
    sheet: "Dépenses",
    columns: "id, expense_date, label, category, amount, note, created_at",
    order: "expense_date",
    optional: true,
  },
  {
    table: "cash_closings",
    sheet: "Clôtures de caisse",
    columns:
      "day, orders, revenue, cash_sales, card_sales, credit_sales, cash_payments, card_payments, opening_float, cash_out, expected_cash, counted_cash, difference, note, closed_at",
    order: "day",
    optional: true,
  },
  {
    table: "profiles",
    sheet: "Équipe",
    columns: "id, full_name, role, active, created_at",
    order: "created_at",
  },
  {
    table: "shop_settings",
    sheet: "Boutique",
    columns: "name, address, phone, tax_id, receipt_footer",
    order: "id",
    optional: true,
  },
];

const PAGE = 1000;

async function readAll(t: TableSpec): Promise<Record<string, unknown>[] | null> {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    // Table names come from the list above; the generated types cannot follow a variable.
    const { data, error } = await supabase
      .from(t.table as "products")
      .select(t.columns)
      .order(t.order as "id")
      .range(from, from + PAGE - 1);
    if (error) {
      if (t.optional && ["42P01", "PGRST205", "42703"].includes(error.code)) return null;
      throw error;
    }
    const page = (data ?? []) as unknown as Record<string, unknown>[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

const toCell = (v: unknown): Cell =>
  v === null || v === undefined
    ? null
    : typeof v === "number" || typeof v === "string" || typeof v === "boolean"
      ? v
      : JSON.stringify(v);

/** Downloads "sauvegarde-spice-AAAA-MM-JJ.xlsx". Returns the number of rows saved. */
export async function exportBackup(
  day: string,
  tx: Tx,
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  const sheets: SheetSpec[] = [];
  let count = 0;
  for (const [i, t] of TABLES.entries()) {
    const rows = await readAll(t);
    onProgress?.(i + 1, TABLES.length);
    if (!rows) continue;
    const cols = t.columns.split(",").map((c) => c.trim());
    sheets.push({
      sheet: t.sheet,
      rows: [cols, ...rows.map((r) => cols.map((c) => toCell(r[c])))],
      widths: cols.map((c) => (/name|label|note|aliases|footer|address/.test(c) ? 28 : 16)),
    });
    count += rows.length;
  }
  sheets.unshift({
    sheet: tx("Lisez-moi", "اقرأني"),
    rows: [
      [tx("Sauvegarde Spice Shop", "نسخة احتياطية")],
      [`${tx("Date", "التاريخ")} : ${day}`],
      [tx(`${count} lignes au total, un onglet par table.`, `${count} سطر، ورقة لكل جدول.`)],
      [
        tx(
          "Les montants sont en DT, les poids en grammes, les dates en heure UTC.",
          "المبالغ بالدينار، الأوزان بالغرام، التواريخ بتوقيت UTC.",
        ),
      ],
    ],
    widths: [80],
  });
  await downloadXlsx(`sauvegarde-spice-${day}.xlsx`, sheets);
  return count;
}
