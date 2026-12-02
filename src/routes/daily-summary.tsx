import { createFileRoute, Link } from "@tanstack/react-router";
import { Coins, Copy, ShoppingBag, ShoppingCart, TrendingUp, Wallet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, head, Kpi, PageHeader, QueryState, Section } from "@/components/common";
import { PrintButton, WhatsAppButton } from "@/components/share";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useProducts, useSalesAnalytics, useShopSettings } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { stockStatus } from "@/lib/calc";
import { dayKey, fmtDT, fmtWeight, parseDay } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { averageBasket, dailySummaryText, type DailySummary } from "@/lib/reports";

export const Route = createFileRoute("/daily-summary")({
  head: () =>
    head(
      "Résumé du jour",
      "Chiffre d'affaires, marge, commandes et stock bas, à imprimer ou partager.",
    ),
  component: DailySummaryPage,
});

function DailySummaryPage() {
  const { tx, lang } = useI18n();
  const { isOwner } = useAuth();
  const [day, setDay] = useState(dayKey(new Date()));
  const sales = useSalesAnalytics({ from: day, to: day });
  const products = useProducts();
  const shop = useShopSettings().data?.name || "Spice Store";
  if (!isOwner) return null;

  const name = (x: { name_fr: string; name_ar: string }) =>
    lang === "ar" && x.name_ar ? x.name_ar : x.name_fr;
  const k = sales.data?.kpis;
  const pay = (m: "cash" | "card" | "credit") =>
    sales.data?.by_payment.find((p) => p.payment_method === m)?.revenue ?? 0;
  const lowStock = (products.data ?? [])
    .filter((p) => p.active && stockStatus(p.stock_grams, p.min_stock_grams) === "low")
    .map((p) => ({ name: name(p), stockG: p.stock_grams, minG: p.min_stock_grams }));
  const summary: DailySummary | null = k
    ? {
        dayLabel: parseDay(day).toLocaleDateString(lang === "ar" ? "ar-TN" : "fr-FR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        }),
        shop,
        revenue: k.revenue,
        grossProfit: k.gross_profit,
        orders: k.orders,
        expenses: k.expenses,
        byPayment: { cash: pay("cash"), card: pay("card"), credit: pay("credit") },
        top: (sales.data?.by_product ?? [])
          .slice(0, 5)
          .map((p) => ({ name: name(p), grams: p.grams, revenue: p.revenue })),
        lowStock,
      }
    : null;
  const text = summary ? dailySummaryText(summary, tx) : "";

  return (
    <div className="mx-auto max-w-5xl">
      <div data-print="hide">
        <PageHeader
          title={tx("Résumé du jour", "ملخص اليوم")}
          subtitle={summary?.dayLabel}
          actions={
            <>
              <Input
                type="date"
                value={day}
                max={dayKey(new Date())}
                onChange={(e) => e.target.value && setDay(e.target.value)}
                className="w-44"
                aria-label={tx("Jour", "اليوم")}
              />
              <PrintButton />
              <Button
                variant="outline"
                disabled={!text}
                onClick={() =>
                  void navigator.clipboard
                    .writeText(text)
                    .then(() => toast.success(tx("Texte copié", "تم نسخ النص")))
                    .catch(() => toast.error(tx("Copie impossible", "تعذر النسخ")))
                }
              >
                <Copy className="size-4" />
                {tx("Copier", "نسخ")}
              </Button>
              <WhatsAppButton
                text={text}
                variant="default"
                label={tx("Partager sur WhatsApp", "مشاركة عبر واتساب")}
              />
            </>
          }
        />
      </div>
      <QueryState query={sales} rows={6}>
        {k && summary && (
          <div className="space-y-4">
            <h2 className="hidden font-display text-xl font-bold print:block">
              {tx("Résumé du jour", "ملخص اليوم")} — {shop} — {summary.dayLabel}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi
                label={tx("Chiffre d'affaires", "رقم المعاملات")}
                value={fmtDT(k.revenue)}
                icon={<Coins className="size-5" />}
                tone="primary"
              />
              <Kpi
                label={tx("Marge brute", "الربح الإجمالي")}
                value={fmtDT(k.gross_profit)}
                icon={<TrendingUp className="size-5" />}
                tone="accent"
              />
              <Kpi
                label={tx("Commandes", "الطلبات")}
                value={String(k.orders)}
                icon={<ShoppingBag className="size-5" />}
              />
              <Kpi
                label={tx("Panier moyen", "معدل السلة")}
                value={fmtDT(averageBasket(k.revenue, k.orders))}
                icon={<Wallet className="size-5" />}
              />
            </div>
            {k.orders === 0 ? (
              <EmptyState
                icon={ShoppingCart}
                title={tx("Aucune vente ce jour", "لا مبيعات في هذا اليوم")}
                text={tx(
                  "Le résumé se remplit avec les ventes validées à la caisse.",
                  "يمتلئ الملخص بالمبيعات المسجلة في نقطة البيع.",
                )}
                action={
                  <Button asChild className="bg-spice">
                    <Link to="/sales">{tx("Ouvrir la caisse", "فتح نقطة البيع")}</Link>
                  </Button>
                }
              />
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                <Section title={tx("Paiements", "الدفع")}>
                  <dl className="space-y-1 text-sm">
                    {(
                      [
                        [tx("Espèces", "نقدا"), summary.byPayment.cash],
                        [tx("Carte", "بطاقة"), summary.byPayment.card],
                        [tx("Crédit", "دين"), summary.byPayment.credit],
                        [tx("Dépenses du jour", "مصاريف اليوم"), k.expenses],
                      ] as const
                    ).map(([label, v]) => (
                      <div key={label} className="flex justify-between">
                        <dt>{label}</dt>
                        <dd className="font-medium">{fmtDT(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </Section>
                <Section title={tx("Meilleures ventes", "الأكثر مبيعا")}>
                  {summary.top.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      {tx("Pas encore de détail produit.", "لا توجد تفاصيل المنتجات بعد.")}
                    </p>
                  )}
                  <ol className="space-y-1 text-sm">
                    {summary.top.map((t) => (
                      <li key={t.name} className="flex justify-between gap-2">
                        <span className="truncate">{t.name}</span>
                        <span className="whitespace-nowrap text-muted-foreground">
                          {fmtWeight(t.grams)} ·{" "}
                          <span className="font-medium text-foreground">{fmtDT(t.revenue)}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                </Section>
              </div>
            )}
            <Section
              title={`${tx("Stock bas", "مخزون منخفض")} (${lowStock.length})`}
              action={
                lowStock.length > 0 && (
                  <Button asChild size="sm" variant="outline" data-print="hide">
                    <Link to="/purchase-order">
                      {tx("Préparer le bon de commande", "تحضير طلب الشراء")}
                    </Link>
                  </Button>
                )
              }
            >
              {lowStock.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {tx("Aucune alerte de stock.", "لا توجد تنبيهات مخزون.")}
                </p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {lowStock.map((l) => (
                    <li key={l.name} className="flex justify-between gap-2">
                      <span>{l.name}</span>
                      <bdi dir="ltr" className="text-destructive">
                        {fmtWeight(l.stockG)} / min {fmtWeight(l.minG)}
                      </bdi>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section title={tx("Message WhatsApp", "رسالة واتساب")} className="print:hidden">
              <pre
                className="whitespace-pre-wrap rounded-xl bg-muted p-3 font-sans text-sm"
                dir="auto"
              >
                {text}
              </pre>
            </Section>
          </div>
        )}
      </QueryState>
    </div>
  );
}
