import { createFileRoute, Link } from "@tanstack/react-router";
import { Calculator, CheckCircle2, Loader2, Vault } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { EmptyState, head, Kpi, PageHeader, QueryState, Section } from "@/components/common";
import { PrintButton } from "@/components/share";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  errorMessage,
  useCashClosings,
  useClosingSummary,
  useSaveCashClosing,
  useShopSettings,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dayKey, fmtDate, fmtDateTime, fmtDT, parseDecimal } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { expectedCash, sumDenominations, TN_DENOMINATIONS } from "@/lib/reports";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/cash-closing")({
  head: () =>
    head("Clôture de caisse", "Espèces attendues et comptées, écart, totaux par mode de paiement."),
  component: CashClosingPage,
});

const FLOAT_KEY = "spice-opening-float";
const dtText = (n: number) => String(n).replace(".", ",");
const amount = (s: string) => {
  const v = parseDecimal(s);
  return Number.isFinite(v) && v >= 0 ? v : 0;
};

function CashClosingPage() {
  const { tx } = useI18n();
  const { isOwner } = useAuth();
  const shop = useShopSettings().data;
  const [day, setDay] = useState(dayKey(new Date()));
  const summary = useClosingSummary(day);
  const closings = useCashClosings();
  const save = useSaveCashClosing();
  const existing = closings.data?.find((c) => c.day === day) ?? null;

  const [float, setFloat] = useState("");
  const [cashOut, setCashOut] = useState("");
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [byNotes, setByNotes] = useState(false);
  const [notes, setNotes] = useState<Partial<Record<number, number>>>({});

  // A day already closed opens with its saved figures (to correct them); otherwise the usual float.
  useEffect(() => {
    if (existing) {
      setFloat(dtText(existing.opening_float));
      setCashOut(existing.cash_out ? dtText(existing.cash_out) : "");
      setCounted(dtText(existing.counted_cash));
      setNote(existing.note ?? "");
    } else {
      setFloat(localStorage.getItem(FLOAT_KEY) ?? "");
      setCashOut("");
      setCounted("");
      setNote("");
    }
    setNotes({});
    setByNotes(false);
  }, [existing, day]);

  if (!isOwner) return null;

  const s = summary.data;
  const countedValue = byNotes ? sumDenominations(notes) : amount(counted);
  const expected = s
    ? expectedCash({
        openingFloat: amount(float),
        cashSales: s.cash_sales,
        cashPayments: s.cash_payments,
        cashOut: amount(cashOut),
      })
    : 0;
  const hasCount = byNotes ? countedValue > 0 : counted.trim() !== "";
  const diff = Math.round((countedValue - expected) * 1000) / 1000;

  const submit = () => {
    if (!hasCount)
      return void toast.error(tx("Indiquez les espèces comptées.", "أدخل النقود المعدودة."));
    localStorage.setItem(FLOAT_KEY, float);
    save.mutate(
      {
        day,
        openingFloat: amount(float),
        cashOut: amount(cashOut),
        counted: countedValue,
        ...(note.trim() ? { note: note.trim() } : {}),
      },
      {
        onSuccess: () => toast.success(tx("Clôture enregistrée", "تم تسجيل غلق الصندوق")),
        onError: (err) => toast.error(errorMessage(err, tx)),
      },
    );
  };

  const line = (label: string, value: number, strong = false) => (
    <div className={cn("flex justify-between gap-2 py-1", strong && "font-semibold")}>
      <span>{label}</span>
      <span className="whitespace-nowrap">{fmtDT(value)}</span>
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl">
      <div data-print="hide">
        <PageHeader
          title={tx("Clôture de caisse", "غلق الصندوق")}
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
              <PrintButton label={tx("Imprimer le rapport", "طباعة التقرير")} />
            </>
          }
        />
      </div>
      <QueryState query={summary} rows={6}>
        {s && (
          <>
            <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-print="hide">
              <Kpi
                label={tx("Ventes", "المبيعات")}
                value={String(s.orders)}
                hint={fmtDT(s.revenue)}
              />
              <Kpi label={tx("Espèces", "نقدا")} value={fmtDT(s.cash_sales)} tone="primary" />
              <Kpi label={tx("Carte", "بطاقة")} value={fmtDT(s.card_sales)} />
              <Kpi label={tx("Crédit", "دين")} value={fmtDT(s.credit_sales)} />
            </div>
            {s.orders === 0 && (
              <div className="mb-4" data-print="hide">
                <EmptyState
                  compact
                  icon={Vault}
                  title={tx("Aucune vente ce jour", "لا مبيعات في هذا اليوم")}
                  text={tx(
                    "Vous pouvez quand même compter la caisse (fond de caisse, paiements de crédits).",
                    "يمكنك رغم ذلك عد الصندوق (الرصيد الافتتاحي، دفعات الديون).",
                  )}
                  action={
                    <Button asChild variant="outline" size="sm">
                      <Link to="/sales">{tx("Ouvrir la caisse", "فتح نقطة البيع")}</Link>
                    </Button>
                  }
                />
              </div>
            )}
            <div className="grid gap-4 lg:grid-cols-2">
              <Section title={tx("Compter la caisse", "عد الصندوق")} className="print:hidden">
                <div className="space-y-4">
                  {existing && (
                    <p className="flex items-center gap-2 rounded-lg bg-success/10 p-2 text-sm text-success">
                      <CheckCircle2 className="size-4" />
                      {tx(
                        `Déjà clôturée le ${fmtDateTime(existing.closed_at)}. Vous pouvez corriger.`,
                        `تم الغلق في ${fmtDateTime(existing.closed_at)}. يمكنك التصحيح.`,
                      )}
                    </p>
                  )}
                  <Money
                    id="float"
                    label={tx("Fond de caisse du matin (DT)", "رصيد الصباح (د.ت)")}
                    value={float}
                    onChange={setFloat}
                  />
                  <Money
                    id="cash-out"
                    label={tx(
                      "Sorties d'espèces (achats, livreur…) (DT)",
                      "مصاريف نقدية (مشتريات، توصيل…) (د.ت)",
                    )}
                    value={cashOut}
                    onChange={setCashOut}
                  />
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={byNotes} onCheckedChange={setByNotes} />
                    <Calculator className="size-4" />
                    {tx("Compter billets et pièces", "عد الأوراق والقطع")}
                  </label>
                  {byNotes ? (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {TN_DENOMINATIONS.map((d) => (
                        <label
                          key={d}
                          className="flex items-center gap-2 rounded-lg border p-2 text-sm"
                        >
                          <span className="w-16 shrink-0 font-medium">
                            {d >= 1 ? `${d} DT` : `${Math.round(d * 1000)} m`}
                          </span>
                          <span className="text-muted-foreground">×</span>
                          <Input
                            inputMode="numeric"
                            className="h-10"
                            aria-label={`${tx("Nombre de", "عدد")} ${d >= 1 ? `${d} DT` : `${Math.round(d * 1000)} millimes`}`}
                            value={notes[d] ?? ""}
                            onChange={(e) =>
                              setNotes((n) => ({
                                ...n,
                                [d]: Math.max(0, parseInt(e.target.value, 10) || 0),
                              }))
                            }
                          />
                        </label>
                      ))}
                      <div className="col-span-full text-sm font-semibold">
                        {tx("Total compté", "المجموع المعدود")} : {fmtDT(countedValue)}
                      </div>
                    </div>
                  ) : (
                    <Money
                      id="counted"
                      label={tx(
                        "Espèces comptées dans la caisse (DT)",
                        "النقود المعدودة في الصندوق (د.ت)",
                      )}
                      value={counted}
                      onChange={setCounted}
                      big
                    />
                  )}
                  <div className="space-y-1.5">
                    <Label htmlFor="closing-note">
                      {tx("Note (facultatif)", "ملاحظة (اختياري)")}
                    </Label>
                    <Textarea
                      id="closing-note"
                      rows={2}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </div>
                  <Button
                    className="bg-spice h-12 w-full text-base"
                    onClick={submit}
                    disabled={save.isPending}
                  >
                    {save.isPending && <Loader2 className="size-4 animate-spin" />}
                    {existing
                      ? tx("Corriger la clôture", "تصحيح الغلق")
                      : tx("Enregistrer la clôture", "تسجيل الغلق")}
                  </Button>
                </div>
              </Section>

              <Section title={`${tx("Rapport de caisse", "تقرير الصندوق")} — ${fmtDate(day)}`}>
                <div className="text-sm">
                  <p className="mb-2 font-semibold print:text-base">
                    {shop?.name || "Spice Store"}
                  </p>
                  <div className="flex justify-between py-1">
                    <span>{tx("Ventes (nombre)", "عدد المبيعات")}</span>
                    <span>{s.orders}</span>
                  </div>
                  {line(tx("Chiffre d'affaires", "رقم المعاملات"), s.revenue, true)}
                  <div className="my-2 border-t border-dashed" />
                  {line(tx("Espèces", "نقدا"), s.cash_sales)}
                  {line(tx("Carte", "بطاقة"), s.card_sales)}
                  {line(tx("Crédit (à encaisser)", "دين (للتحصيل)"), s.credit_sales)}
                  {line(tx("Crédits remboursés en espèces", "ديون مدفوعة نقدا"), s.cash_payments)}
                  {s.card_payments > 0 &&
                    line(tx("Crédits remboursés par carte", "ديون مدفوعة ببطاقة"), s.card_payments)}
                  <div className="my-2 border-t border-dashed" />
                  {line(tx("Fond de caisse", "الرصيد الافتتاحي"), amount(float))}
                  {line(tx("Sorties d'espèces", "مصاريف نقدية"), -amount(cashOut))}
                  {line(tx("Espèces attendues", "النقود المتوقعة"), expected, true)}
                  {line(tx("Espèces comptées", "النقود المعدودة"), countedValue, true)}
                  <Difference diff={diff} show={hasCount} />
                  {s.cancelled > 0 && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {tx(
                        `${s.cancelled} vente(s) annulée(s) ou retournée(s), non comptée(s).`,
                        `${s.cancelled} عملية ملغاة أو مرجعة، غير محسوبة.`,
                      )}
                    </p>
                  )}
                  {note.trim() && <p className="mt-2 text-xs">{note}</p>}
                </div>
              </Section>
            </div>
          </>
        )}
      </QueryState>

      <Section title={tx("Dernières clôtures", "آخر عمليات الغلق")} className="mt-4 print:hidden">
        <QueryState query={closings}>
          {closings.data?.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {tx(
                "Aucune clôture enregistrée. Comptez la caisse en fin de journée et enregistrez-la ci-dessus.",
                "لا يوجد غلق مسجل. عد الصندوق في آخر اليوم وسجله أعلاه.",
              )}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{tx("Jour", "اليوم")}</TableHead>
                    <TableHead className="text-end">{tx("Attendu", "المتوقع")}</TableHead>
                    <TableHead className="text-end">{tx("Compté", "المعدود")}</TableHead>
                    <TableHead className="text-end">{tx("Écart", "الفارق")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {closings.data?.map((c) => (
                    <TableRow key={c.id} className="cursor-pointer" onClick={() => setDay(c.day)}>
                      <TableCell>{fmtDate(c.day)}</TableCell>
                      <TableCell className="text-end">{fmtDT(c.expected_cash)}</TableCell>
                      <TableCell className="text-end">{fmtDT(c.counted_cash)}</TableCell>
                      <TableCell
                        className={cn(
                          "text-end font-medium",
                          c.difference < 0
                            ? "text-destructive"
                            : c.difference > 0
                              ? "text-primary"
                              : "text-success",
                        )}
                      >
                        {c.difference > 0 ? "+" : ""}
                        {fmtDT(c.difference)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </QueryState>
      </Section>
    </div>
  );
}

function Money({
  id,
  label,
  value,
  onChange,
  big = false,
}: {
  id: string;
  label: ReactNode;
  value: string;
  onChange: (v: string) => void;
  big?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode="decimal"
        placeholder="0,000"
        className={big ? "h-12 text-lg" : "h-11"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function Difference({ diff, show }: { diff: number; show: boolean }) {
  const { tx } = useI18n();
  if (!show) return null;
  const ok = Math.abs(diff) < 0.0005;
  return (
    <div
      aria-live="polite"
      className={cn(
        "mt-3 rounded-xl p-3 text-center",
        ok
          ? "bg-success/10 text-success"
          : diff < 0
            ? "bg-destructive/10 text-destructive"
            : "bg-primary/10 text-primary",
      )}
    >
      <div className="text-sm font-medium">
        {ok
          ? tx("Caisse juste", "الصندوق مضبوط")
          : diff < 0
            ? tx("Il manque", "ينقص")
            : tx("Surplus", "زيادة")}
      </div>
      <div className="font-display text-3xl font-bold">{fmtDT(Math.abs(diff))}</div>
    </div>
  );
}
