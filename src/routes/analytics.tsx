import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Coins,
  Lock,
  Package,
  Plus,
  Receipt,
  Scale,
  ShoppingBag,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Delta, head, Kpi, PageHeader, QueryState, Section, StockBadge } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  bucketSeries,
  daysOfCover,
  pctChange,
  periodRanges,
  rangeDays,
  rotation,
  type Granularity,
  type PeriodKind,
  type Range,
  type SalesAnalytics,
  type StockAnalytics,
} from "@/lib/analytics";
import {
  errorMessage,
  useAddExpense,
  useCategories,
  useCustomers,
  useDeleteExpense,
  useExpenses,
  useSalesAnalytics,
  useStockAnalytics,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { marginPct, stockStatus } from "@/lib/calc";
import { dayKey, fmtDate, fmtDT, fmtWeight, parseDay, parseDecimal } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { undoToast } from "@/lib/undo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/analytics")({
  head: () => head("Analyses", "Ventes, marges, stock et clients sur la période choisie."),
  component: AnalyticsPage,
});

type Tx = (fr: string, ar: string) => string;
type Named = { name_fr: string | null; name_ar: string | null };

const fmtPct = (n: number | null) =>
  n === null ? "—" : `${n.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
const share = (part: number, total: number) => (total > 0 ? (part / total) * 100 : 0);

function AnalyticsPage() {
  const { isOwner } = useAuth();
  const { tx } = useI18n();
  if (!isOwner) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <Lock className="mx-auto mb-3 size-8 text-muted-foreground" />
        <h1 className="font-display text-xl font-bold">
          {tx("Accès réservé au propriétaire", "الدخول لصاحب المحل فقط")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {tx(
            "Les analyses contiennent les coûts et les marges.",
            "التحاليل تحتوي على الكلفة والأرباح.",
          )}
        </p>
      </div>
    );
  }
  return <Analytics />;
}

function Analytics() {
  const { tx, lang } = useI18n();
  const [kind, setKind] = useState<PeriodKind>("week");
  const today = dayKey(new Date());
  const [custom, setCustom] = useState<Range>({ from: today, to: today });
  const { current, previous } = periodRanges(kind, new Date(), custom);

  const sales = useSalesAnalytics(current);
  const prev = useSalesAnalytics(previous);
  const stock = useStockAnalytics(current);

  const k = sales.data?.kpis;
  const p = prev.data?.kpis;
  const net = k ? k.gross_profit - k.expenses : 0;
  const prevNet = p ? p.gross_profit - p.expenses : 0;
  const delta = (cur: number, before: number | undefined) =>
    p && before !== undefined ? pctChange(cur, before) : undefined;
  const name = (x: Named) => (lang === "ar" && x.name_ar ? x.name_ar : (x.name_fr ?? ""));
  const v = (s: string) => (sales.isPending ? "…" : sales.isError ? "—" : s);

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title={tx("Analyses", "التحليلات")}
        subtitle={`${fmtDate(current.from)} → ${fmtDate(current.to)} · ${tx("comparé à", "مقارنة بـ")} ${fmtDate(previous.from)} → ${fmtDate(previous.to)}`}
        actions={
          <div className="flex flex-col items-stretch gap-2 sm:items-end">
            <ToggleGroup
              type="single"
              value={kind}
              onValueChange={(x) => x && setKind(x as PeriodKind)}
              variant="outline"
              className="flex-wrap"
            >
              <ToggleGroupItem value="today">{tx("Aujourd'hui", "اليوم")}</ToggleGroupItem>
              <ToggleGroupItem value="week">{tx("Cette semaine", "هذا الأسبوع")}</ToggleGroupItem>
              <ToggleGroupItem value="month">{tx("Ce mois", "هذا الشهر")}</ToggleGroupItem>
              <ToggleGroupItem value="custom">{tx("Personnalisé", "مخصص")}</ToggleGroupItem>
            </ToggleGroup>
            {kind === "custom" && (
              <div className="flex items-center gap-2 text-sm">
                <Input
                  type="date"
                  aria-label={tx("Du", "من")}
                  value={custom.from}
                  max={custom.to}
                  onChange={(e) =>
                    e.target.value && setCustom((c) => ({ ...c, from: e.target.value }))
                  }
                  className="w-40"
                />
                <span>→</span>
                <Input
                  type="date"
                  aria-label={tx("Au", "إلى")}
                  value={custom.to}
                  min={custom.from}
                  onChange={(e) =>
                    e.target.value && setCustom((c) => ({ ...c, to: e.target.value }))
                  }
                  className="w-40"
                />
              </div>
            )}
          </div>
        }
      />

      {sales.isError ? (
        <QueryState query={sales}>{null}</QueryState>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Kpi
              label={tx("Chiffre d'affaires", "رقم المعاملات")}
              value={v(fmtDT(k?.revenue ?? 0))}
              delta={k ? delta(k.revenue, p?.revenue) : undefined}
              icon={<Coins className="size-5" />}
              tone="primary"
            />
            <Kpi
              label={tx("Coût des marchandises", "كلفة البضاعة")}
              value={v(fmtDT(k?.cogs ?? 0))}
              delta={k ? delta(k.cogs, p?.cogs) : undefined}
              invert
              icon={<Package className="size-5" />}
            />
            <Kpi
              label={tx("Marge brute", "الربح الإجمالي")}
              value={v(fmtDT(k?.gross_profit ?? 0))}
              hint={
                k
                  ? `${fmtPct(marginPct(k.revenue, k.gross_profit))} ${tx("du CA", "من رقم المعاملات")}`
                  : undefined
              }
              delta={k ? delta(k.gross_profit, p?.gross_profit) : undefined}
              icon={<TrendingUp className="size-5" />}
              tone="accent"
            />
            <Kpi
              label={tx("Dépenses", "المصاريف")}
              value={v(fmtDT(k?.expenses ?? 0))}
              delta={k ? delta(k.expenses, p?.expenses) : undefined}
              invert
              icon={<Receipt className="size-5" />}
            />
            <Kpi
              label={tx("Bénéfice net", "الربح الصافي")}
              value={v(fmtDT(net))}
              delta={k ? delta(net, p ? prevNet : undefined) : undefined}
              icon={<Wallet className="size-5" />}
              tone={net < 0 ? "warn" : "default"}
            />
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi
              label={tx("Commandes", "الطلبات")}
              value={v(String(k?.orders ?? 0))}
              delta={k ? delta(k.orders, p?.orders) : undefined}
              icon={<ShoppingBag className="size-5" />}
            />
            <Kpi
              label={tx("Panier moyen", "متوسط الطلب")}
              value={v(fmtDT(k && k.orders ? k.revenue / k.orders : 0))}
              delta={
                k && p
                  ? delta(k.orders ? k.revenue / k.orders : 0, p.orders ? p.revenue / p.orders : 0)
                  : undefined
              }
              icon={<Coins className="size-5" />}
            />
            <Kpi
              label={tx("Poids vendu", "الوزن المباع")}
              value={v(fmtWeight(k?.grams_sold ?? 0))}
              delta={k ? delta(k.grams_sold, p?.grams_sold) : undefined}
              icon={<Scale className="size-5" />}
            />
            <Kpi
              label={tx("Remises accordées", "التخفيضات")}
              value={v(fmtDT(k?.discounts ?? 0))}
              hint={k ? `${k.discounted_orders} ${tx("commande(s)", "طلب")}` : undefined}
              invert
              icon={<Receipt className="size-5" />}
            />
          </div>

          <Tabs defaultValue="sales" className="mt-6">
            <TabsList className="flex h-auto w-full flex-wrap justify-start sm:w-auto">
              <TabsTrigger value="sales">{tx("Ventes", "المبيعات")}</TabsTrigger>
              <TabsTrigger value="profit">{tx("Profit", "الأرباح")}</TabsTrigger>
              <TabsTrigger value="stock">{tx("Stock", "المخزون")}</TabsTrigger>
              <TabsTrigger value="customers">{tx("Clients", "الحرفاء")}</TabsTrigger>
            </TabsList>
            <TabsContent value="sales" className="mt-4">
              <QueryState query={sales} rows={6}>
                {sales.data && (
                  <SalesTab
                    data={sales.data}
                    range={current}
                    name={name}
                    products={stock.data?.products}
                  />
                )}
              </QueryState>
            </TabsContent>
            <TabsContent value="profit" className="mt-4">
              <QueryState query={sales} rows={6}>
                {sales.data && (
                  <ProfitTab data={sales.data} prev={prev.data} range={current} name={name} />
                )}
              </QueryState>
            </TabsContent>
            <TabsContent value="stock" className="mt-4">
              <QueryState query={stock} rows={6}>
                {stock.data && <StockTab data={stock.data} range={current} name={name} />}
              </QueryState>
            </TabsContent>
            <TabsContent value="customers" className="mt-4">
              <QueryState query={sales} rows={6}>
                {sales.data && <CustomersTab data={sales.data} />}
              </QueryState>
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ shared pieces

/** "Nothing here" note, with a button to the page that fills it (till or stock). */
function Empty({ children, to }: { children: ReactNode; to?: "sales" | "stock" }) {
  const { tx } = useI18n();
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
      <p>{children}</p>
      {to === "sales" && (
        <Button asChild size="sm" variant="outline">
          <Link to="/sales">{tx("Ouvrir la caisse", "فتح نقطة البيع")}</Link>
        </Button>
      )}
      {to === "stock" && (
        <Button asChild size="sm" variant="outline">
          <Link to="/stock" search={{ new: true }}>
            {tx("Ajouter un produit", "إضافة منتج")}
          </Link>
        </Button>
      )}
    </div>
  );
}

const tooltipStyle = {
  borderRadius: 12,
  border: "1px solid var(--border)",
  background: "var(--card)",
  color: "var(--foreground)",
};

/** Vertical bars over time, one measure, one hue. */
function TimeBars({
  data,
  dataKey,
  color,
  label,
}: {
  data: { label: string; value: number }[];
  dataKey?: string;
  color: string;
  label: string;
}) {
  return (
    <div className="h-64" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="label"
            stroke="var(--muted-foreground)"
            fontSize={12}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={12}
          />
          <YAxis
            stroke="var(--muted-foreground)"
            fontSize={12}
            tickLine={false}
            axisLine={false}
            width={56}
          />
          <Tooltip
            formatter={(x: number) => [fmtDT(x), label]}
            cursor={{ fill: "var(--muted)" }}
            contentStyle={tooltipStyle}
          />
          <Bar
            dataKey={dataKey ?? "value"}
            name={label}
            fill={color}
            radius={[4, 4, 0, 0]}
            maxBarSize={40}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontal bars for a ranking (categories, products). */
function RankBars({
  data,
  color,
  format,
  label,
}: {
  data: { label: string; value: number }[];
  color: string;
  format: (n: number) => string;
  label: string;
}) {
  return (
    <div style={{ height: Math.max(120, data.length * 34 + 24) }} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
          <XAxis
            type="number"
            stroke="var(--muted-foreground)"
            fontSize={12}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            type="category"
            dataKey="label"
            stroke="var(--muted-foreground)"
            fontSize={12}
            tickLine={false}
            axisLine={false}
            width={130}
          />
          <Tooltip
            formatter={(x: number) => [format(x), label]}
            cursor={{ fill: "var(--muted)" }}
            contentStyle={tooltipStyle}
          />
          <Bar dataKey="value" name={label} fill={color} radius={[0, 4, 4, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Labelled proportion bars: identity by text, not by colour. */
function Split({ rows }: { rows: { label: string; value: number; hint: string }[] }) {
  const total = rows.reduce((s, r) => s + r.value, 0);
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="font-medium">{r.label}</span>
            <span className="whitespace-nowrap">
              {fmtDT(r.value)}{" "}
              <span className="text-muted-foreground">· {fmtPct(share(r.value, total))}</span>
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" role="presentation">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${share(r.value, total)}%` }}
            />
          </div>
          <div className="mt-0.5 text-xs text-muted-foreground">{r.hint}</div>
        </li>
      ))}
    </ul>
  );
}

function bucketLabel(start: string, g: Granularity, lang: "fr" | "ar") {
  const d = parseDay(start);
  const loc = lang === "ar" ? "ar-TN" : "fr-FR";
  if (g === "month") return d.toLocaleDateString(loc, { month: "short", year: "2-digit" });
  const s = d.toLocaleDateString(loc, { day: "2-digit", month: "2-digit" });
  return g === "week" ? `${lang === "ar" ? "أسبوع" : "Sem."} ${s}` : s;
}

function useSeries(data: SalesAnalytics, range: Range) {
  const { lang } = useI18n();
  const days = rangeDays(range);
  const [g, setG] = useState<Granularity>(days > 92 ? "month" : days > 31 ? "week" : "day");
  const buckets = bucketSeries(data.by_day, range, g).map((b) => ({
    ...b,
    label: bucketLabel(b.start, g, lang),
  }));
  return { g, setG, buckets };
}

function GranularityToggle({
  value,
  onChange,
}: {
  value: Granularity;
  onChange: (g: Granularity) => void;
}) {
  const { tx } = useI18n();
  return (
    <ToggleGroup
      type="single"
      size="sm"
      value={value}
      onValueChange={(x) => x && onChange(x as Granularity)}
      variant="outline"
    >
      <ToggleGroupItem value="day">{tx("Jour", "يوم")}</ToggleGroupItem>
      <ToggleGroupItem value="week">{tx("Semaine", "أسبوع")}</ToggleGroupItem>
      <ToggleGroupItem value="month">{tx("Mois", "شهر")}</ToggleGroupItem>
    </ToggleGroup>
  );
}

// ------------------------------------------------------------------ Ventes

function SalesTab({
  data,
  range,
  name,
  products,
}: {
  data: SalesAnalytics;
  range: Range;
  name: (x: Named) => string;
  products: StockAnalytics["products"] | undefined;
}) {
  const { tx, lang } = useI18n();
  const categories = useCategories();
  const { g, setG, buckets } = useSeries(data, range);
  const [sortBy, setSortBy] = useState<"kg" | "dt">("kg");
  const k = data.kpis;

  const priceRows = (["retail", "wholesale"] as const).map((t) => {
    const r = data.by_price_type.find((x) => x.price_type === t);
    return {
      label: t === "retail" ? tx("Détail", "تفصيل") : tx("Gros", "جملة"),
      value: r?.revenue ?? 0,
      hint: `${r?.orders ?? 0} ${tx("commande(s)", "طلب")}`,
    };
  });
  const payRows = (["cash", "card", "credit"] as const).map((m) => {
    const r = data.by_payment.find((x) => x.payment_method === m);
    const label =
      m === "cash"
        ? tx("Espèces", "نقدا")
        : m === "card"
          ? tx("Carte", "بطاقة")
          : tx("Crédit", "دين");
    return { label, value: r?.revenue ?? 0, hint: `${r?.orders ?? 0} ${tx("commande(s)", "طلب")}` };
  });

  const catName = (id: number | null) => {
    const c = categories.data?.find((x) => x.id === id);
    return c
      ? lang === "ar" && c.name_ar
        ? c.name_ar
        : c.name_fr
      : tx("Sans catégorie", "بدون صنف");
  };
  const byCat = new Map<string, number>();
  for (const x of data.by_product)
    byCat.set(catName(x.category_id), (byCat.get(catName(x.category_id)) ?? 0) + x.revenue);
  const catBars = [...byCat]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);

  const ranked = [...data.by_product].sort((a, b) =>
    sortBy === "kg" ? b.grams - a.grams : b.revenue - a.revenue,
  );
  const best = ranked.slice(0, 10);

  return (
    <div className="space-y-4">
      <Section
        title={tx("Chiffre d'affaires", "رقم المعاملات")}
        action={<GranularityToggle value={g} onChange={setG} />}
      >
        {k.orders === 0 ? (
          <Empty to="sales">
            {tx("Aucune vente sur la période.", "لا توجد مبيعات في هذه الفترة.")}
          </Empty>
        ) : (
          <TimeBars
            data={buckets.map((b) => ({ label: b.label, value: b.revenue }))}
            color="var(--chart-1)"
            label={tx("CA", "المداخيل")}
          />
        )}
      </Section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={tx("Détail vs gros", "تفصيل مقابل جملة")}>
          <Split rows={priceRows} />
        </Section>
        <Section title={tx("Modes de paiement", "طرق الدفع")}>
          <Split rows={payRows} />
        </Section>
      </div>
      <Section title={tx("Ventes par catégorie", "المبيعات حسب الصنف")}>
        {catBars.length === 0 ? (
          <Empty to="sales">
            {tx("Aucune vente sur la période.", "لا توجد مبيعات في هذه الفترة.")}
          </Empty>
        ) : (
          <RankBars
            data={catBars}
            color="var(--chart-1)"
            format={fmtDT}
            label={tx("CA", "المداخيل")}
          />
        )}
      </Section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section
          title={tx("Meilleures ventes", "الأكثر مبيعا")}
          action={
            <ToggleGroup
              type="single"
              size="sm"
              value={sortBy}
              onValueChange={(x) => x && setSortBy(x as "kg" | "dt")}
              variant="outline"
            >
              <ToggleGroupItem value="kg">kg</ToggleGroupItem>
              <ToggleGroupItem value="dt">DT</ToggleGroupItem>
            </ToggleGroup>
          }
        >
          {best.length === 0 ? (
            <Empty to="sales">
              {tx("Aucune vente sur la période.", "لا توجد مبيعات في هذه الفترة.")}
            </Empty>
          ) : (
            <ProductTable
              rows={best.map((x) => ({
                id: x.item_id,
                name: name(x),
                grams: x.grams,
                revenue: x.revenue,
              }))}
            />
          )}
        </Section>
        <SlowMovers data={data} products={products} name={name} />
      </div>
      {(k.returned_count > 0 || k.cancelled_count > 0) && (
        <p className="text-sm text-muted-foreground">
          {tx("Hors chiffre d'affaires :", "خارج رقم المعاملات:")} {k.returned_count}{" "}
          {tx("retour(s)", "إرجاع")} ({fmtDT(k.returned_total)}) · {k.cancelled_count}{" "}
          {tx("annulation(s)", "إلغاء")} ({fmtDT(k.cancelled_total)})
        </p>
      )}
    </div>
  );
}

function ProductTable({
  rows,
}: {
  rows: { id: string; name: string; grams: number; revenue: number }[];
}) {
  const { tx } = useI18n();
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{tx("Produit", "المنتج")}</TableHead>
            <TableHead className="text-end">kg</TableHead>
            <TableHead className="text-end">DT</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-medium">{r.name}</TableCell>
              <TableCell className="whitespace-nowrap text-end">{fmtWeight(r.grams)}</TableCell>
              <TableCell className="whitespace-nowrap text-end">{fmtDT(r.revenue)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Active products that sold the least in the period (zero sales included). */
function SlowMovers({
  data,
  products,
  name,
}: {
  data: SalesAnalytics;
  products: StockAnalytics["products"] | undefined;
  name: (x: Named) => string;
}) {
  const { tx } = useI18n();
  const sold = new Map(data.by_product.map((x) => [x.item_id, x]));
  const rows = (products ?? [])
    .filter((p) => p.active)
    .map((p) => ({
      id: p.id,
      name: name(p),
      grams: sold.get(p.id)?.grams ?? 0,
      revenue: sold.get(p.id)?.revenue ?? 0,
    }))
    .sort((a, b) => a.grams - b.grams || a.revenue - b.revenue)
    .slice(0, 10);
  return (
    <Section title={tx("Ventes les plus lentes", "الأبطأ مبيعا")}>
      {!products ? (
        <p className="text-sm text-muted-foreground">…</p>
      ) : rows.length === 0 ? (
        <Empty to="stock">{tx("Aucun produit", "لا توجد منتجات")}</Empty>
      ) : (
        <ProductTable rows={rows} />
      )}
    </Section>
  );
}

// ------------------------------------------------------------------ Profit

function ProfitTab({
  data,
  prev,
  range,
  name,
}: {
  data: SalesAnalytics;
  prev: SalesAnalytics | undefined;
  range: Range;
  name: (x: Named) => string;
}) {
  const { tx } = useI18n();
  const { g, setG, buckets } = useSeries(data, range);
  const k = data.kpis;
  const net = k.gross_profit - k.expenses;
  const products = [...data.by_product].sort((a, b) => b.gross_profit - a.gross_profit);
  const rows: { label: string; value: number; strong?: boolean; prev?: number; sign?: "-" }[] = [
    {
      label: tx("Ventes brutes (avant remises)", "المبيعات الخام (قبل التخفيض)"),
      value: k.subtotal,
      ...(prev ? { prev: prev.kpis.subtotal } : {}),
    },
    {
      label: tx("Remises", "التخفيضات"),
      value: k.discounts,
      sign: "-",
      ...(prev ? { prev: prev.kpis.discounts } : {}),
    },
    {
      label: tx("Chiffre d'affaires", "رقم المعاملات"),
      value: k.revenue,
      strong: true,
      ...(prev ? { prev: prev.kpis.revenue } : {}),
    },
    {
      label: tx("Coût des marchandises vendues", "كلفة البضاعة المباعة"),
      value: k.cogs,
      sign: "-",
      ...(prev ? { prev: prev.kpis.cogs } : {}),
    },
    {
      label: tx("Marge brute", "الربح الإجمالي"),
      value: k.gross_profit,
      strong: true,
      ...(prev ? { prev: prev.kpis.gross_profit } : {}),
    },
    {
      label: tx("Dépenses", "المصاريف"),
      value: k.expenses,
      sign: "-",
      ...(prev ? { prev: prev.kpis.expenses } : {}),
    },
    {
      label: tx("Bénéfice net", "الربح الصافي"),
      value: net,
      strong: true,
      ...(prev ? { prev: prev.kpis.gross_profit - prev.kpis.expenses } : {}),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={tx("Compte de résultat", "حساب النتيجة")}>
          <ul className="divide-y text-sm">
            {rows.map((r) => (
              <li
                key={r.label}
                className={cn(
                  "flex items-center justify-between gap-3 py-2",
                  r.strong && "font-semibold",
                )}
              >
                <span>{r.label}</span>
                <span className="text-end">
                  <span className="whitespace-nowrap">
                    {r.sign === "-" && r.value ? "-" : ""}
                    {fmtDT(r.value)}
                  </span>
                  {r.prev !== undefined && (
                    <span className="block">
                      <Delta value={pctChange(r.value, r.prev)} invert={r.sign === "-"} />
                    </span>
                  )}
                </span>
              </li>
            ))}
            <li className="flex justify-between gap-3 py-2 text-muted-foreground">
              <span>{tx("Marge brute en %", "نسبة الربح الإجمالي")}</span>
              <span>{fmtPct(marginPct(k.revenue, k.gross_profit))}</span>
            </li>
          </ul>
        </Section>
        <Section title={tx("Impact des remises", "أثر التخفيضات")}>
          <ul className="space-y-2 text-sm">
            <li className="flex justify-between">
              <span>{tx("Total des remises", "مجموع التخفيضات")}</span>
              <span className="font-medium">{fmtDT(k.discounts)}</span>
            </li>
            <li className="flex justify-between">
              <span>{tx("Part des ventes brutes", "النسبة من المبيعات الخام")}</span>
              <span>{fmtPct(k.subtotal ? share(k.discounts, k.subtotal) : null)}</span>
            </li>
            <li className="flex justify-between">
              <span>{tx("Commandes avec remise", "طلبات بتخفيض")}</span>
              <span>
                {k.discounted_orders} / {k.orders}
              </span>
            </li>
            <li className="flex justify-between">
              <span>{tx("Marge sans remises", "الربح دون تخفيض")}</span>
              <span>{fmtDT(k.gross_profit + k.discounts)}</span>
            </li>
          </ul>
        </Section>
      </div>
      <Section
        title={tx("Marge brute", "الربح الإجمالي")}
        action={<GranularityToggle value={g} onChange={setG} />}
      >
        {k.orders === 0 ? (
          <Empty to="sales">
            {tx("Aucune vente sur la période.", "لا توجد مبيعات في هذه الفترة.")}
          </Empty>
        ) : (
          <TimeBars
            data={buckets.map((b) => ({ label: b.label, value: b.gross_profit }))}
            color="var(--chart-3)"
            label={tx("Marge brute", "الربح الإجمالي")}
          />
        )}
      </Section>
      <Section
        title={tx(
          "Marge par épice (les plus rentables en premier)",
          "الربح حسب التابل (الأكثر ربحا أولا)",
        )}
      >
        {products.length === 0 ? (
          <Empty to="sales">
            {tx("Aucune vente sur la période.", "لا توجد مبيعات في هذه الفترة.")}
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tx("Produit", "المنتج")}</TableHead>
                  <TableHead className="text-end">{tx("Vendu", "المباع")}</TableHead>
                  <TableHead className="text-end">{tx("CA", "المداخيل")}</TableHead>
                  <TableHead className="text-end">{tx("Coût", "الكلفة")}</TableHead>
                  <TableHead className="text-end">{tx("Marge", "الربح")}</TableHead>
                  <TableHead className="text-end">%</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {products.map((x) => (
                  <TableRow key={x.item_id}>
                    <TableCell className="font-medium">{name(x)}</TableCell>
                    <TableCell className="whitespace-nowrap text-end">
                      {fmtWeight(x.grams)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-end">{fmtDT(x.revenue)}</TableCell>
                    <TableCell className="whitespace-nowrap text-end text-muted-foreground">
                      {fmtDT(x.cogs)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-end font-medium">
                      {fmtDT(x.gross_profit)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-end">
                      {fmtPct(marginPct(x.revenue, x.gross_profit))}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="mt-2 text-xs text-muted-foreground">
              {tx(
                "Le CA par produit inclut sa part des remises.",
                "مداخيل كل منتج تحتسب نصيبه من التخفيضات.",
              )}
            </p>
          </div>
        )}
      </Section>
      <ExpensesCard range={range} />
    </div>
  );
}

function ExpensesCard({ range }: { range: Range }) {
  const { tx } = useI18n();
  const expenses = useExpenses(range);
  const add = useAddExpense();
  const del = useDeleteExpense();
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(range.to);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const a = parseDecimal(amount);
    if (!label.trim() || !(a > 0))
      return void toast.error(tx("Libellé et montant requis.", "الوصف والمبلغ مطلوبان."));
    add.mutate(
      { expense_date: date || dayKey(new Date()), label: label.trim(), amount: a },
      {
        onSuccess: () => {
          setLabel("");
          setAmount("");
          toast.success(tx("Dépense ajoutée", "تمت إضافة المصروف"));
        },
        onError: (err) => toast.error(errorMessage(err, tx)),
      },
    );
  };

  return (
    <Section title={tx("Dépenses de la période", "مصاريف الفترة")}>
      <form
        onSubmit={submit}
        className="mb-4 grid gap-2 sm:grid-cols-[1fr_140px_160px_auto] sm:items-end"
      >
        <div className="space-y-1">
          <Label htmlFor="exp-label">{tx("Libellé", "الوصف")}</Label>
          <Input
            id="exp-label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={tx("Loyer, électricité…", "كراء، كهرباء…")}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="exp-amount">{tx("Montant (DT)", "المبلغ (د.ت)")}</Label>
          <Input
            id="exp-amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="exp-date">{tx("Date", "التاريخ")}</Label>
          <Input id="exp-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <Button type="submit" disabled={add.isPending}>
          <Plus className="size-4" />
          {tx("Ajouter", "أضف")}
        </Button>
      </form>
      <QueryState query={expenses}>
        {expenses.data?.length === 0 ? (
          <Empty>{tx("Aucune dépense sur la période.", "لا توجد مصاريف في هذه الفترة.")}</Empty>
        ) : (
          <ul className="divide-y text-sm">
            {expenses.data?.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="font-medium">{x.label}</span>{" "}
                  <span className="text-muted-foreground">· {fmtDate(x.expense_date)}</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="whitespace-nowrap">{fmtDT(x.amount)}</span>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    aria-label={tx("Supprimer", "حذف")}
                    disabled={del.isPending}
                    onClick={() =>
                      del.mutate(x.id, {
                        onSuccess: () =>
                          undoToast(
                            tx("Dépense supprimée", "تم حذف المصروف"),
                            () =>
                              add.mutate(
                                { expense_date: x.expense_date, label: x.label, amount: x.amount },
                                { onError: (err) => toast.error(errorMessage(err, tx)) },
                              ),
                            tx,
                            `${x.label} · ${fmtDT(x.amount)}`,
                          ),
                        onError: (err) => toast.error(errorMessage(err, tx)),
                      })
                    }
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
    </Section>
  );
}

// ------------------------------------------------------------------ Stock

function reasonLabel(r: "damaged" | "spilled" | "expired", tx: Tx) {
  return r === "damaged"
    ? tx("Abîmé", "تالف")
    : r === "spilled"
      ? tx("Renversé", "منسكب")
      : tx("Périmé", "منتهي الصلاحية");
}

function StockTab({
  data,
  range,
  name,
}: {
  data: StockAnalytics;
  range: Range;
  name: (x: Named) => string;
}) {
  const { tx } = useI18n();
  const days = rangeDays(range);
  const active = data.products.filter((p) => p.active);
  const value = active.reduce((s, p) => s + p.stock_value, 0);
  const grams = active.reduce((s, p) => s + p.stock_grams, 0);
  const low = active.filter((p) => stockStatus(p.stock_grams, p.min_stock_grams) === "low");
  const dead = active.filter((p) => p.stock_grams > 0 && p.sold_30d_grams <= 0);
  const lossG = data.losses.reduce((s, l) => s + l.grams, 0);
  const lossV = data.losses.reduce((s, l) => s + l.value, 0);
  const byReason = (["damaged", "spilled", "expired"] as const).map((r) => ({
    r,
    grams: data.losses.filter((l) => l.reason === r).reduce((s, l) => s + l.grams, 0),
    value: data.losses.filter((l) => l.reason === r).reduce((s, l) => s + l.value, 0),
  }));
  const bars = [...active]
    .sort((a, b) => b.stock_grams - a.stock_grams)
    .map((p) => ({ label: name(p), value: p.stock_grams / 1000 }));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          label={tx("Valeur du stock (au coût)", "قيمة المخزون (بالكلفة)")}
          value={fmtDT(value)}
          hint={fmtWeight(grams)}
          icon={<Package className="size-5" />}
          tone="primary"
        />
        <Kpi
          label={tx("Produits en stock bas", "منتجات بمخزون منخفض")}
          value={String(low.length)}
          icon={<Package className="size-5" />}
          tone="warn"
        />
        <Kpi
          label={tx("Stock dormant (0 vente / 30 j)", "مخزون راكد (0 بيع / 30 يوم)")}
          value={String(dead.length)}
          hint={fmtDT(dead.reduce((s, p) => s + p.stock_value, 0))}
          icon={<Package className="size-5" />}
        />
        <Kpi
          label={tx("Pertes de la période", "خسائر الفترة")}
          value={fmtDT(lossV)}
          hint={fmtWeight(lossG)}
          icon={<Trash2 className="size-5" />}
          tone="warn"
        />
      </div>
      <Section title={tx("Stock par produit (kg)", "المخزون حسب المنتج (كغ)")}>
        {bars.length === 0 ? (
          <Empty to="stock">{tx("Aucun produit", "لا توجد منتجات")}</Empty>
        ) : (
          <RankBars
            data={bars}
            color="var(--chart-1)"
            format={(n) => fmtWeight(n * 1000)}
            label={tx("Stock", "المخزون")}
          />
        )}
      </Section>
      <Section title={tx("Rotation et stock dormant", "الدوران والمخزون الراكد")}>
        {active.length === 0 ? (
          <Empty to="stock">{tx("Aucun produit", "لا توجد منتجات")}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tx("Produit", "المنتج")}</TableHead>
                  <TableHead className="text-end">{tx("Stock", "المخزون")}</TableHead>
                  <TableHead className="text-end">{tx("Valeur", "القيمة")}</TableHead>
                  <TableHead className="text-end">
                    {tx("Vendu (période)", "المباع (الفترة)")}
                  </TableHead>
                  <TableHead className="text-end">{tx("Rotation", "الدوران")}</TableHead>
                  <TableHead className="text-end">{tx("Couverture", "التغطية")}</TableHead>
                  <TableHead>{tx("Dernière vente", "آخر بيع")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...active]
                  .sort(
                    (a, b) =>
                      (rotation(b.sold_period_grams, b.stock_start, b.stock_end) ?? -1) -
                      (rotation(a.sold_period_grams, a.stock_start, a.stock_end) ?? -1),
                  )
                  .map((p) => {
                    const rot = rotation(p.sold_period_grams, p.stock_start, p.stock_end);
                    const cover = daysOfCover(p.stock_grams, p.sold_period_grams, days);
                    const isDead = p.stock_grams > 0 && p.sold_30d_grams <= 0;
                    return (
                      <TableRow key={p.id}>
                        <TableCell>
                          <div className="font-medium">{name(p)}</div>
                          <div className="mt-0.5 flex flex-wrap gap-1">
                            {stockStatus(p.stock_grams, p.min_stock_grams) !== "ok" && (
                              <StockBadge stockG={p.stock_grams} minG={p.min_stock_grams} />
                            )}
                            {isDead && <Badge variant="outline">{tx("Dormant", "راكد")}</Badge>}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-end">
                          {fmtWeight(p.stock_grams)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-end">
                          {fmtDT(p.stock_value)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-end">
                          {fmtWeight(p.sold_period_grams)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-end">
                          {rot === null
                            ? "—"
                            : `${rot.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}×`}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-end">
                          {cover === null ? "—" : `${Math.round(cover)} ${tx("j", "يوم")}`}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm">
                          {p.last_sale_at ? fmtDate(p.last_sale_at) : tx("Jamais", "أبدا")}
                        </TableCell>
                      </TableRow>
                    );
                  })}
              </TableBody>
            </Table>
            <p className="mt-2 text-xs text-muted-foreground">
              {tx(
                "Rotation = quantité vendue sur la période ÷ stock moyen. Couverture = jours de stock au rythme de vente de la période.",
                "الدوران = الكمية المباعة ÷ متوسط المخزون. التغطية = عدد أيام المخزون بنسق بيع الفترة.",
              )}
            </p>
          </div>
        )}
      </Section>
      <Section
        title={tx("Pertes (abîmé, renversé, périmé)", "الخسائر (تالف، منسكب، منتهي الصلاحية)")}
      >
        <div className="mb-4 grid gap-2 sm:grid-cols-3">
          {byReason.map((x) => (
            <div key={x.r} className="rounded-xl border p-3 text-sm">
              <div className="text-muted-foreground">{reasonLabel(x.r, tx)}</div>
              <div className="font-semibold">{fmtDT(x.value)}</div>
              <div className="text-xs text-muted-foreground">{fmtWeight(x.grams)}</div>
            </div>
          ))}
        </div>
        {data.losses.length === 0 ? (
          <Empty>{tx("Aucune perte sur la période.", "لا توجد خسائر في هذه الفترة.")}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tx("Produit", "المنتج")}</TableHead>
                  <TableHead>{tx("Raison", "السبب")}</TableHead>
                  <TableHead className="text-end">kg</TableHead>
                  <TableHead className="text-end">DT</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.losses.map((l) => (
                  <TableRow key={`${l.product_id}-${l.reason}`}>
                    <TableCell className="font-medium">{name(l)}</TableCell>
                    <TableCell>{reasonLabel(l.reason, tx)}</TableCell>
                    <TableCell className="whitespace-nowrap text-end">
                      {fmtWeight(l.grams)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-end">{fmtDT(l.value)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="mt-2 text-xs text-muted-foreground">
              {tx(
                "Valeur des pertes au coût d'achat actuel.",
                "قيمة الخسائر بكلفة الشراء الحالية.",
              )}
            </p>
          </div>
        )}
      </Section>
    </div>
  );
}

// ------------------------------------------------------------------ Clients

function CustomersTab({ data }: { data: SalesAnalytics }) {
  const { tx } = useI18n();
  const customers = useCustomers();
  const all = customers.data ?? [];
  const withCredit = all
    .filter((c) => c.credit_balance > 0)
    .sort((a, b) => b.credit_balance - a.credit_balance);
  const wholesale = all.filter((c) => c.is_wholesale);
  const periodRev = new Map(data.customers.map((c) => [c.id, c]));
  const identified = data.customers.reduce((s, c) => s + c.revenue, 0);
  const avgSpend = data.customers.length ? identified / data.customers.length : 0;
  const totalCredit = withCredit.reduce((s, c) => s + c.credit_balance, 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          label={tx("Clients actifs (période)", "حرفاء نشطون (الفترة)")}
          value={String(data.customers.length)}
          hint={tx("Ventes avec nom de client", "مبيعات باسم الحريف")}
        />
        <Kpi
          label={tx("Dépense moyenne par client", "متوسط إنفاق الحريف")}
          value={fmtDT(avgSpend)}
        />
        <Kpi
          label={tx("Crédit en cours (total)", "الديون الجارية (المجموع)")}
          value={fmtDT(totalCredit)}
          hint={`${withCredit.length} ${tx("client(s)", "حريف")}`}
          tone="warn"
        />
        <Kpi label={tx("Clients de gros", "حرفاء الجملة")} value={String(wholesale.length)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={tx("Meilleurs clients (période)", "أفضل الحرفاء (الفترة)")}>
          {data.customers.length === 0 ? (
            <Empty to="sales">
              {tx(
                "Aucune vente à un client nommé sur la période.",
                "لا توجد مبيعات لحريف مسمى في هذه الفترة.",
              )}
            </Empty>
          ) : (
            <CustomerTable
              rows={data.customers.slice(0, 10).map((c) => ({
                id: c.id,
                name: c.name,
                wholesale: c.is_wholesale,
                a: `${c.orders}`,
                b: fmtDT(c.revenue),
              }))}
              heads={[tx("Commandes", "الطلبات"), tx("CA", "المداخيل")]}
            />
          )}
        </Section>
        <Section title={tx("Crédit en cours", "الديون الجارية")}>
          <QueryState query={customers}>
            {withCredit.length === 0 ? (
              <Empty>{tx("Aucun crédit en cours.", "لا توجد ديون جارية.")}</Empty>
            ) : (
              <CustomerTable
                rows={withCredit.map((c) => ({
                  id: c.id,
                  name: c.name,
                  wholesale: c.is_wholesale,
                  a: c.phone ?? "—",
                  b: fmtDT(c.credit_balance),
                }))}
                heads={[tx("Téléphone", "الهاتف"), tx("Doit", "عليه")]}
              />
            )}
          </QueryState>
        </Section>
      </div>
      <Section title={tx("Clients de gros", "حرفاء الجملة")}>
        <QueryState query={customers}>
          {wholesale.length === 0 ? (
            <Empty>{tx("Aucun client de gros.", "لا يوجد حرفاء جملة.")}</Empty>
          ) : (
            <CustomerTable
              rows={wholesale.map((c) => ({
                id: c.id,
                name: c.name,
                wholesale: false,
                a: fmtDT(periodRev.get(c.id)?.revenue ?? 0),
                b: fmtDT(c.credit_balance),
              }))}
              heads={[tx("CA (période)", "المداخيل (الفترة)"), tx("Crédit", "الدين")]}
            />
          )}
        </QueryState>
      </Section>
    </div>
  );
}

function CustomerTable({
  rows,
  heads,
}: {
  rows: { id: string; name: string; wholesale: boolean; a: string; b: string }[];
  heads: [string, string];
}) {
  const { tx } = useI18n();
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{tx("Client", "الحريف")}</TableHead>
            <TableHead className="text-end">{heads[0]}</TableHead>
            <TableHead className="text-end">{heads[1]}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-medium">
                {r.name}
                {r.wholesale && (
                  <Badge variant="secondary" className="ms-2">
                    {tx("Gros", "جملة")}
                  </Badge>
                )}
              </TableCell>
              <TableCell className="whitespace-nowrap text-end">{r.a}</TableCell>
              <TableCell className="whitespace-nowrap text-end">{r.b}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
