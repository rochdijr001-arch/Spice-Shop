import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Keyboard,
  Leaf,
  Loader2,
  Minus,
  PackagePlus,
  Plus,
  SearchX,
  Repeat,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { EmptyState, head, PageHeader, QueryState, Section } from "@/components/common";
import { ReceiptDialog, type CashInfo } from "@/components/receipt";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  discardOfflineSale,
  errorMessage,
  useCategories,
  useCompleteSale,
  useCustomers,
  usePosFavorites,
  useProducts,
  invalidateAfterStockChange,
  reverseSale,
  useSetPinned,
  type CartLine,
  type PaymentMethod,
  type PriceType,
  type Product,
  type Sale,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { catLabel } from "@/lib/categories";
import { findByBarcode, onPosInput } from "@/lib/devices";
import {
  cartTotals,
  cashSuggestions,
  changeDue,
  gramsForAmount,
  lineTotal,
  pickFavorites,
  unitLineTotal,
  unitPrice,
} from "@/lib/calc";
import { fmtDT, fmtWeight, parseDecimal, saleNo } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { loadLastSale, saveLastSale, type LastSale } from "@/lib/last-sale";
import { searchProducts } from "@/lib/search";
import { undoToast } from "@/lib/undo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/sales")({
  head: () => head("Caisse", "Vente au poids ou à l'unité, prix détail ou gros, reçu imprimable."),
  component: Pos,
});

const QUICK_GRAMS = [50, 100, 250, 500, 1000];
const QUICK_UNITS = [1, 2, 3, 5, 10];
const QUICK_AMOUNTS = [1, 2, 5, 10, 20];

interface CartItem {
  product: Product;
  /** Grams for weight products, units for unit products. */
  qty: number;
}

const isUnit = (p: Product) => p.sold_by === "unit" && !!p.unit_grams;
const gramsOf = (c: CartItem) => (isUnit(c.product) ? c.qty * (c.product.unit_grams ?? 0) : c.qty);
const priceKg = (p: Product, mode: PriceType) =>
  mode === "retail" ? p.retail_price_per_kg : p.wholesale_price_per_kg;
const lineOf = (c: CartItem, mode: PriceType) =>
  isUnit(c.product)
    ? unitLineTotal(priceKg(c.product, mode), c.product.unit_grams ?? 0, c.qty)
    : lineTotal(c.qty, priceKg(c.product, mode));

/** Enter means "pay" everywhere except in fields that use Enter themselves. */
const ENTER_OWNERS = "input, textarea, select, a, [role='combobox'], [contenteditable='true']";

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-current/30 px-1.5 py-0.5 font-mono text-[10px] font-medium opacity-70">
      {children}
    </kbd>
  );
}

function Pos() {
  const { tx, lang } = useI18n();
  const { isOwner, session, profile } = useAuth();
  const userId = session?.user.id ?? "";
  const products = useProducts();
  const categories = useCategories();
  const customers = useCustomers();
  const favoritesStats = usePosFavorites();
  const completeSale = useCompleteSale();
  const qc = useQueryClient();
  const setPinned = useSetPinned();

  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [selId, setSelId] = useState<string | null>(null);
  const [qtyMode, setQtyMode] = useState<"weight" | "amount">("weight");
  const [custom, setCustom] = useState("");
  const [customUnit, setCustomUnit] = useState<"g" | "kg">("g");
  const [mode, setMode] = useState<PriceType>("retail");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discount, setDiscount] = useState("");
  const [payment, setPayment] = useState<PaymentMethod>("cash");
  const [customer, setCustomer] = useState("");
  const [received, setReceived] = useState("");
  const [receipt, setReceipt] = useState<{ sale: Sale; cash?: CashInfo } | null>(null);
  const [lastSale, setLastSale] = useState<LastSale | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const qtyRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => setLastSale(userId ? loadLastSale(userId) : null), [userId]);

  // A deleted category must not leave the filter stuck on an empty list.
  const catFilter =
    cat === "all" || categories.data?.some((c) => String(c.id) === cat) ? cat : "all";
  const name = (x: { name_fr: string; name_ar: string }) =>
    lang === "ar" && x.name_ar ? x.name_ar : x.name_fr;
  const active = useMemo(() => (products.data ?? []).filter((p) => p.active), [products.data]);
  const byId = useMemo(() => new Map(active.map((p) => [p.id, p])), [active]);
  const sel = selId ? (byId.get(selId) ?? null) : null;
  const items = searchProducts(
    active.filter((p) => catFilter === "all" || String(p.category_id) === catFilter),
    q,
  );
  const favorites = useMemo(
    () => pickFavorites(active, favoritesStats.data ?? new Map<string, number>()),
    [active, favoritesStats.data],
  );
  const showFavorites = !q.trim() && catFilter === "all" && favorites.length > 0;

  // Always price and check against the latest product data (stock may change after another sale).
  const lines = cart.flatMap((c) => {
    const product = byId.get(c.product.id);
    return product ? [{ ...c, product }] : [];
  });
  const lineShort = (c: CartItem) => gramsOf(c) > c.product.stock_grams;
  const anyShort = lines.some(lineShort);

  const discountValue = parseDecimal(discount);
  const totals = cartTotals(
    lines.map((c) => lineOf(c, mode)),
    Number.isFinite(discountValue) ? discountValue : 0,
  );
  const receivedValue = parseDecimal(received);
  const hasReceived = payment === "cash" && Number.isFinite(receivedValue) && receivedValue > 0;
  const change = hasReceived ? changeDue(receivedValue, totals.total) : 0;
  const knownCustomer = customers.data?.find(
    (c) => c.name.toLowerCase() === customer.trim().toLowerCase(),
  );

  const add = (p: Product, qty: number) => {
    if (!(qty > 0)) return;
    setCart((c) => {
      const ex = c.find((x) => x.product.id === p.id);
      if (ex) return c.map((x) => (x === ex ? { ...x, qty: x.qty + qty } : x));
      return [...c, { product: p, qty }];
    });
  };

  /** Selects a product; `fromKeyboard` puts the cursor in the quantity field. */
  const pick = (p: Product, fromKeyboard = false) => {
    setSelId(p.id);
    setCustom("");
    if (isUnit(p)) setQtyMode("weight");
    if (fromKeyboard) setTimeout(() => qtyRef.current?.focus(), 0);
    else if (window.matchMedia("(max-width: 1023px)").matches)
      panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const addCustom = () => {
    if (!sel) return;
    const v = parseDecimal(custom);
    const qty = isUnit(sel)
      ? Math.round(v)
      : qtyMode === "amount"
        ? gramsForAmount(v, priceKg(sel, mode))
        : Math.round(customUnit === "kg" ? v * 1000 : v);
    if (!(qty > 0)) return void toast.error(tx("Quantité invalide.", "كمية غير صالحة."));
    add(sel, qty);
    setCustom("");
  };
  const step = (c: CartItem, dir: 1 | -1) => {
    const s = isUnit(c.product) ? 1 : 50;
    setCart((x) =>
      x.map((y) =>
        y.product.id === c.product.id ? { ...y, qty: Math.max(s, y.qty + dir * s) } : y,
      ),
    );
  };
  const remove = (c: CartItem) => setCart((x) => x.filter((y) => y.product.id !== c.product.id));

  const clearCart = () => {
    if (!cart.length) return;
    const snapshot = cart;
    setCart([]);
    undoToast(tx("Panier vidé", "تم إفراغ السلة"), () => setCart(snapshot), tx);
  };

  const newSale = () => {
    setReceipt(null);
    clearCart();
    setDiscount("");
    setCustomer("");
    setPayment("cash");
    setReceived("");
    setSelId(null);
    setQ("");
    setTimeout(() => searchRef.current?.focus(), 0);
  };

  const focusSearch = () => {
    searchRef.current?.focus();
    searchRef.current?.select();
  };

  const repeatLast = () => {
    if (!lastSale) return;
    let missing = 0;
    for (const it of lastSale.items) {
      const p = byId.get(it.product_id);
      if (p) add(p, it.qty);
      else missing++;
    }
    setMode(lastSale.priceType);
    if (missing)
      toast.warning(
        tx(
          `${missing} article(s) ne sont plus en vente et n'ont pas été ajoutés.`,
          `${missing} مادة لم تعد للبيع ولم تتم إضافتها.`,
        ),
      );
    else toast.success(tx("Dernière vente ajoutée au panier", "تمت إضافة آخر عملية بيع إلى السلة"));
  };

  const togglePin = (p: Product) =>
    setPinned.mutate(
      { id: p.id, pinned: !p.pinned },
      { onError: (err) => toast.error(errorMessage(err, tx)) },
    );

  const complete = () => {
    if (completeSale.isPending) return;
    if (!lines.length) return void toast.info(tx("Le panier est vide.", "السلة فارغة."));
    if (payment === "credit" && !customer.trim())
      return void toast.error(tx("Nom du client requis pour le crédit", "اسم الحريف مطلوب للدين"));
    if (anyShort)
      return void toast.error(
        tx("Stock insuffisant pour certains articles.", "المخزون غير كاف لبعض المواد."),
      );
    const payload: CartLine[] = lines.map((c) =>
      isUnit(c.product)
        ? { product_id: c.product.id, units: c.qty }
        : { product_id: c.product.id, grams: c.qty },
    );
    const cash: CashInfo | undefined =
      hasReceived && change >= 0 ? { received: receivedValue, change } : undefined;
    const snapshot = { cart: lines, mode, discount, customer, payment };
    const repeat: LastSale = {
      priceType: mode,
      items: lines.map((c) => ({ product_id: c.product.id, qty: c.qty })),
    };
    const preview = {
      subtotal: totals.subtotal,
      total: totals.total,
      items: lines.map((c) => {
        const price = priceKg(c.product, mode);
        const unit = isUnit(c.product);
        return {
          product_id: c.product.id,
          name_fr: c.product.name_fr,
          name_ar: c.product.name_ar,
          grams: gramsOf(c),
          units: unit ? c.qty : null,
          unit_price: unit ? unitPrice(price, c.product.unit_grams ?? 0) : price,
          line_total: lineOf(c, mode),
        };
      }),
    };
    completeSale.mutate(
      {
        items: payload,
        priceType: mode,
        payment,
        discount: totals.discount,
        ...(customer.trim() ? { customerName: customer.trim() } : {}),
        userId,
        cashierName: profile?.full_name ?? "",
        preview,
      },
      {
        onSuccess: (sale) => {
          setReceipt(cash ? { sale, cash } : { sale });
          setCart([]);
          setDiscount("");
          setCustomer("");
          setPayment("cash");
          setReceived("");
          setLastSale(repeat);
          if (userId) saveLastSale(userId, repeat);
          // 10 s to undo a mistake: cancels the sale (stock back) and refills the cart.
          const undo = () =>
            sale.offline
              ? discardOfflineSale(qc, sale)
              : reverseSale({
                  id: sale.id,
                  kind: "cancel",
                  note: tx("Annulée depuis la caisse", "ألغيت من نقطة البيع"),
                }).then(() => invalidateAfterStockChange(qc));
          undoToast(
            sale.offline
              ? tx(
                  "Vente gardée hors ligne · envoi automatique au retour d'internet",
                  "تم حفظ البيع دون اتصال · يرسل تلقائيا عند عودة الإنترنت",
                )
              : `${tx("Vente enregistrée", "تم تسجيل البيع")} · ${saleNo(sale.sale_number)}`,
            () =>
              void undo()
                .then(() => {
                  setReceipt(null);
                  setCart(snapshot.cart);
                  setMode(snapshot.mode);
                  setDiscount(snapshot.discount);
                  setCustomer(snapshot.customer);
                  setPayment(snapshot.payment);
                  toast.success(
                    tx(
                      "Vente annulée, stock remis. Le panier est revenu.",
                      "تم إلغاء البيع وإرجاع المخزون. عادت السلة.",
                    ),
                  );
                })
                .catch((err: unknown) => toast.error(errorMessage(err, tx))),
            tx,
            cash ? `${tx("Monnaie à rendre", "الباقي")} : ${fmtDT(cash.change)}` : undefined,
          );
        },
        onError: (err) => toast.error(errorMessage(err, tx)),
      },
    );
  };

  // Scale / barcode reader (none connected yet, see src/lib/devices.ts).
  const pickRef = useRef(pick);
  pickRef.current = pick;
  useEffect(
    () =>
      onPosInput((input) => {
        if (input.kind === "barcode") {
          const p = findByBarcode(active, input.code);
          if (p) pickRef.current(p, true);
          else toast.error(tx("Code-barres inconnu", "رمز غير معروف") + " : " + input.code);
        } else if (input.stable && input.grams > 0) {
          setQtyMode("weight");
          setCustom(String(input.grams));
          setCustomUnit("g");
        }
      }),
    [active, tx],
  );

  // Keyboard shortcuts: F2 new sale, F4 search, Enter pay, Esc empty the cart.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const dialogOpen = !!document.querySelector("[role='dialog'], [role='alertdialog']");
      if (e.key === "F2") {
        e.preventDefault();
        newSale();
      } else if (e.key === "F4") {
        e.preventDefault();
        if (!dialogOpen) focusSearch();
      } else if (dialogOpen) {
        return;
      } else if (e.key === "Escape") {
        clearCart();
      } else if (e.key === "Enter") {
        const t = e.target instanceof Element ? e.target : null;
        if (t?.closest(ENTER_OWNERS)) return;
        e.preventDefault(); // a focused tile or button must not be clicked again
        complete();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const priceText = (p: Product) =>
    isUnit(p) ? fmtDT(unitPrice(priceKg(p, mode), p.unit_grams ?? 0)) : fmtDT(priceKg(p, mode));
  const tile = (p: Product, compact = false) => (
    <ProductTile
      key={p.id}
      product={p}
      label={name(p)}
      price={priceText(p)}
      per={isUnit(p) ? tx("unité", "وحدة") : "kg"}
      stock={
        p.stock_grams <= 0
          ? tx("Rupture", "نفد")
          : isUnit(p)
            ? `${Math.floor(p.stock_grams / (p.unit_grams ?? 1))} ${tx("unités", "وحدات")}`
            : fmtWeight(p.stock_grams)
      }
      selected={selId === p.id}
      compact={compact}
      onPick={() => pick(p)}
      {...(isOwner
        ? {
            onTogglePin: () => togglePin(p),
            pinLabel: p.pinned
              ? tx("Retirer des favoris", "إزالة من المفضلة")
              : tx("Épingler en favori", "تثبيت في المفضلة"),
          }
        : {})}
    />
  );

  const amountPreview =
    sel && !isUnit(sel) && qtyMode === "amount" && parseDecimal(custom) > 0
      ? gramsForAmount(parseDecimal(custom), priceKg(sel, mode))
      : 0;

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title={tx("Caisse", "نقطة البيع")}
        actions={
          <>
            <ToggleGroup
              type="single"
              value={mode}
              onValueChange={(v) => v && setMode(v as PriceType)}
              variant="outline"
              size="lg"
            >
              <ToggleGroupItem value="retail">{tx("Détail", "تفصيل")}</ToggleGroupItem>
              <ToggleGroupItem value="wholesale">{tx("Gros", "جملة")}</ToggleGroupItem>
            </ToggleGroup>
            <Button
              variant="outline"
              size="lg"
              onClick={repeatLast}
              disabled={!lastSale || !products.data}
            >
              <Repeat className="size-4" />
              {tx("Répéter la dernière vente", "إعادة آخر عملية بيع")}
            </Button>
            <ShortcutsHelp />
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="@container min-w-0 space-y-4">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && items[0]) {
                  e.preventDefault();
                  pick(items[0], true);
                } else if (e.key === "Escape" && q) {
                  e.preventDefault();
                  e.stopPropagation();
                  setQ("");
                }
              }}
              placeholder={tx("Rechercher : kammoun, cumin, كمون…", "ابحث: كمون، kammoun، cumin…")}
              aria-label={tx("Rechercher un produit", "ابحث عن منتج")}
              className="h-12 ps-10 pe-16 text-base"
            />
            {q ? (
              <button
                type="button"
                onClick={() => setQ("")}
                className="absolute end-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                aria-label={tx("Effacer", "مسح")}
              >
                <X className="size-4" />
              </button>
            ) : (
              <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                <Kbd>F4</Kbd>
              </span>
            )}
          </div>

          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist">
            {[{ id: "all", label: tx("Tout", "الكل") }]
              .concat(
                (categories.data ?? []).map((c) => ({
                  id: String(c.id),
                  label: catLabel(c, lang),
                })),
              )
              .map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={catFilter === c.id}
                  onClick={() => setCat(c.id)}
                  className={cn(
                    "h-11 shrink-0 rounded-full border px-5 text-sm font-medium transition",
                    catFilter === c.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card hover:border-primary",
                  )}
                >
                  {c.label}
                </button>
              ))}
          </div>

          <QueryState query={products} rows={6}>
            {showFavorites && (
              <section aria-labelledby="pos-favorites">
                <h2
                  id="pos-favorites"
                  className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-muted-foreground"
                >
                  <Star className="size-4 fill-accent text-accent" />
                  {tx("Favoris", "المفضلة")}
                </h2>
                <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
                  {favorites.map((p) => tile(p, true))}
                </div>
              </section>
            )}
            {items.length === 0 &&
              (active.length === 0 ? (
                <EmptyState
                  icon={PackagePlus}
                  title={tx("Aucun produit à vendre", "لا توجد منتجات للبيع")}
                  text={
                    isOwner
                      ? tx(
                          "Ajoutez vos épices avec leur prix au kilo : elles apparaîtront ici en grandes tuiles.",
                          "أضف التوابل مع سعر الكيلو: ستظهر هنا في مربعات كبيرة.",
                        )
                      : tx(
                          "Demandez au propriétaire d'ajouter les produits dans la page Stock.",
                          "اطلب من صاحب المحل إضافة المنتجات في صفحة المخزون.",
                        )
                  }
                  action={
                    isOwner && (
                      <Button asChild className="bg-spice">
                        <Link to="/stock" search={{ new: true }}>
                          {tx("Ajouter un produit", "إضافة منتج")}
                        </Link>
                      </Button>
                    )
                  }
                />
              ) : (
                <EmptyState
                  compact
                  icon={SearchX}
                  title={tx("Aucun produit ne correspond", "لا يوجد منتج مطابق")}
                  text={tx(
                    "Essayez un autre nom : français, arabe ou tunisien.",
                    "جرب اسما آخر: بالعربية أو الفرنسية أو التونسية.",
                  )}
                  action={
                    <Button
                      variant="outline"
                      onClick={() => {
                        setQ("");
                        setCat("all");
                      }}
                    >
                      {tx("Afficher tous les produits", "عرض كل المنتجات")}
                    </Button>
                  }
                />
              ))}
            <div className="grid grid-cols-2 gap-3 @lg:grid-cols-3 @2xl:grid-cols-4">
              {items.map((p) => tile(p))}
            </div>
          </QueryState>
        </div>

        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <div ref={panelRef} className="scroll-mt-20">
            <Section title={sel ? name(sel) : tx("Choisir un produit", "اختر منتجا")}>
              {sel ? (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    {priceText(sel)} / {isUnit(sel) ? tx("unité", "وحدة") : "kg"} ·{" "}
                    {tx("Stock", "المخزون")} {fmtWeight(sel.stock_grams)}
                  </p>
                  {!isUnit(sel) && (
                    <ToggleGroup
                      type="single"
                      value={qtyMode}
                      onValueChange={(v) => {
                        if (!v) return;
                        setQtyMode(v as "weight" | "amount");
                        setCustom("");
                      }}
                      variant="outline"
                      size="lg"
                      className="w-full"
                    >
                      <ToggleGroupItem value="weight" className="flex-1">
                        {tx("Par poids", "بالوزن")}
                      </ToggleGroupItem>
                      <ToggleGroupItem value="amount" className="flex-1">
                        {tx("Par montant", "بالمبلغ")}
                      </ToggleGroupItem>
                    </ToggleGroup>
                  )}
                  <div className="grid grid-cols-5 gap-2">
                    {isUnit(sel)
                      ? QUICK_UNITS.map((n) => (
                          <Button
                            key={n}
                            variant="secondary"
                            className="h-14 text-base"
                            onClick={() => add(sel, n)}
                          >
                            ×{n}
                          </Button>
                        ))
                      : qtyMode === "amount"
                        ? QUICK_AMOUNTS.map((n) => (
                            <Button
                              key={n}
                              variant="secondary"
                              className="h-14 px-1 text-base"
                              onClick={() => add(sel, gramsForAmount(n, priceKg(sel, mode)))}
                            >
                              {n} DT
                            </Button>
                          ))
                        : QUICK_GRAMS.map((n) => (
                            <Button
                              key={n}
                              variant="secondary"
                              className="h-14 px-1 text-base"
                              onClick={() => add(sel, n)}
                            >
                              {n >= 1000 ? "1 kg" : `${n} g`}
                            </Button>
                          ))}
                  </div>
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      // Enter on an empty field = pay (F4, name, Enter, weight, Enter, Enter).
                      if (!custom.trim()) complete();
                      else addCustom();
                    }}
                  >
                    <Input
                      ref={qtyRef}
                      inputMode="decimal"
                      value={custom}
                      onChange={(e) => setCustom(e.target.value)}
                      className="h-12 text-lg"
                      placeholder={
                        isUnit(sel)
                          ? tx("Unités", "وحدات")
                          : qtyMode === "amount"
                            ? tx("Montant en DT", "المبلغ بالدينار")
                            : tx("Poids", "الوزن")
                      }
                      aria-label={
                        isUnit(sel)
                          ? tx("Unités", "وحدات")
                          : qtyMode === "amount"
                            ? tx("Montant en DT", "المبلغ بالدينار")
                            : tx("Poids personnalisé", "وزن مخصص")
                      }
                    />
                    {!isUnit(sel) && qtyMode === "weight" && (
                      <Select
                        value={customUnit}
                        onValueChange={(v) => setCustomUnit(v as "g" | "kg")}
                      >
                        <SelectTrigger className="h-12 w-20" aria-label={tx("Unité", "الوحدة")}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="g">g</SelectItem>
                          <SelectItem value="kg">kg</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                    <Button type="submit" className="h-12 px-5">
                      {tx("Ajouter", "أضف")}
                    </Button>
                  </form>
                  {amountPreview > 0 && (
                    <p className="rounded-lg bg-muted px-3 py-2 text-sm" aria-live="polite">
                      = <span className="font-semibold">{fmtWeight(amountPreview)}</span> →{" "}
                      {fmtDT(lineTotal(amountPreview, priceKg(sel, mode)))}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {tx("Touchez une épice pour choisir le poids.", "اضغط على تابل لاختيار الوزن.")}
                </p>
              )}
            </Section>
          </div>
          <Card className="shadow-card border-border/60 p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold">{tx("Panier", "السلة")}</h2>
              {lines.length > 0 && (
                <Button variant="ghost" size="sm" onClick={clearCart}>
                  <Trash2 className="size-3.5" />
                  {tx("Vider", "إفراغ")} <Kbd>Esc</Kbd>
                </Button>
              )}
            </div>
            {lines.length === 0 && (
              <p className="text-sm text-muted-foreground">{tx("Panier vide", "السلة فارغة")}</p>
            )}
            <ul className="space-y-3">
              {lines.map((c) => (
                <li key={c.product.id} className="border-b pb-2 last:border-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{name(c.product)}</div>
                      <div className="text-xs text-muted-foreground">
                        {isUnit(c.product)
                          ? `${c.qty} × ${fmtDT(unitPrice(priceKg(c.product, mode), c.product.unit_grams ?? 0))}`
                          : `${fmtWeight(c.qty)} × ${fmtDT(priceKg(c.product, mode))}/kg`}
                      </div>
                      {lineShort(c) && (
                        <div className="text-xs font-medium text-destructive">
                          {tx("Stock insuffisant", "مخزون غير كاف")} (
                          {fmtWeight(c.product.stock_grams)})
                        </div>
                      )}
                    </div>
                    <span className="whitespace-nowrap font-semibold">
                      {fmtDT(lineOf(c, mode))}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-end gap-1">
                    <Button
                      size="icon"
                      variant="outline"
                      className="size-9"
                      aria-label={tx("Diminuer", "إنقاص")}
                      onClick={() => step(c, -1)}
                    >
                      <Minus className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="outline"
                      className="size-9"
                      aria-label={tx("Augmenter", "زيادة")}
                      onClick={() => step(c, 1)}
                    >
                      <Plus className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-9 text-destructive"
                      aria-label={tx("Retirer", "حذف")}
                      onClick={() => remove(c)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="discount">{tx("Remise (DT)", "تخفيض (د.ت)")}</Label>
                <Input
                  id="discount"
                  inputMode="decimal"
                  className="h-10 w-28"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                />
              </div>
              <div>
                <Label className="mb-2 block">{tx("Paiement", "الدفع")}</Label>
                <ToggleGroup
                  type="single"
                  value={payment}
                  onValueChange={(v) => v && setPayment(v as PaymentMethod)}
                  variant="outline"
                  size="lg"
                  className="w-full"
                >
                  <ToggleGroupItem value="cash" className="flex-1">
                    {tx("Espèces", "نقدا")}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="card" className="flex-1">
                    {tx("Carte", "بطاقة")}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="credit" className="flex-1">
                    {tx("Crédit", "دين")}
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
              <div className="space-y-1">
                <Input
                  list="pos-customers"
                  value={customer}
                  onChange={(e) => setCustomer(e.target.value)}
                  aria-label={tx("Client", "الحريف")}
                  className="h-10"
                  placeholder={
                    payment === "credit"
                      ? tx("Nom du client (obligatoire)", "اسم الحريف (إجباري)")
                      : tx("Client (facultatif)", "الحريف (اختياري)")
                  }
                />
                <datalist id="pos-customers">
                  {customers.data?.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
                {knownCustomer ? (
                  <p className="text-xs text-muted-foreground">
                    {knownCustomer.is_wholesale && `${tx("Client gros", "حريف جملة")} · `}
                    {tx("Crédit en cours", "الدين الحالي")} : {fmtDT(knownCustomer.credit_balance)}
                  </p>
                ) : customer.trim() ? (
                  <p className="text-xs text-muted-foreground">
                    {tx("Nouveau client, il sera créé.", "حريف جديد، سيتم إنشاؤه.")}
                  </p>
                ) : null}
              </div>
              <div className="space-y-1 border-t pt-3 text-sm">
                <div className="flex justify-between">
                  <span>{tx("Sous-total", "المجموع الفرعي")}</span>
                  <span>{fmtDT(totals.subtotal)}</span>
                </div>
                {totals.discount > 0 && (
                  <div className="flex justify-between">
                    <span>{tx("Remise", "تخفيض")}</span>
                    <span>-{fmtDT(totals.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-display text-2xl font-bold">
                  <span>{tx("Total", "المجموع")}</span>
                  <span>{fmtDT(totals.total)}</span>
                </div>
              </div>
              {payment === "cash" && lines.length > 0 && (
                <div className="space-y-2 rounded-xl border bg-muted/40 p-3">
                  <Label htmlFor="received">
                    {tx("Montant reçu (DT)", "المبلغ المقبوض (د.ت)")}
                  </Label>
                  <Input
                    id="received"
                    inputMode="decimal"
                    className="h-12 text-lg"
                    value={received}
                    onChange={(e) => setReceived(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        complete();
                      }
                    }}
                    placeholder="0,000"
                  />
                  <div className="grid grid-cols-5 gap-1.5">
                    {cashSuggestions(totals.total).map((v, i) => (
                      <Button
                        key={v}
                        type="button"
                        variant="outline"
                        className="h-11 px-1 text-sm"
                        onClick={() => setReceived(String(v).replace(".", ","))}
                      >
                        {i === 0 ? tx("Exact", "بالضبط") : `${v} DT`}
                      </Button>
                    ))}
                  </div>
                  {hasReceived &&
                    (change >= 0 ? (
                      <div
                        className="rounded-xl bg-success/10 p-3 text-center text-success"
                        aria-live="polite"
                      >
                        <div className="text-sm font-medium">
                          {tx("Monnaie à rendre", "الباقي للحريف")}
                        </div>
                        <div className="font-display text-4xl font-bold">{fmtDT(change)}</div>
                      </div>
                    ) : (
                      <div
                        className="rounded-xl bg-destructive/10 p-3 text-center text-destructive"
                        aria-live="polite"
                      >
                        <div className="text-sm font-medium">{tx("Il manque", "ينقص")}</div>
                        <div className="font-display text-3xl font-bold">{fmtDT(-change)}</div>
                      </div>
                    ))}
                </div>
              )}
              <Button
                className="bg-spice h-14 w-full text-lg"
                disabled={!lines.length || completeSale.isPending || anyShort}
                onClick={complete}
              >
                {completeSale.isPending && <Loader2 className="size-5 animate-spin" />}
                {tx("Valider la vente", "إتمام البيع")}
                <Kbd>{tx("Entrée", "Enter")}</Kbd>
              </Button>
            </div>
          </Card>
        </div>
      </div>
      <ReceiptDialog
        sale={receipt?.sale ?? null}
        {...(receipt?.cash ? { cash: receipt.cash } : {})}
        onClose={() => setReceipt(null)}
      />
    </div>
  );
}

const TINTS = [
  "bg-primary/10 text-primary",
  "bg-accent/30 text-accent-foreground",
  "bg-success/10 text-success",
  "bg-warning/25 text-warning-foreground",
  "bg-secondary text-secondary-foreground",
];
const tintOf = (s: string) =>
  TINTS[[...s].reduce((h, ch) => h + ch.charCodeAt(0), 0) % TINTS.length];

function ProductTile({
  product: p,
  label,
  price,
  per,
  stock,
  selected,
  compact,
  onPick,
  onTogglePin,
  pinLabel,
}: {
  product: Product;
  label: string;
  price: string;
  per: string;
  stock: string;
  selected: boolean;
  compact: boolean;
  onPick: () => void;
  onTogglePin?: () => void;
  pinLabel?: string;
}) {
  const [broken, setBroken] = useState(false);
  const out = p.stock_grams <= 0;
  return (
    <div className={cn("relative", compact && "w-36 shrink-0 sm:w-40")}>
      <button
        type="button"
        onClick={onPick}
        aria-pressed={selected}
        className={cn(
          "flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-card text-start shadow-card transition hover:border-primary active:scale-[0.98]",
          selected && "border-primary ring-2 ring-primary/30",
          out && "opacity-50",
        )}
      >
        <div
          className={cn(
            "grid w-full place-items-center overflow-hidden",
            compact ? "aspect-[16/9]" : "aspect-[4/3]",
            !(p.image_url && !broken) && tintOf(p.name_fr),
          )}
        >
          {p.image_url && !broken ? (
            <img
              src={p.image_url}
              alt=""
              loading="lazy"
              className="size-full object-cover"
              onError={() => setBroken(true)}
            />
          ) : (
            <Leaf className={compact ? "size-7" : "size-10"} aria-hidden />
          )}
        </div>
        <div className={cn("flex flex-1 flex-col", compact ? "p-2" : "p-3")}>
          <div
            className={cn(
              "line-clamp-2 font-semibold leading-tight",
              compact ? "text-sm" : "text-base",
            )}
          >
            {label}
          </div>
          <div
            className={cn(
              "mt-auto flex flex-wrap items-baseline gap-x-1 pt-1 font-display font-bold text-primary",
              compact ? "text-base" : "text-lg",
            )}
          >
            <span className="whitespace-nowrap">{price}</span>
            <span className="text-xs font-normal text-muted-foreground">/{per}</span>
          </div>
          {!compact && <div className="text-xs text-muted-foreground">{stock}</div>}
        </div>
      </button>
      {onTogglePin && (
        <button
          type="button"
          onClick={onTogglePin}
          aria-label={pinLabel}
          title={pinLabel}
          aria-pressed={!!p.pinned}
          className="absolute end-1.5 top-1.5 grid size-9 place-items-center rounded-full bg-card/90 shadow-sm hover:bg-card"
        >
          <Star
            className={cn("size-4", p.pinned ? "fill-accent text-accent" : "text-muted-foreground")}
          />
        </button>
      )}
    </div>
  );
}

function ShortcutsHelp() {
  const { tx } = useI18n();
  const rows: [string, string][] = [
    ["F2", tx("Nouvelle vente", "عملية بيع جديدة")],
    ["F4", tx("Rechercher un produit", "البحث عن منتج")],
    [tx("Entrée", "Enter"), tx("Encaisser (valider la vente)", "إتمام البيع")],
    ["Esc", tx("Vider le panier (annulable)", "إفراغ السلة (يمكن التراجع)")],
  ];
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="lg"
          aria-label={tx("Raccourcis clavier", "اختصارات لوحة المفاتيح")}
          title={tx("Raccourcis clavier", "اختصارات لوحة المفاتيح")}
        >
          <Keyboard className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <p className="mb-2 text-sm font-semibold">
          {tx("Raccourcis clavier", "اختصارات لوحة المفاتيح")}
        </p>
        <ul className="space-y-1.5 text-sm">
          {rows.map(([k, label]) => (
            <li key={k} className="flex items-center justify-between gap-3">
              <span>{label}</span>
              <Kbd>{k}</Kbd>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">
          {tx(
            "Astuce : F4, tapez le nom, Entrée, tapez le poids, Entrée, puis Entrée pour encaisser.",
            "نصيحة: F4، اكتب الاسم، Enter، اكتب الوزن، Enter، ثم Enter للدفع.",
          )}
        </p>
      </PopoverContent>
    </Popover>
  );
}
