import { createFileRoute } from "@tanstack/react-router";
import { Loader2, Minus, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { head, PageHeader, QueryState, Section } from "@/components/common";
import { ReceiptDialog } from "@/components/receipt";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  errorMessage,
  useCategories,
  useCompleteSale,
  useCustomers,
  useProducts,
  type CartLine,
  type PaymentMethod,
  type PriceType,
  type Product,
  type Sale,
} from "@/lib/api";
import { catLabel } from "@/lib/categories";
import { cartTotals, lineTotal, unitLineTotal, unitPrice } from "@/lib/calc";
import { fmtDT, fmtWeight, parseDecimal } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/sales")({
  head: () => head("Caisse", "Vente au poids ou à l'unité, prix détail ou gros, reçu imprimable."),
  component: Pos,
});

const QUICK_GRAMS = [50, 100, 250, 500, 1000];
const QUICK_UNITS = [1, 2, 3, 5, 10];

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

function Pos() {
  const { tx, lang } = useI18n();
  const products = useProducts();
  const categories = useCategories();
  const customers = useCustomers();
  const completeSale = useCompleteSale();

  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [selId, setSelId] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [customUnit, setCustomUnit] = useState<"g" | "kg">("g");
  const [mode, setMode] = useState<PriceType>("retail");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discount, setDiscount] = useState("");
  const [payment, setPayment] = useState<PaymentMethod>("cash");
  const [customer, setCustomer] = useState("");
  const [receipt, setReceipt] = useState<Sale | null>(null);

  // A deleted category must not leave the filter stuck on an empty list.
  const catFilter =
    cat === "all" || categories.data?.some((c) => String(c.id) === cat) ? cat : "all";
  const name = (x: { name_fr: string; name_ar: string }) =>
    lang === "ar" && x.name_ar ? x.name_ar : x.name_fr;
  const active = useMemo(() => (products.data ?? []).filter((p) => p.active), [products.data]);
  const byId = useMemo(() => new Map(active.map((p) => [p.id, p])), [active]);
  const sel = selId ? (byId.get(selId) ?? null) : null;
  const items = active.filter(
    (p) =>
      (catFilter === "all" || String(p.category_id) === catFilter) &&
      `${p.name_fr} ${p.name_ar}`.toLowerCase().includes(q.toLowerCase()),
  );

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
  const addCustom = () => {
    if (!sel) return;
    const v = parseDecimal(custom);
    const qty = isUnit(sel) ? Math.round(v) : Math.round(customUnit === "kg" ? v * 1000 : v);
    if (!(qty > 0)) return void toast.error(tx("Quantité invalide.", "كمية غير صالحة."));
    add(sel, qty);
    setCustom("");
  };
  const decrement = (c: CartItem) => {
    const step = isUnit(c.product) ? 1 : 50;
    setCart((x) =>
      x.map((y) =>
        y.product.id === c.product.id ? { ...y, qty: Math.max(step, y.qty - step) } : y,
      ),
    );
  };
  const remove = (c: CartItem) => setCart((x) => x.filter((y) => y.product.id !== c.product.id));

  const complete = () => {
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
    completeSale.mutate(
      {
        items: payload,
        priceType: mode,
        payment,
        discount: totals.discount,
        ...(customer.trim() ? { customerName: customer.trim() } : {}),
      },
      {
        onSuccess: (sale) => {
          setReceipt(sale);
          setCart([]);
          setDiscount("");
          setCustomer("");
          setPayment("cash");
          toast.success(tx("Vente enregistrée", "تم تسجيل البيع"));
        },
        onError: (err) => toast.error(errorMessage(err, tx)),
      },
    );
  };

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title={tx("Caisse", "نقطة البيع")}
        actions={
          <ToggleGroup
            type="single"
            value={mode}
            onValueChange={(v) => v && setMode(v as PriceType)}
            variant="outline"
          >
            <ToggleGroupItem value="retail">{tx("Détail", "تفصيل")}</ToggleGroupItem>
            <ToggleGroupItem value="wholesale">{tx("Gros", "جملة")}</ToggleGroupItem>
          </ToggleGroup>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={tx("Rechercher une épice…", "ابحث عن تابل…")}
                className="ps-9"
              />
            </div>
            <Select value={catFilter} onValueChange={setCat}>
              <SelectTrigger className="sm:w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tx("Toutes catégories", "كل الأصناف")}</SelectItem>
                {categories.data?.map((c) => (
                  <SelectItem key={c.id} value={String(c.id)}>
                    {catLabel(c, lang)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <QueryState query={products} rows={6}>
            {items.length === 0 && (
              <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                {active.length === 0
                  ? tx(
                      "Aucun produit. Ajoutez vos épices dans la page Stock.",
                      "لا توجد منتجات. أضف التوابل من صفحة المخزون.",
                    )
                  : tx("Aucun produit ne correspond à la recherche.", "لا يوجد منتج مطابق للبحث.")}
              </p>
            )}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {items.map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setSelId(p.id);
                    setCustom("");
                  }}
                  className={cn(
                    "rounded-2xl border bg-card p-4 text-start shadow-card transition hover:border-primary",
                    selId === p.id && "border-primary ring-2 ring-primary/30",
                    p.stock_grams <= 0 && "opacity-50",
                  )}
                >
                  <div className="font-medium leading-tight">{name(p)}</div>
                  <div className="mt-2 font-display text-lg font-bold text-primary">
                    {isUnit(p)
                      ? fmtDT(unitPrice(priceKg(p, mode), p.unit_grams ?? 0))
                      : fmtDT(priceKg(p, mode))}
                    <span className="text-xs font-normal text-muted-foreground">
                      {" "}
                      /{isUnit(p) ? tx("unité", "وحدة") : "kg"}
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {p.stock_grams <= 0
                      ? tx("Rupture", "نفد")
                      : isUnit(p)
                        ? `${Math.floor(p.stock_grams / (p.unit_grams ?? 1))} ${tx("unités", "وحدات")}`
                        : fmtWeight(p.stock_grams)}
                  </div>
                </button>
              ))}
            </div>
          </QueryState>
        </div>
        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Section title={sel ? name(sel) : tx("Choisir un produit", "اختر منتجا")}>
            {sel ? (
              <div className="space-y-3">
                <div className="grid grid-cols-5 gap-2">
                  {(isUnit(sel) ? QUICK_UNITS : QUICK_GRAMS).map((n) => (
                    <Button key={n} variant="secondary" size="sm" onClick={() => add(sel, n)}>
                      {isUnit(sel) ? `×${n}` : n >= 1000 ? "1 kg" : `${n} g`}
                    </Button>
                  ))}
                </div>
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addCustom();
                  }}
                >
                  <Input
                    inputMode="decimal"
                    value={custom}
                    onChange={(e) => setCustom(e.target.value)}
                    placeholder={isUnit(sel) ? tx("Unités", "وحدات") : tx("Poids", "الوزن")}
                    aria-label={
                      isUnit(sel) ? tx("Unités", "وحدات") : tx("Poids personnalisé", "وزن مخصص")
                    }
                  />
                  {!isUnit(sel) && (
                    <Select
                      value={customUnit}
                      onValueChange={(v) => setCustomUnit(v as "g" | "kg")}
                    >
                      <SelectTrigger className="w-20" aria-label={tx("Unité", "الوحدة")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="g">g</SelectItem>
                        <SelectItem value="kg">kg</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                  <Button type="submit">{tx("Ajouter", "أضف")}</Button>
                </form>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {tx("Touchez une épice pour choisir le poids.", "اضغط على تابل لاختيار الوزن.")}
              </p>
            )}
          </Section>
          <Card className="shadow-card border-border/60 p-5">
            <h2 className="mb-3 font-display text-lg font-semibold">{tx("Panier", "السلة")}</h2>
            {lines.length === 0 && (
              <p className="text-sm text-muted-foreground">{tx("Panier vide", "السلة فارغة")}</p>
            )}
            <ul className="space-y-3">
              {lines.map((c) => (
                <li key={c.product.id} className="border-b pb-2 last:border-0">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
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
                    <div className="flex items-center gap-1">
                      <span className="whitespace-nowrap font-semibold">
                        {fmtDT(lineOf(c, mode))}
                      </span>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        aria-label={tx("Diminuer", "إنقاص")}
                        onClick={() => decrement(c)}
                      >
                        <Minus className="size-3" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        aria-label={tx("Retirer", "حذف")}
                        onClick={() => remove(c)}
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    </div>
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
                  className="w-28"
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
                <div className="flex justify-between">
                  <span>{tx("Remise", "تخفيض")}</span>
                  <span>-{fmtDT(totals.discount)}</span>
                </div>
                <div className="flex justify-between font-display text-xl font-bold">
                  <span>{tx("Total", "المجموع")}</span>
                  <span>{fmtDT(totals.total)}</span>
                </div>
              </div>
              <Button
                className="bg-spice w-full"
                size="lg"
                disabled={!lines.length || completeSale.isPending || anyShort}
                onClick={complete}
              >
                {completeSale.isPending && <Loader2 className="size-4 animate-spin" />}
                {tx("Valider la vente", "إتمام البيع")}
              </Button>
            </div>
          </Card>
        </div>
      </div>
      <ReceiptDialog sale={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
}
