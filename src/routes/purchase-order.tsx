import { createFileRoute, Link } from "@tanstack/react-router";
import { PackageCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { EmptyState, head, PageHeader, QueryState, Section } from "@/components/common";
import { PrintButton, WhatsAppButton } from "@/components/share";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useProducts, useShopSettings, type Product } from "@/lib/api";
import { stockStatus } from "@/lib/calc";
import { fmtDate, fmtWeight, parseDecimal } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { purchaseOrderText, suggestOrderGrams } from "@/lib/reports";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/purchase-order")({
  head: () =>
    head(
      "Bon de commande",
      "Produits à recommander avec quantités suggérées, à imprimer ou envoyer.",
    ),
  component: PurchaseOrderPage,
});

const SUPPLIER_KEY = "spice-supplier-phone";
const kgText = (g: number) => String(g / 1000).replace(".", ",");

function PurchaseOrderPage() {
  const { tx, lang } = useI18n();
  const products = useProducts();
  const shop = useShopSettings().data;
  const [showAll, setShowAll] = useState(false);
  const [supplier, setSupplier] = useState("");
  /** Edited quantities in kg (text), and lines left out, by product id. */
  const [qty, setQty] = useState<Record<string, string>>({});
  const [excluded, setExcluded] = useState<Record<string, boolean>>({});

  useEffect(() => setSupplier(localStorage.getItem(SUPPLIER_KEY) ?? ""), []);
  const saveSupplier = (v: string) => {
    setSupplier(v);
    localStorage.setItem(SUPPLIER_KEY, v);
  };

  const name = (p: Product) => (lang === "ar" && p.name_ar ? p.name_ar : p.name_fr);
  const list = useMemo(
    () =>
      (products.data ?? [])
        .filter(
          (p) => p.active && (showAll || stockStatus(p.stock_grams, p.min_stock_grams) !== "ok"),
        )
        .sort(
          (a, b) =>
            a.stock_grams / Math.max(a.min_stock_grams, 1) -
            b.stock_grams / Math.max(b.min_stock_grams, 1),
        ),
    [products.data, showAll],
  );
  const gramsOf = (p: Product) => {
    const typed = qty[p.id];
    if (typed === undefined) return suggestOrderGrams(p.stock_grams, p.min_stock_grams);
    const v = parseDecimal(typed);
    return Number.isFinite(v) && v > 0 ? Math.round(v * 1000) : 0;
  };
  const lines = list
    .filter((p) => !excluded[p.id] && gramsOf(p) > 0)
    .map((p) => ({ name: name(p), grams: gramsOf(p) }));
  const today = fmtDate(new Date().toISOString());
  const message = purchaseOrderText(shop?.name || "Spice Store", today, lines, tx);

  return (
    <div className="mx-auto max-w-4xl">
      <div data-print="hide">
        <PageHeader
          title={tx("Bon de commande", "طلب شراء")}
          subtitle={tx(
            "Produits sous ou proches du minimum. Quantité suggérée : de quoi revenir à 2 × le minimum.",
            "منتجات تحت الحد الأدنى أو قريبة منه. الكمية المقترحة: للوصول إلى ضعف الحد الأدنى.",
          )}
          actions={
            <>
              <PrintButton />
              <WhatsAppButton
                phone={supplier}
                text={message}
                variant="default"
                label={tx("Envoyer par WhatsApp", "إرسال عبر واتساب")}
              />
            </>
          }
        />
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="space-y-1.5 sm:w-64">
            <Label htmlFor="supplier">
              {tx("WhatsApp du fournisseur (facultatif)", "واتساب المزود (اختياري)")}
            </Label>
            <Input
              id="supplier"
              dir="ltr"
              inputMode="tel"
              placeholder="22 123 456"
              value={supplier}
              onChange={(e) => saveSupplier(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <Switch checked={showAll} onCheckedChange={setShowAll} />
            {tx("Afficher tous les produits", "عرض كل المنتجات")}
          </label>
        </div>
      </div>

      <Section
        title={`${tx("Bon de commande", "طلب شراء")} — ${shop?.name || "Spice Store"} — ${today}`}
      >
        <QueryState query={products} rows={6}>
          {list.length === 0 ? (
            <EmptyState
              icon={PackageCheck}
              title={tx("Rien à commander", "لا شيء للطلب")}
              text={tx(
                "Tous les produits sont au-dessus de leur stock minimum.",
                "كل المنتجات فوق الحد الأدنى للمخزون.",
              )}
              action={
                <>
                  <Button variant="outline" onClick={() => setShowAll(true)}>
                    {tx("Commander quand même", "اطلب على كل حال")}
                  </Button>
                  <Button asChild variant="outline">
                    <Link to="/stock">{tx("Voir le stock", "عرض المخزون")}</Link>
                  </Button>
                </>
              }
            />
          ) : (
            <ul className="divide-y">
              {list.map((p) => {
                const out = !!excluded[p.id];
                const status = stockStatus(p.stock_grams, p.min_stock_grams);
                return (
                  <li
                    key={p.id}
                    className={cn(
                      "flex items-center gap-3 py-2.5",
                      out && "opacity-50 print:hidden",
                    )}
                  >
                    <Checkbox
                      checked={!out}
                      onCheckedChange={(v) => setExcluded((x) => ({ ...x, [p.id]: !v }))}
                      aria-label={tx("Inclure", "تضمين")}
                      className="size-6 print:hidden"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{name(p)}</div>
                      <div
                        className={cn(
                          "text-xs",
                          status === "low" ? "text-destructive" : "text-muted-foreground",
                        )}
                      >
                        {tx("Stock", "المخزون")} {fmtWeight(p.stock_grams)} · min{" "}
                        {fmtWeight(p.min_stock_grams)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Input
                        inputMode="decimal"
                        className="h-11 w-24 text-end print:hidden"
                        aria-label={`${tx("Quantité (kg)", "الكمية (كغ)")} ${name(p)}`}
                        value={
                          qty[p.id] ?? kgText(suggestOrderGrams(p.stock_grams, p.min_stock_grams))
                        }
                        onChange={(e) => setQty((x) => ({ ...x, [p.id]: e.target.value }))}
                        disabled={out}
                      />
                      <span className="hidden font-semibold print:inline">
                        {fmtWeight(gramsOf(p))}
                      </span>
                      <span className="text-sm text-muted-foreground print:hidden">kg</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {lines.length > 0 && (
            <p className="mt-3 text-sm text-muted-foreground">
              {tx(`${lines.length} article(s) sur le bon.`, `${lines.length} مادة في الطلب.`)}
            </p>
          )}
        </QueryState>
      </Section>
    </div>
  );
}
