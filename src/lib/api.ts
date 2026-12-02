// Data access: every Supabase read/write the pages use, wrapped in React Query.
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useAuth } from "./auth";
import { supabase } from "./supabase/client";
import type { Range, SalesAnalytics, StockAnalytics } from "./analytics";
import type { Json, Tables, TablesUpdate, Views } from "./supabase/types";

// Cost/profit columns are not readable by cashiers (column privileges), so never `select *`
// on products, sales or sale_items: always list the allowed columns.
const PRODUCT_COLUMNS =
  "id, name_fr, name_ar, category_id, sold_by, unit_grams, stock_grams, min_stock_grams, retail_price_per_kg, wholesale_price_per_kg, expiry_date, active, created_at, updated_at" as const;
const SALE_COLUMNS =
  "id, sale_number, sale_date, price_type, subtotal, discount, total, payment_method, customer_id, status, cashier_id, note, status_changed_at, created_at, items:sale_items(id, product_id, name_fr, name_ar, grams, units, unit_price, line_total), customer:customers(name), cashier:profiles!sales_cashier_id_fkey(full_name)" as const;

export type Product = Omit<Tables<"products">, "cost_per_kg">;
export type Category = Tables<"categories">;
export type Customer = Pick<
  Tables<"customers">,
  "id" | "name" | "phone" | "is_wholesale" | "credit_balance"
>;
export type MovementType = Tables<"stock_movements">["type"];
export type LossReason = NonNullable<Tables<"stock_movements">["reason"]>;
export type PaymentMethod = Tables<"sales">["payment_method"];
export type PriceType = Tables<"sales">["price_type"];
export interface SaleItem {
  id: number;
  product_id: string | null;
  name_fr: string;
  name_ar: string;
  grams: number;
  units: number | null;
  unit_price: number;
  line_total: number;
}
export interface Sale {
  id: string;
  sale_number: number;
  sale_date: string;
  price_type: PriceType;
  subtotal: number;
  discount: number;
  total: number;
  payment_method: PaymentMethod;
  status: Tables<"sales">["status"];
  cashier_id: string | null;
  note: string | null;
  items: SaleItem[];
  customer: { name: string } | null;
  cashier: { full_name: string } | null;
}
export interface Movement {
  id: number;
  product_id: string;
  type: MovementType;
  grams: number;
  stock_after: number;
  reason: LossReason | null;
  note: string | null;
  movement_date: string;
  user: { full_name: string } | null;
}

export const qk = {
  products: ["products"] as const,
  productCosts: ["product-costs"] as const,
  categories: ["categories"] as const,
  customers: ["customers"] as const,
  movements: ["movements"] as const,
  sales: ["sales"] as const,
  dashboard: ["dashboard"] as const,
  analytics: ["analytics"] as const,
  expenses: ["expenses"] as const,
  shop: ["shop-settings"] as const,
  profiles: ["profiles"] as const,
};

function check<R extends { data: unknown; error: { message: string } | null }>(
  res: R,
): NonNullable<R["data"]> {
  if (res.error) throw res.error;
  if (res.data === null || res.data === undefined) throw new Error("Réponse vide du serveur");
  return res.data as NonNullable<R["data"]>;
}

/** For calls that return nothing (void RPCs). */
function ok(res: { error: { message: string } | null }): void {
  if (res.error) throw res.error;
}

/** Everything that depends on stock levels or sales. */
function invalidateAfterStockChange(qc: QueryClient) {
  for (const key of [qk.products, qk.movements, qk.sales, qk.dashboard, qk.customers, qk.analytics])
    void qc.invalidateQueries({ queryKey: key });
}

// ---------------------------------------------------------------- reads

export function useCategories() {
  return useQuery({
    queryKey: qk.categories,
    queryFn: async () =>
      check(
        await supabase
          .from("categories")
          .select("id, slug, name_fr, name_ar, sort_order, created_at")
          .order("sort_order")
          .order("name_fr"),
      ),
    staleTime: 5 * 60_000,
  });
}

export function useProducts() {
  return useQuery({
    queryKey: qk.products,
    queryFn: async (): Promise<Product[]> =>
      check(await supabase.from("products").select(PRODUCT_COLUMNS).order("name_fr")),
  });
}

/** Purchase cost per kg, owner only (empty for cashiers). */
export function useProductCosts() {
  const { isOwner } = useAuth();
  return useQuery({
    queryKey: qk.productCosts,
    enabled: isOwner,
    queryFn: async () => {
      const rows = check(await supabase.from("product_costs").select("product_id, cost_per_kg"));
      return new Map(rows.map((r) => [r.product_id ?? "", r.cost_per_kg ?? 0]));
    },
  });
}

export function useCustomers() {
  return useQuery({
    queryKey: qk.customers,
    queryFn: async (): Promise<Customer[]> =>
      check(
        await supabase
          .from("customers")
          .select("id, name, phone, is_wholesale, credit_balance")
          .order("name"),
      ),
  });
}

export function useMovements(limit = 50) {
  return useQuery({
    queryKey: [...qk.movements, limit],
    queryFn: async (): Promise<Movement[]> =>
      check(
        await supabase
          .from("stock_movements")
          .select(
            "id, product_id, type, grams, stock_after, reason, note, movement_date, user:profiles!stock_movements_user_id_fkey(full_name)",
          )
          .order("movement_date", { ascending: false })
          .order("id", { ascending: false })
          .limit(limit),
      ),
  });
}

export function useSales(limit = 200) {
  return useQuery({
    queryKey: [...qk.sales, limit],
    queryFn: async (): Promise<Sale[]> =>
      check(
        await supabase
          .from("sales")
          .select(SALE_COLUMNS)
          .order("sale_date", { ascending: false })
          .limit(limit),
      ),
  });
}

export async function fetchSale(id: string): Promise<Sale> {
  return check(await supabase.from("sales").select(SALE_COLUMNS).eq("id", id).single());
}

export function useDailySales(fromDay: string) {
  return useQuery({
    queryKey: [...qk.dashboard, "daily", fromDay],
    queryFn: async (): Promise<Views<"daily_sales">[]> =>
      check(await supabase.from("daily_sales").select("*").gte("day", fromDay).order("day")),
  });
}

export function useTopProducts(limit = 6) {
  return useQuery({
    queryKey: [...qk.dashboard, "top", limit],
    queryFn: async (): Promise<Views<"top_products">[]> =>
      check(
        await supabase
          .from("top_products")
          .select("*")
          .eq("item_type", "product")
          .gt("grams_7d", 0)
          .order("grams_7d", { ascending: false })
          .limit(limit),
      ),
  });
}

export function useLowStock() {
  return useQuery({
    queryKey: [...qk.dashboard, "low-stock"],
    queryFn: async (): Promise<Views<"low_stock_products">[]> =>
      check(await supabase.from("low_stock_products").select("*")),
  });
}

// ---------------------------------------------------------------- writes

export interface ProductInput {
  name_fr: string;
  name_ar: string;
  category_id: number | null;
  sold_by: "weight" | "unit";
  unit_grams: number | null;
  min_stock_grams: number;
  cost_per_kg: number;
  retail_price_per_kg: number;
  wholesale_price_per_kg: number;
  expiry_date: string | null;
  active: boolean;
}

export function useSaveProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      input,
      openingStockGrams,
    }: {
      id?: string;
      input: ProductInput;
      openingStockGrams?: number;
    }) => {
      if (id) {
        ok(await supabase.from("products").update(input).eq("id", id));
        return id;
      }
      // stock_grams cannot be written directly: opening stock goes through a logged movement.
      const created = check(await supabase.from("products").insert(input).select("id").single());
      if (openingStockGrams && openingStockGrams > 0) {
        check(
          await supabase.rpc("record_stock_movement", {
            p_product_id: created.id,
            p_type: "in",
            p_grams: openingStockGrams,
            p_note: "Stock d'ouverture",
          }),
        );
      }
      return created.id;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.productCosts });
      invalidateAfterStockChange(qc);
    },
  });
}

export function useRecordMovement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (m: {
      productId: string;
      type: "in" | "out" | "loss" | "adjustment";
      grams: number;
      reason?: LossReason;
      note?: string;
    }) =>
      check(
        await supabase.rpc("record_stock_movement", {
          p_product_id: m.productId,
          p_type: m.type,
          p_grams: m.grams,
          ...(m.reason ? { p_reason: m.reason } : {}),
          ...(m.note ? { p_note: m.note } : {}),
        }),
      ),
    onSuccess: () => invalidateAfterStockChange(qc),
  });
}

export interface CartLine {
  product_id: string;
  grams?: number;
  units?: number;
}

export function useCompleteSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      items: CartLine[];
      priceType: PriceType;
      payment: PaymentMethod;
      discount: number;
      customerName?: string;
    }) => {
      const res = check(
        await supabase.rpc("complete_sale", {
          p_items: input.items as unknown as Json,
          p_price_type: input.priceType,
          p_payment_method: input.payment,
          p_discount: input.discount,
          ...(input.customerName ? { p_customer_name: input.customerName } : {}),
        }),
      ) as { id: string; sale_number: number };
      return fetchSale(res.id);
    },
    onSuccess: () => invalidateAfterStockChange(qc),
  });
}

export function useReverseSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      kind,
      note,
    }: {
      id: string;
      kind: "cancel" | "return";
      note?: string;
    }) =>
      ok(
        await supabase.rpc(kind === "cancel" ? "cancel_sale" : "return_sale", {
          p_sale_id: id,
          ...(note ? { p_note: note } : {}),
        }),
      ),
    onSuccess: () => invalidateAfterStockChange(qc),
  });
}

// ---------------------------------------------------------------- categories (owner writes, everyone reads)

/** Refreshes every screen that lists or filters by category (POS, Stock, Analytics). */
function invalidateCategories(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: qk.categories });
  void qc.invalidateQueries({ queryKey: qk.products });
  void qc.invalidateQueries({ queryKey: qk.analytics });
}

export function useSaveCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      name_fr,
      name_ar,
    }: {
      id?: number;
      name_fr: string;
      name_ar: string;
    }): Promise<Category> => {
      const row = { name_fr: name_fr.trim(), name_ar: name_ar.trim() };
      const cols = "id, slug, name_fr, name_ar, sort_order, created_at" as const;
      return id
        ? check(await supabase.from("categories").update(row).eq("id", id).select(cols).single())
        : check(await supabase.from("categories").insert(row).select(cols).single());
    },
    onSuccess: (saved) => {
      // Show the new name everywhere at once, then refetch to be sure.
      qc.setQueryData<Category[]>(qk.categories, (old) =>
        old
          ? old.some((c) => c.id === saved.id)
            ? old.map((c) => (c.id === saved.id ? saved : c))
            : [...old, saved]
          : old,
      );
      invalidateCategories(qc);
    },
  });
}

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => ok(await supabase.from("categories").delete().eq("id", id)),
    onSuccess: (_r, id) => {
      qc.setQueryData<Category[]>(qk.categories, (old) => old?.filter((c) => c.id !== id));
      invalidateCategories(qc);
    },
  });
}

// ---------------------------------------------------------------- analytics (owner only)

export function useSalesAnalytics(range: Range) {
  const { isOwner } = useAuth();
  return useQuery({
    queryKey: [...qk.analytics, "sales", range.from, range.to],
    enabled: isOwner,
    queryFn: async () =>
      check(
        await supabase.rpc("analytics_sales", { p_from: range.from, p_to: range.to }),
      ) as unknown as SalesAnalytics,
  });
}

export function useStockAnalytics(range: Range) {
  const { isOwner } = useAuth();
  return useQuery({
    queryKey: [...qk.analytics, "stock", range.from, range.to],
    enabled: isOwner,
    queryFn: async () =>
      check(
        await supabase.rpc("analytics_stock", { p_from: range.from, p_to: range.to }),
      ) as unknown as StockAnalytics,
  });
}

export type Expense = Tables<"expenses">;

export function useExpenses(range: Range) {
  const { isOwner } = useAuth();
  return useQuery({
    queryKey: [...qk.expenses, range.from, range.to],
    enabled: isOwner,
    queryFn: async (): Promise<Expense[]> =>
      check(
        await supabase
          .from("expenses")
          .select("id, expense_date, label, category, amount, note, created_by, created_at")
          .gte("expense_date", range.from)
          .lte("expense_date", range.to)
          .order("expense_date", { ascending: false }),
      ),
  });
}

export function useAddExpense() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (e: { expense_date: string; label: string; amount: number }) =>
      ok(await supabase.from("expenses").insert(e)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.expenses });
      void qc.invalidateQueries({ queryKey: qk.analytics });
    },
  });
}

export function useDeleteExpense() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => ok(await supabase.from("expenses").delete().eq("id", id)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.expenses });
      void qc.invalidateQueries({ queryKey: qk.analytics });
    },
  });
}

// ---------------------------------------------------------------- shop settings & team

export type ShopSettings = Tables<"shop_settings">;

export function useShopSettings() {
  return useQuery({
    queryKey: qk.shop,
    queryFn: async (): Promise<ShopSettings | null> =>
      (
        await supabase
          .from("shop_settings")
          .select("id, name, address, phone, tax_id, receipt_footer, updated_at")
          .maybeSingle()
      ).data,
    staleTime: 10 * 60_000,
  });
}

export function useUpdateShopSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (
      s: Pick<ShopSettings, "name" | "address" | "phone" | "tax_id" | "receipt_footer">,
    ) => ok(await supabase.from("shop_settings").update(s).eq("id", 1)),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.shop }),
  });
}

export function useProfiles() {
  const { isOwner } = useAuth();
  return useQuery({
    queryKey: qk.profiles,
    enabled: isOwner,
    queryFn: async () =>
      check(
        await supabase
          .from("profiles")
          .select("id, full_name, role, active, created_at")
          .order("created_at"),
      ),
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string;
      patch: Pick<TablesUpdate<"profiles">, "full_name" | "role" | "active">;
    }) => ok(await supabase.from("profiles").update(patch).eq("id", id)),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.profiles }),
  });
}

// ---------------------------------------------------------------- errors

/** Turns database errors (raised by the SQL functions) into a message for the cashier. */
export function errorMessage(err: unknown, tx: (fr: string, ar: string) => string): string {
  const e = (err ?? {}) as { message?: string; code?: string };
  const msg = e.message ?? String(err);
  const detail = msg.includes(":") ? msg.slice(msg.indexOf(":") + 1).trim() : "";
  if (msg.startsWith("INSUFFICIENT_STOCK"))
    return `${tx("Stock insuffisant", "مخزون غير كاف")} : ${detail}`;
  if (msg.startsWith("NOT_AUTHORIZED") || e.code === "42501")
    return tx("Action réservée au propriétaire.", "هذه العملية لصاحب المحل فقط.");
  if (msg.startsWith("CUSTOMER_REQUIRED"))
    return tx("Nom du client requis pour une vente à crédit.", "اسم الحريف مطلوب للبيع بالدين.");
  if (msg.startsWith("EMPTY_CART")) return tx("Le panier est vide.", "السلة فارغة.");
  if (msg.startsWith("REASON_REQUIRED"))
    return tx("Choisissez la raison de la perte.", "اختر سبب الخسارة.");
  if (msg.startsWith("SALE_NOT_COMPLETED"))
    return tx(
      "Cette vente a déjà été annulée ou retournée.",
      "تم إلغاء أو إرجاع هذا البيع من قبل.",
    );
  if (msg.startsWith("PRODUCT_NOT_FOUND"))
    return `${tx("Article introuvable ou désactivé", "المادة غير موجودة أو معطلة")} ${detail}`;
  if (msg.startsWith("INVALID_QUANTITY")) return tx("Quantité invalide.", "كمية غير صالحة.");
  if (msg.startsWith("CATEGORY_NOT_EMPTY"))
    return tx(
      `Déplacez d'abord les produits : cette catégorie en contient encore ${detail}.`,
      `انقل المنتجات أولا: هذا الصنف يحتوي على ${detail} منتج.`,
    );
  if (e.code === "23505" && msg.includes("categories_name_ar"))
    return tx("Ce nom arabe est déjà utilisé.", "هذا الاسم العربي مستعمل.");
  if (e.code === "23505" && msg.includes("categories_"))
    return tx("Une catégorie porte déjà ce nom.", "يوجد صنف بهذا الاسم.");
  if (msg.startsWith("LAST_OWNER"))
    return tx(
      "Il doit rester au moins un propriétaire actif.",
      "يجب أن يبقى مالك نشط واحد على الأقل.",
    );
  if (e.code === "23505") return tx("Ce nom existe déjà.", "هذا الاسم موجود.");
  if (/failed to fetch|network/i.test(msg))
    return tx("Connexion impossible. Vérifiez internet.", "تعذر الاتصال. تحقق من الإنترنت.");
  return msg;
}
