import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Coins,
  PackagePlus,
  ShoppingBag,
  TrendingUp,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  EmptyState,
  ExpiryBadge,
  head,
  Kpi,
  PageHeader,
  QueryState,
  Section,
  StockBadge,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useDailySales, useLowStock, useProducts, useTopProducts } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { stockStatus } from "@/lib/calc";
import { dayKey, daysUntil, fmtDT, fmtWeight } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/")({
  head: () =>
    head(
      "Tableau de bord",
      "Chiffre du jour, marge, commandes et alertes de stock de Spice Store.",
    ),
  component: Dashboard,
});

const DAYS = {
  fr: ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"],
  ar: ["الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"],
};

function Dashboard() {
  const { tx, lang } = useI18n();
  const { isOwner } = useAuth();
  const now = new Date();
  const today = dayKey(now);
  const monday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - ((now.getDay() + 6) % 7),
  );
  const weekDays = DAYS[lang].map((label, i) => ({
    label,
    key: dayKey(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)),
  }));

  const daily = useDailySales(dayKey(monday));
  const top = useTopProducts(6);
  const lowStock = useLowStock();
  const products = useProducts();

  const byDay = new Map((daily.data ?? []).map((d) => [d.day ?? "", d]));
  const todayRow = byDay.get(today);
  const revenue = todayRow?.revenue ?? 0;
  const profit = todayRow?.gross_profit ?? 0;
  const week = weekDays.map((d) => ({ label: d.label, value: byDay.get(d.key)?.revenue ?? 0 }));
  const weekTotal = week.reduce((a, d) => a + d.value, 0);

  const name = (x: { name_fr: string | null; name_ar: string | null }) =>
    lang === "ar" && x.name_ar ? x.name_ar : (x.name_fr ?? "");
  const alerts = (products.data ?? [])
    .filter(
      (p) =>
        p.active &&
        (stockStatus(p.stock_grams, p.min_stock_grams) !== "ok" ||
          (p.expiry_date !== null && daysUntil(p.expiry_date) <= 30)),
    )
    .sort(
      (a, b) =>
        a.stock_grams / Math.max(a.min_stock_grams, 1) -
        b.stock_grams / Math.max(b.min_stock_grams, 1),
    );

  const kpiValue = (v: string) => (daily.isPending ? "…" : daily.isError ? "—" : v);

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title={tx("Tableau de bord", "لوحة القيادة")}
        subtitle={now.toLocaleDateString(lang === "ar" ? "ar-TN" : "fr-FR", {
          weekday: "long",
          day: "numeric",
          month: "long",
        })}
      />
      {isOwner && products.data?.length === 0 && (
        <div className="mb-4">
          <EmptyState
            icon={PackagePlus}
            title={tx("Bienvenue ! Commencez par vos épices", "مرحبا! ابدأ بإضافة التوابل")}
            text={tx(
              "Ajoutez vos produits avec leur prix au kilo, puis vendez depuis la caisse. Les chiffres apparaîtront ici.",
              "أضف منتجاتك مع سعر الكيلو ثم بع من نقطة البيع. ستظهر الأرقام هنا.",
            )}
            action={
              <Button asChild className="bg-spice">
                <Link to="/stock" search={{ new: true }}>
                  {tx("Ajouter un produit", "إضافة منتج")}
                </Link>
              </Button>
            }
          />
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label={tx("Chiffre du jour", "مداخيل اليوم")}
          value={kpiValue(fmtDT(revenue))}
          icon={<Coins className="size-5" />}
          tone="primary"
        />
        <Kpi
          label={tx("Marge brute du jour", "الربح الإجمالي اليوم")}
          value={isOwner ? kpiValue(fmtDT(profit)) : "—"}
          hint={
            isOwner
              ? revenue
                ? `${Math.round((profit / revenue) * 100)} % ${tx("du CA", "من المداخيل")}`
                : undefined
              : tx("Réservé au propriétaire", "لصاحب المحل فقط")
          }
          icon={<TrendingUp className="size-5" />}
          tone="accent"
        />
        <Kpi
          label={tx("Commandes du jour", "طلبات اليوم")}
          value={kpiValue(String(todayRow?.orders ?? 0))}
          icon={<ShoppingBag className="size-5" />}
        />
        <Kpi
          label={tx("Produits en stock bas", "منتجات بمخزون منخفض")}
          value={lowStock.isPending ? "…" : lowStock.isError ? "—" : String(lowStock.data.length)}
          icon={<AlertTriangle className="size-5" />}
          tone="warn"
        />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Section
          title={tx("Ventes de la semaine", "مبيعات الأسبوع")}
          className="lg:col-span-2"
          action={
            daily.data && <span className="text-sm text-muted-foreground">{fmtDT(weekTotal)}</span>
          }
        >
          <QueryState query={daily} rows={6}>
            {weekTotal === 0 ? (
              <EmptyState
                icon={BarChart3}
                title={tx("Pas encore de vente cette semaine", "لا مبيعات هذا الأسبوع بعد")}
                text={tx(
                  "Chaque vente validée à la caisse ajoute un bâton ici.",
                  "كل عملية بيع في نقطة البيع تضيف عمودا هنا.",
                )}
                action={
                  <Button asChild className="bg-spice">
                    <Link to="/sales">{tx("Ouvrir la caisse", "فتح نقطة البيع")}</Link>
                  </Button>
                }
              />
            ) : (
              <div className="h-72" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={week}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      stroke="var(--muted-foreground)"
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="var(--muted-foreground)"
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      formatter={(v: number) => fmtDT(v)}
                      cursor={{ fill: "var(--muted)" }}
                      contentStyle={{
                        borderRadius: 12,
                        border: "1px solid var(--border)",
                        background: "var(--card)",
                      }}
                    />
                    <Bar
                      dataKey="value"
                      name={tx("Ventes", "المبيعات")}
                      fill="var(--chart-1)"
                      radius={[8, 8, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </QueryState>
        </Section>
        <Section
          title={tx("Alertes de stock", "تنبيهات المخزون")}
          action={
            <Link to="/stock" className="text-sm text-primary hover:underline">
              {tx("Voir", "عرض")}
            </Link>
          }
        >
          <QueryState query={products}>
            <ul className="space-y-3">
              {alerts.length === 0 && (
                <li>
                  <EmptyState
                    compact
                    icon={CheckCircle2}
                    title={tx("Tout est en ordre", "كل شيء على ما يرام")}
                    text={tx(
                      "Aucun produit en stock bas ni proche de la péremption.",
                      "لا يوجد منتج بمخزون منخفض أو قريب من انتهاء الصلاحية.",
                    )}
                    action={
                      <Button asChild size="sm" variant="outline">
                        <Link to="/stock">{tx("Voir le stock", "عرض المخزون")}</Link>
                      </Button>
                    }
                  />
                </li>
              )}
              {alerts.map((p) => (
                <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{name(p)}</div>
                    <div className="text-xs text-muted-foreground">
                      {fmtWeight(p.stock_grams)} / min {fmtWeight(p.min_stock_grams)}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {stockStatus(p.stock_grams, p.min_stock_grams) !== "ok" && (
                      <StockBadge stockG={p.stock_grams} minG={p.min_stock_grams} />
                    )}
                    <ExpiryBadge date={p.expiry_date} />
                  </div>
                </li>
              ))}
            </ul>
          </QueryState>
        </Section>
      </div>
      <Section
        title={tx("Produits les plus vendus (7 jours)", "الأكثر مبيعا (7 أيام)")}
        className="mt-4"
      >
        <QueryState query={top}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tx("Produit", "المنتج")}</TableHead>
                <TableHead className="text-end">{tx("Vendu", "المباع")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {top.data?.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={2} className="p-2">
                    <EmptyState
                      compact
                      icon={ShoppingBag}
                      title={tx("Aucune vente cette semaine", "لا مبيعات هذا الأسبوع")}
                      action={
                        <Button asChild size="sm" variant="outline">
                          <Link to="/sales">{tx("Ouvrir la caisse", "فتح نقطة البيع")}</Link>
                        </Button>
                      }
                    />
                  </TableCell>
                </TableRow>
              )}
              {top.data?.map((t) => (
                <TableRow key={t.item_id}>
                  <TableCell className="font-medium">{name(t)}</TableCell>
                  <TableCell className="whitespace-nowrap text-end">
                    {fmtWeight(t.grams_7d ?? 0)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </QueryState>
      </Section>
    </div>
  );
}
