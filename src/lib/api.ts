// Data access: every Supabase read/write the pages use, wrapped in React Query.
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useAuth } from "./auth";
import { supabase } from "./supabase/client";
import type { Range, SalesAnalytics, StockAnalytics } from "./analytics";
import type { ImportRow } from "./import";
import {
  cachedRead,
  deletePending,
  isNetworkError,
  readCache,
  savePending,
  setOnline,
  writeCache,
  type PendingSaleArgs,
} from "./offline";
import type { Json, Tables, TablesUpdate, Views } from "./supabase/types";

// Cost/profit columns are not readable by cashiers (column privileges), so never `select *`
// on products, sales or sale_items: always list the allowed columns.
const PRODUCT_COLUMNS =
  "id, name_fr, name_ar, aliases, image_url, pinned, category_id, sold_by, unit_grams, stock_grams, min_stock_grams, retail_price_per_kg, wholesale_price_per_kg, expiry_date, active, created_at, updated_at" as const;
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
  /** Saved on this device only, waiting for the internet (no sale number yet). */
  offline?: boolean;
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
  payments: ["customer-payments"] as const,
  closings: ["cash-closings"] as const,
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
export function invalidateAfterStockChange(qc: QueryClient) {
  for (const key of [qk.products, qk.movements, qk.sales, qk.dashboard, qk.customers, qk.analytics])
    void qc.invalidateQueries({ queryKey: key });
}

// ---------------------------------------------------------------- reads

export function useCategories() {
  return useQuery({
    queryKey: qk.categories,
    queryFn: () =>
      cachedRead("categories", async () =>
        check(
          await supabase
            .from("categories")
            .select("id, slug, name_fr, name_ar, sort_order, created_at")
            .order("sort_order")
            .order("name_fr"),
        ),
      ),
    staleTime: 5 * 60_000,
  });
}

const PRODUCTS_CACHE = "products";

export function useProducts() {
  return useQuery({
    queryKey: qk.products,
    queryFn: (): Promise<Product[]> =>
      cachedRead(PRODUCTS_CACHE, async () =>
        check(await supabase.from("products").select(PRODUCT_COLUMNS).order("name_fr")),
      ),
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
    queryFn: (): Promise<Customer[]> =>
      cachedRead("customers", async () =>
        check(
          await supabase
            .from("customers")
            .select("id, name, phone, is_wholesale, credit_balance")
            .order("name"),
        ),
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

/** Sales count per product over 30 days, for the till's "Favoris" row. */
export function usePosFavorites() {
  return useQuery({
    queryKey: [...qk.dashboard, "pos-favorites"],
    queryFn: async () => {
      const rows = await cachedRead("pos-favorites", async () =>
        check(
          await supabase
            .from("pos_favorites")
            .select("product_id, orders_30d")
            .order("orders_30d", { ascending: false })
            .limit(50),
        ),
      );
      return new Map(rows.map((r) => [r.product_id ?? "", r.orders_30d ?? 0]));
    },
    staleTime: 5 * 60_000,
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
  aliases: string;
  image_url: string | null;
  pinned: boolean;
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

/** Pin / unpin a product in the till's "Favoris" row (owner). */
export function useSetPinned() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, pinned }: { id: string; pinned: boolean }) =>
      ok(await supabase.from("products").update({ pinned }).eq("id", id)),
    onMutate: ({ id, pinned }) =>
      qc.setQueryData<Product[]>(qk.products, (old) =>
        old?.map((p) => (p.id === id ? { ...p, pinned } : p)),
      ),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.products }),
  });
}

export interface MovementInput {
  productId: string;
  type: "in" | "out" | "loss" | "adjustment";
  grams: number;
  reason?: LossReason;
  note?: string;
}

/** Plain call (no hook): also used by "Annuler" toasts, which outlive the dialog. */
export async function recordMovement(m: MovementInput) {
  return check(
    await supabase.rpc("record_stock_movement", {
      p_product_id: m.productId,
      p_type: m.type,
      p_grams: m.grams,
      ...(m.reason ? { p_reason: m.reason } : {}),
      ...(m.note ? { p_note: m.note } : {}),
    }),
  );
}

export function useRecordMovement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: recordMovement,
    onSuccess: () => invalidateAfterStockChange(qc),
  });
}

export interface CartLine {
  product_id: string;
  grams?: number;
  units?: number;
}

export interface SaleInput {
  items: CartLine[];
  priceType: PriceType;
  payment: PaymentMethod;
  discount: number;
  customerName?: string;
  /** Who sells: offline sales are only sent again by the same user. */
  userId: string;
  cashierName: string;
  /** What the till computed, used for the receipt when the sale is saved offline. */
  preview: { items: Omit<SaleItem, "id">[]; subtotal: number; total: number };
}

type SaleResult = { id: string; sale_number: number; total: number; duplicate?: boolean };

/**
 * Records a sale once: complete_sale_once (database/007) ignores a client_ref it has
 * already seen. Before 007 is installed it falls back to complete_sale.
 */
export async function sendSale(
  clientRef: string,
  args: PendingSaleArgs,
  saleDate?: string,
): Promise<SaleResult> {
  const items = args.p_items as Json;
  const res = await supabase.rpc("complete_sale_once", {
    ...args,
    p_items: items,
    p_client_ref: clientRef,
    ...(saleDate ? { p_sale_date: saleDate } : {}),
  });
  if (res.error?.code === "PGRST202")
    return check(
      await supabase.rpc("complete_sale", { ...args, p_items: items }),
    ) as unknown as SaleResult;
  return check(res) as unknown as SaleResult;
}

/** Changes the stock shown on this device (offline sale, or its undo). */
export function adjustLocalStock(
  qc: QueryClient,
  items: { product_id: string | null; grams: number }[],
  sign: 1 | -1,
) {
  const apply = (list: Product[] | undefined) =>
    list?.map((p) => {
      const g = items.filter((i) => i.product_id === p.id).reduce((t, i) => t + i.grams, 0);
      return g ? { ...p, stock_grams: p.stock_grams + sign * g } : p;
    });
  const next = apply(
    qc.getQueryData<Product[]>(qk.products) ?? readCache<Product[]>(PRODUCTS_CACHE),
  );
  if (!next) return;
  qc.setQueryData(qk.products, next);
  writeCache(PRODUCTS_CACHE, next);
}

function localSale(input: SaleInput, id: string, saleNumber: number, offline: boolean): Sale {
  return {
    id,
    sale_number: saleNumber,
    sale_date: new Date().toISOString(),
    price_type: input.priceType,
    subtotal: input.preview.subtotal,
    discount: input.discount,
    total: input.preview.total,
    payment_method: input.payment,
    status: "completed",
    cashier_id: input.userId,
    note: null,
    items: input.preview.items.map((it, i) => ({ ...it, id: i + 1 })),
    customer: input.customerName ? { name: input.customerName } : null,
    cashier: { full_name: input.cashierName },
    ...(offline ? { offline: true } : {}),
  };
}

export function useCompleteSale() {
  const qc = useQueryClient();
  return useMutation({
    // Run even when the browser says it is offline: the sale is then kept on the device.
    networkMode: "always",
    mutationFn: async (input: SaleInput): Promise<Sale> => {
      const clientRef = crypto.randomUUID();
      const args: PendingSaleArgs = {
        p_items: input.items,
        p_price_type: input.priceType,
        p_payment_method: input.payment,
        p_discount: input.discount,
        ...(input.customerName ? { p_customer_name: input.customerName } : {}),
      };
      let res: SaleResult;
      try {
        res = await sendSale(clientRef, args);
      } catch (err) {
        if (!isNetworkError(err)) throw err;
        setOnline(false);
        await savePending({
          client_ref: clientRef,
          user_id: input.userId,
          created_at: new Date().toISOString(),
          args,
          total: input.preview.total,
          label: input.preview.items.map((i) => i.name_fr).join(", "),
          attempts: 0,
          error: null,
        });
        adjustLocalStock(qc, input.preview.items, -1);
        return localSale(input, clientRef, 0, true);
      }
      try {
        return await fetchSale(res.id);
      } catch (err) {
        // Recorded, but the answer got lost on the way back: print what the till knows.
        if (!isNetworkError(err)) throw err;
        return localSale(input, res.id, res.sale_number, false);
      }
    },
    onSuccess: (sale) => {
      if (!sale.offline) invalidateAfterStockChange(qc);
    },
  });
}

/** "Annuler" on a sale that never left this device: forget it and put the stock back. */
export async function discardOfflineSale(qc: QueryClient, sale: Sale): Promise<void> {
  await deletePending(sale.id);
  adjustLocalStock(qc, sale.items, 1);
}

/** Plain call (no hook): also used by the "Annuler" toast after a sale. */
export async function reverseSale({
  id,
  kind,
  note,
}: {
  id: string;
  kind: "cancel" | "return";
  note?: string;
}) {
  ok(
    await supabase.rpc(kind === "cancel" ? "cancel_sale" : "return_sale", {
      p_sale_id: id,
      ...(note ? { p_note: note } : {}),
    }),
  );
}

export function useReverseSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: reverseSale,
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

const SHOP_BASE_COLUMNS = "id, name, address, phone, tax_id, receipt_footer, updated_at";

export function useShopSettings() {
  return useQuery({
    queryKey: qk.shop,
    queryFn: (): Promise<ShopSettings | null> =>
      cachedRead("shop", async () => {
        const res = await supabase
          .from("shop_settings")
          .select(`${SHOP_BASE_COLUMNS}, logo_url, setup_done, receipt_width`)
          .maybeSingle();
        if (!res.error) return res.data;
        if (isNetworkError(res.error)) throw res.error;
        // Before database/007: 80 mm receipts. Before 006: no logo, no setup assistant.
        const v6 = await supabase
          .from("shop_settings")
          .select(`${SHOP_BASE_COLUMNS}, logo_url, setup_done`)
          .maybeSingle();
        if (!v6.error) return v6.data ? { ...v6.data, receipt_width: 80 } : null;
        const legacy = await supabase.from("shop_settings").select(SHOP_BASE_COLUMNS).maybeSingle();
        if (legacy.error) throw legacy.error;
        return legacy.data
          ? { ...legacy.data, logo_url: null, setup_done: true, receipt_width: 80 }
          : null;
      }),
    staleTime: 10 * 60_000,
  });
}

export type ShopSettingsInput = Partial<
  Pick<
    ShopSettings,
    | "name"
    | "address"
    | "phone"
    | "tax_id"
    | "receipt_footer"
    | "logo_url"
    | "setup_done"
    | "receipt_width"
  >
>;

export function useUpdateShopSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (s: ShopSettingsInput) =>
      ok(await supabase.from("shop_settings").update(s).eq("id", 1)),
    onSuccess: (_r, s) => {
      // Apply at once (e.g. setup_done, so the shell does not reopen the assistant).
      qc.setQueryData<ShopSettings | null>(qk.shop, (old) => (old ? { ...old, ...s } : old));
      void qc.invalidateQueries({ queryKey: qk.shop });
    },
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

// ---------------------------------------------------------------- customers & credit (owner)

export function useSaveCustomer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...row
    }: {
      id?: string;
      name: string;
      phone: string | null;
      is_wholesale: boolean;
    }) =>
      id
        ? ok(await supabase.from("customers").update(row).eq("id", id))
        : ok(await supabase.from("customers").insert(row)),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.customers }),
  });
}

export type CustomerPayment = Tables<"customer_payments">;

/** Recent payments of all customers (for "last payment" and the history). */
export function useCustomerPayments() {
  const { isOwner } = useAuth();
  return useQuery({
    queryKey: qk.payments,
    enabled: isOwner,
    queryFn: async (): Promise<CustomerPayment[]> =>
      check(
        await supabase
          .from("customer_payments")
          .select("id, customer_id, amount, method, note, paid_at, created_by, cancelled_at")
          .order("paid_at", { ascending: false })
          .limit(1000),
      ),
  });
}

/** Credit sales of one customer, newest first. */
export function useCustomerCreditSales(customerId: string | null) {
  return useQuery({
    queryKey: [...qk.sales, "customer", customerId],
    enabled: !!customerId,
    queryFn: async () =>
      check(
        await supabase
          .from("sales")
          .select("id, sale_number, sale_date, total, payment_method, status")
          .eq("customer_id", customerId ?? "")
          .eq("payment_method", "credit")
          .order("sale_date", { ascending: false })
          .limit(100),
      ),
  });
}

function invalidateCredit(qc: QueryClient) {
  for (const key of [qk.customers, qk.payments, qk.closings, qk.analytics])
    void qc.invalidateQueries({ queryKey: key });
}

/** Plain calls: the "Annuler" toast must work even after the screen changed. */
export async function recordCustomerPayment(p: {
  customerId: string;
  amount: number;
  method: "cash" | "card";
}): Promise<CustomerPayment> {
  return check(
    await supabase.rpc("record_customer_payment", {
      p_customer_id: p.customerId,
      p_amount: p.amount,
      p_method: p.method,
    }),
  );
}

export async function cancelCustomerPayment(id: string): Promise<void> {
  ok(await supabase.rpc("cancel_customer_payment", { p_payment_id: id }));
}

export function useCreditActions() {
  const qc = useQueryClient();
  return {
    pay: async (p: Parameters<typeof recordCustomerPayment>[0]) => {
      const r = await recordCustomerPayment(p);
      invalidateCredit(qc);
      return r;
    },
    cancel: async (id: string) => {
      await cancelCustomerPayment(id);
      invalidateCredit(qc);
    },
  };
}

// ---------------------------------------------------------------- cash closing (owner)

export interface ClosingSummary {
  day: string;
  orders: number;
  revenue: number;
  cash_sales: number;
  card_sales: number;
  credit_sales: number;
  cash_payments: number;
  card_payments: number;
  cancelled: number;
}
export type CashClosing = Tables<"cash_closings">;

export function useClosingSummary(day: string) {
  const { isOwner } = useAuth();
  return useQuery({
    queryKey: [...qk.closings, "summary", day],
    enabled: isOwner && !!day,
    queryFn: async () =>
      check(
        await supabase.rpc("cash_closing_summary", { p_day: day }),
      ) as unknown as ClosingSummary,
  });
}

export function useCashClosings() {
  const { isOwner } = useAuth();
  return useQuery({
    queryKey: [...qk.closings, "list"],
    enabled: isOwner,
    queryFn: async (): Promise<CashClosing[]> =>
      check(
        await supabase
          .from("cash_closings")
          .select(
            "id, day, orders, revenue, cash_sales, card_sales, credit_sales, cash_payments, card_payments, opening_float, cash_out, expected_cash, counted_cash, difference, note, closed_by, closed_at",
          )
          .order("day", { ascending: false })
          .limit(60),
      ),
  });
}

export function useSaveCashClosing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (c: {
      day: string;
      openingFloat: number;
      cashOut: number;
      counted: number;
      note?: string;
    }): Promise<CashClosing> =>
      check(
        await supabase.rpc("save_cash_closing", {
          p_day: c.day,
          p_opening_float: c.openingFloat,
          p_cash_out: c.cashOut,
          p_counted_cash: c.counted,
          ...(c.note ? { p_note: c.note } : {}),
        }),
      ),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.closings }),
  });
}

// ---------------------------------------------------------------- product import (owner)

/**
 * Saves checked import rows: creates missing categories, creates new products (opening
 * stock as a logged movement), updates existing ones (stock set by an adjustment).
 */
export async function importProducts(
  rows: ImportRow[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ created: number; updated: number }> {
  const valid = rows.filter((r) => r.status !== "error");
  const total = valid.length;
  let done = 0;
  const step = () => onProgress?.(++done, total);

  const catIds = new Map<string, number>();
  for (const name of new Set(valid.filter((r) => r.newCategory).map((r) => r.categoryName))) {
    const c = check(
      await supabase
        .from("categories")
        .insert({ name_fr: name, name_ar: "" })
        .select("id")
        .single(),
    );
    catIds.set(name.toLocaleLowerCase("fr"), c.id);
  }
  const input = (r: ImportRow): ProductInput => ({
    name_fr: r.name_fr,
    name_ar: r.name_ar,
    aliases: r.aliases,
    image_url: null,
    pinned: false,
    category_id: r.newCategory
      ? (catIds.get(r.categoryName.toLocaleLowerCase("fr")) ?? null)
      : r.categoryId,
    sold_by: r.sold_by,
    unit_grams: r.unit_grams,
    min_stock_grams: r.minGrams,
    cost_per_kg: r.cost,
    retail_price_per_kg: r.retail,
    wholesale_price_per_kg: r.wholesale,
    expiry_date: r.expiry,
    active: true,
  });

  let created = 0;
  let updated = 0;
  for (const r of valid) {
    if (r.existingId) {
      // Keep the existing photo and favourite flag: only the file's columns change.
      const { image_url: _img, pinned: _pin, ...patch } = input(r);
      ok(await supabase.from("products").update(patch).eq("id", r.existingId));
      if (r.stockGrams !== null)
        await recordMovement({
          productId: r.existingId,
          type: "adjustment",
          grams: r.stockGrams,
          note: "Import",
        });
      updated++;
    } else {
      const p = check(await supabase.from("products").insert(input(r)).select("id").single());
      if (r.stockGrams && r.stockGrams > 0)
        await recordMovement({
          productId: p.id,
          type: "in",
          grams: r.stockGrams,
          note: "Stock d'ouverture (import)",
        });
      created++;
    }
    step();
  }
  return { created, updated };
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
  // Column, table or function missing: a database/00X_*.sql migration was not run yet.
  if (["42703", "42P01", "42883", "PGRST202", "PGRST204", "PGRST205"].includes(e.code ?? ""))
    return tx(
      "La base de données doit être mise à jour : exécutez les fichiers database/00X_*.sql manquants dans Supabase (SQL Editor).",
      "يجب تحديث قاعدة البيانات: نفذ ملفات database/00X_*.sql الناقصة في Supabase (SQL Editor).",
    );
  if (msg.startsWith("PAYMENT_TOO_HIGH"))
    return tx(
      `Le montant dépasse ce que le client doit (${detail} DT).`,
      `المبلغ أكبر مما على الحريف (${detail} د.ت).`,
    );
  if (msg.startsWith("INVALID_AMOUNT")) return tx("Montant invalide.", "مبلغ غير صالح.");
  if (msg.startsWith("IMAGE_INVALID"))
    return tx(
      "Image illisible. Choisissez une photo JPG ou PNG.",
      "صورة غير صالحة. اختر صورة JPG أو PNG.",
    );
  if (/failed to fetch|network/i.test(msg))
    return tx("Connexion impossible. Vérifiez internet.", "تعذر الاتصال. تحقق من الإنترنت.");
  return msg;
}
