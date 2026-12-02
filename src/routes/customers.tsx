import { createFileRoute, Link } from "@tanstack/react-router";
import {
  BadgeCheck,
  ChevronDown,
  HandCoins,
  History,
  Pencil,
  Phone,
  Plus,
  Search,
  Users,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { EmptyState, head, PageHeader, QueryState } from "@/components/common";
import { WhatsAppButton } from "@/components/share";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  errorMessage,
  useCreditActions,
  useCustomerCreditSales,
  useCustomerPayments,
  useCustomers,
  useSaveCustomer,
  useShopSettings,
  type Customer,
  type CustomerPayment,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDate, fmtDateTime, fmtDT, parseDecimal, saleNo } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { creditReminderText } from "@/lib/reports";
import { normalizeSearch } from "@/lib/search";
import { undoToast } from "@/lib/undo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/customers")({
  head: () =>
    head("Clients et crédits", "Soldes des clients, paiements reçus et rappels WhatsApp."),
  component: CustomersPage,
});

function CustomersPage() {
  const { tx } = useI18n();
  const { isOwner } = useAuth();
  const customers = useCustomers();
  const payments = useCustomerPayments();
  const shop = useShopSettings().data?.name || "Spice Store";
  const credit = useCreditActions();
  const [q, setQ] = useState("");
  const [onlyDebt, setOnlyDebt] = useState(true);
  const [editing, setEditing] = useState<Customer | "new" | null>(null);
  const [partial, setPartial] = useState<Customer | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  if (!isOwner) return null;

  const all = customers.data ?? [];
  const debtors = all.filter((c) => c.credit_balance > 0);
  const totalDebt = debtors.reduce((s, c) => s + c.credit_balance, 0);
  const lastPayment = new Map<string, CustomerPayment>();
  for (const p of payments.data ?? [])
    if (!p.cancelled_at && !lastPayment.has(p.customer_id)) lastPayment.set(p.customer_id, p);
  const needle = normalizeSearch(q);
  const rows = all
    .filter(
      (c) =>
        (!onlyDebt || c.credit_balance > 0) &&
        (!needle || normalizeSearch(`${c.name} ${c.phone ?? ""}`).includes(needle)),
    )
    .sort((a, b) => b.credit_balance - a.credit_balance || a.name.localeCompare(b.name));

  /** One tap: the customer pays everything they owe, in cash. 10 s to undo. */
  const pay = async (c: Customer, amount: number, method: "cash" | "card") => {
    setBusy(c.id);
    try {
      const p = await credit.pay({ customerId: c.id, amount, method });
      undoToast(
        tx("Paiement enregistré", "تم تسجيل الدفع"),
        () =>
          void credit
            .cancel(p.id)
            .then(() => toast.success(tx("Paiement annulé", "تم إلغاء الدفع")))
            .catch((err: unknown) => toast.error(errorMessage(err, tx))),
        tx,
        `${c.name} · ${fmtDT(amount)}`,
      );
    } catch (err) {
      toast.error(errorMessage(err, tx));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title={tx("Clients et crédits", "الحرفاء والديون")}
        subtitle={
          customers.data
            ? tx(
                `${debtors.length} client(s) doivent ${fmtDT(totalDebt)} au total`,
                `${debtors.length} حريف عليهم ${fmtDT(totalDebt)} في المجموع`,
              )
            : undefined
        }
        actions={
          <Button className="bg-spice" onClick={() => setEditing("new")}>
            <Plus className="size-4" />
            {tx("Nouveau client", "حريف جديد")}
          </Button>
        }
      />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tx("Nom ou téléphone…", "الاسم أو الهاتف…")}
            className="h-11 ps-9"
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={onlyDebt} onCheckedChange={setOnlyDebt} />
          {tx("Seulement ceux qui doivent", "فقط من عليهم دين")}
        </label>
      </div>

      <QueryState query={customers} rows={6}>
        {rows.length === 0 ? (
          all.length === 0 ? (
            <EmptyState
              icon={Users}
              title={tx("Aucun client pour l'instant", "لا يوجد حرفاء بعد")}
              text={tx(
                "Un client est créé automatiquement quand vous tapez son nom à la caisse, ou ajoutez-le ici avec son téléphone pour les rappels WhatsApp.",
                "يتم إنشاء الحريف تلقائيا عند كتابة اسمه في نقطة البيع، أو أضفه هنا مع هاتفه لتذكيرات واتساب.",
              )}
              action={
                <Button className="bg-spice" onClick={() => setEditing("new")}>
                  <Plus className="size-4" />
                  {tx("Nouveau client", "حريف جديد")}
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={BadgeCheck}
              title={
                onlyDebt && !needle
                  ? tx("Personne ne vous doit d'argent", "لا أحد عليه دين")
                  : tx("Aucun client ne correspond", "لا يوجد حريف مطابق")
              }
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setOnlyDebt(false);
                    setQ("");
                  }}
                >
                  {tx("Afficher tous les clients", "عرض كل الحرفاء")}
                </Button>
              }
            />
          )
        ) : (
          <ul className="space-y-3">
            {rows.map((c) => {
              const last = lastPayment.get(c.id);
              const owes = c.credit_balance > 0;
              return (
                <li key={c.id}>
                  <Card className="shadow-card border-border/60 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-lg font-semibold">{c.name}</span>
                          {c.is_wholesale && <Badge variant="outline">{tx("Gros", "جملة")}</Badge>}
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-8"
                            aria-label={tx("Modifier le client", "تعديل الحريف")}
                            onClick={() => setEditing(c)}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                        </div>
                        <div
                          className="flex items-center gap-1 text-sm text-muted-foreground"
                          dir="ltr"
                        >
                          {c.phone ? (
                            <>
                              <Phone className="size-3.5" /> {c.phone}
                            </>
                          ) : (
                            <button
                              type="button"
                              className="text-primary hover:underline"
                              onClick={() => setEditing(c)}
                            >
                              {tx("+ Ajouter le téléphone", "+ إضافة الهاتف")}
                            </button>
                          )}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {last
                            ? `${tx("Dernier paiement", "آخر دفع")} : ${fmtDT(last.amount)} · ${fmtDate(last.paid_at)}`
                            : tx("Aucun paiement enregistré", "لا يوجد دفع مسجل")}
                        </div>
                      </div>
                      <div className="text-end">
                        <div className="text-xs text-muted-foreground">{tx("Doit", "عليه")}</div>
                        <div
                          className={cn(
                            "font-display text-2xl font-bold",
                            owes ? "text-destructive" : "text-success",
                          )}
                        >
                          {fmtDT(c.credit_balance)}
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {owes && (
                        <>
                          <Button
                            className="bg-spice h-11"
                            disabled={busy === c.id}
                            onClick={() => void pay(c, c.credit_balance, "cash")}
                          >
                            <HandCoins className="size-4" />
                            {tx("Paiement reçu", "تم الدفع")} ({fmtDT(c.credit_balance)})
                          </Button>
                          <Button variant="outline" className="h-11" onClick={() => setPartial(c)}>
                            {tx("Autre montant…", "مبلغ آخر…")}
                          </Button>
                          <WhatsAppButton
                            phone={c.phone}
                            text={creditReminderText(c.name, c.credit_balance, shop, tx)}
                            label={tx("Rappel WhatsApp", "تذكير واتساب")}
                          />
                        </>
                      )}
                      <Button
                        variant="ghost"
                        className="h-11"
                        aria-expanded={open === c.id}
                        onClick={() => setOpen(open === c.id ? null : c.id)}
                      >
                        <History className="size-4" />
                        {tx("Historique", "السجل")}
                        <ChevronDown
                          className={cn("size-4 transition", open === c.id && "rotate-180")}
                        />
                      </Button>
                    </div>
                    {open === c.id && (
                      <CustomerHistory
                        customer={c}
                        payments={(payments.data ?? []).filter((p) => p.customer_id === c.id)}
                      />
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </QueryState>

      {editing && (
        <CustomerDialog
          customer={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {partial && (
        <PartialPaymentDialog
          customer={partial}
          onClose={() => setPartial(null)}
          onPay={(amount, method) => {
            const c = partial;
            setPartial(null);
            void pay(c, amount, method);
          }}
        />
      )}
    </div>
  );
}

function CustomerHistory({
  customer,
  payments,
}: {
  customer: Customer;
  payments: CustomerPayment[];
}) {
  const { tx } = useI18n();
  const sales = useCustomerCreditSales(customer.id);
  const events = [
    ...payments.map((p) => ({
      key: p.id,
      date: p.paid_at,
      label: `${tx("Paiement", "دفع")} · ${p.method === "cash" ? tx("espèces", "نقدا") : tx("carte", "بطاقة")}`,
      amount: -p.amount,
      cancelled: !!p.cancelled_at,
    })),
    ...(sales.data ?? []).map((s) => ({
      key: s.id,
      date: s.sale_date,
      label: `${tx("Achat à crédit", "شراء بالدين")} ${saleNo(s.sale_number)}`,
      amount: s.total,
      cancelled: s.status !== "completed",
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="mt-3 border-t pt-3">
      <QueryState query={sales} rows={3}>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {tx("Aucun achat à crédit ni paiement.", "لا يوجد شراء بالدين ولا دفع.")}{" "}
            <Link to="/sales" className="text-primary hover:underline">
              {tx("Ouvrir la caisse", "فتح نقطة البيع")}
            </Link>
          </p>
        ) : (
          <ul className="divide-y text-sm">
            {events.map((e) => (
              <li
                key={e.key}
                className={cn(
                  "flex justify-between gap-2 py-1.5",
                  e.cancelled && "opacity-50 line-through",
                )}
              >
                <span>
                  {e.label}
                  <span className="ms-2 text-xs text-muted-foreground">{fmtDateTime(e.date)}</span>
                </span>
                <span
                  className={cn(
                    "whitespace-nowrap font-medium",
                    e.amount < 0 ? "text-success" : "text-destructive",
                  )}
                >
                  {e.amount < 0 ? "-" : "+"}
                  {fmtDT(Math.abs(e.amount))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
    </div>
  );
}

function PartialPaymentDialog({
  customer,
  onClose,
  onPay,
}: {
  customer: Customer;
  onClose: () => void;
  onPay: (amount: number, method: "cash" | "card") => void;
}) {
  const { tx } = useI18n();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "card">("cash");
  const value = parseDecimal(amount);
  const tooHigh = value > customer.credit_balance + 0.0005;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!(value > 0) || tooHigh) return;
    onPay(Math.round(value * 1000) / 1000, method);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {tx("Paiement de", "دفع من")} {customer.name}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {tx("Doit", "عليه")} : <strong>{fmtDT(customer.credit_balance)}</strong>
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="pay-amount">{tx("Montant reçu (DT)", "المبلغ المقبوض (د.ت)")}</Label>
            <Input
              id="pay-amount"
              inputMode="decimal"
              autoFocus
              className="h-12 text-lg"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            {tooHigh && (
              <p className="text-sm text-destructive">
                {tx("Plus que ce que le client doit.", "أكثر مما على الحريف.")}
              </p>
            )}
          </div>
          <ToggleGroup
            type="single"
            value={method}
            onValueChange={(v) => v && setMethod(v as "cash" | "card")}
            variant="outline"
            className="w-full"
          >
            <ToggleGroupItem value="cash" className="flex-1">
              {tx("Espèces", "نقدا")}
            </ToggleGroupItem>
            <ToggleGroupItem value="card" className="flex-1">
              {tx("Carte", "بطاقة")}
            </ToggleGroupItem>
          </ToggleGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tx("Fermer", "إغلاق")}
            </Button>
            <Button type="submit" className="bg-spice" disabled={!(value > 0) || tooHigh}>
              {tx("Enregistrer le paiement", "تسجيل الدفع")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CustomerDialog({ customer, onClose }: { customer: Customer | null; onClose: () => void }) {
  const { tx } = useI18n();
  const save = useSaveCustomer();
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [wholesale, setWholesale] = useState(customer?.is_wholesale ?? false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return void toast.error(tx("Le nom est obligatoire.", "الاسم إجباري."));
    save.mutate(
      {
        ...(customer ? { id: customer.id } : {}),
        name: name.trim(),
        phone: phone.trim() || null,
        is_wholesale: wholesale,
      },
      {
        onSuccess: () => {
          toast.success(tx("Client enregistré", "تم حفظ الحريف"));
          onClose();
        },
        onError: (err) => toast.error(errorMessage(err, tx)),
      },
    );
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {customer
              ? tx("Modifier le client", "تعديل الحريف")
              : tx("Nouveau client", "حريف جديد")}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="c-name">{tx("Nom", "الاسم")}</Label>
            <Input id="c-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c-phone">{tx("Téléphone (WhatsApp)", "الهاتف (واتساب)")}</Label>
            <Input
              id="c-phone"
              dir="ltr"
              inputMode="tel"
              placeholder="22 123 456"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={wholesale} onCheckedChange={setWholesale} />
            {tx("Client de gros", "حريف جملة")}
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tx("Fermer", "إغلاق")}
            </Button>
            <Button type="submit" className="bg-spice" disabled={save.isPending}>
              {tx("Enregistrer", "حفظ")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
