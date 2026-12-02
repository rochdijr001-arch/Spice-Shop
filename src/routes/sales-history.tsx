import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { head, PageHeader, QueryState, Section } from "@/components/common";
import { payLabel, ReceiptDialog } from "@/components/receipt";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { errorMessage, useReverseSale, useSales, type Sale } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dayKey, fmtDateTime, fmtDT, saleNo } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/sales-history")({
  head: () => head("Historique des ventes", "Toutes les ventes avec retours et annulations."),
  component: History,
});

function History() {
  const { tx, lang } = useI18n();
  const { isOwner, session } = useAuth();
  const sales = useSales(300);
  const reverse = useReverseSale();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"all" | Sale["status"]>("all");
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const [confirm, setConfirm] = useState<{ sale: Sale; kind: "cancel" | "return" } | null>(null);

  const today = dayKey(new Date());
  const canReverse = (s: Sale) =>
    s.status === "completed" &&
    (isOwner || (s.cashier_id === session?.user.id && dayKey(new Date(s.sale_date)) === today));

  const needle = q.trim().toLowerCase();
  const rows = (sales.data ?? []).filter(
    (x) =>
      (status === "all" || x.status === status) &&
      (!needle ||
        `${saleNo(x.sale_number)} ${x.sale_number} ${x.customer?.name ?? ""}`
          .toLowerCase()
          .includes(needle)),
  );

  const badge = (st: Sale["status"]) =>
    st === "completed" ? (
      <Badge className="bg-success text-success-foreground hover:bg-success">
        {tx("Payée", "مدفوعة")}
      </Badge>
    ) : st === "returned" ? (
      <Badge className="bg-warning text-warning-foreground hover:bg-warning">
        {tx("Retournée", "مرجعة")}
      </Badge>
    ) : (
      <Badge variant="destructive">{tx("Annulée", "ملغاة")}</Badge>
    );

  const runConfirm = () => {
    if (!confirm) return;
    const { sale, kind } = confirm;
    reverse.mutate(
      { id: sale.id, kind },
      {
        onSuccess: () =>
          toast.success(
            kind === "return"
              ? tx("Retour enregistré, stock remis", "تم الإرجاع وإعادة المخزون")
              : tx("Vente annulée, stock remis", "تم الإلغاء وإعادة المخزون"),
          ),
        onError: (err) => toast.error(errorMessage(err, tx)),
        onSettled: () => setConfirm(null),
      },
    );
  };

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title={tx("Historique des ventes", "سجل المبيعات")}
        actions={
          <>
            <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tx("Tous statuts", "كل الحالات")}</SelectItem>
                <SelectItem value="completed">{tx("Payées", "مدفوعة")}</SelectItem>
                <SelectItem value="returned">{tx("Retournées", "مرجعة")}</SelectItem>
                <SelectItem value="cancelled">{tx("Annulées", "ملغاة")}</SelectItem>
              </SelectContent>
            </Select>
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tx("N° ou client…", "رقم أو حريف…")}
              className="w-56"
            />
          </>
        }
      />
      <Section
        title={sales.data ? `${rows.length} ${tx("ventes", "عملية")}` : tx("Ventes", "المبيعات")}
      >
        <QueryState query={sales} rows={8}>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>N°</TableHead>
                  <TableHead>{tx("Date", "التاريخ")}</TableHead>
                  <TableHead>{tx("Articles", "المواد")}</TableHead>
                  <TableHead>{tx("Paiement", "الدفع")}</TableHead>
                  <TableHead className="text-end">{tx("Total", "المجموع")}</TableHead>
                  <TableHead>{tx("Statut", "الحالة")}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                      {tx("Aucune vente", "لا توجد مبيعات")}
                    </TableCell>
                  </TableRow>
                )}
                {rows.map((x) => (
                  <TableRow key={x.id}>
                    <TableCell className="font-mono text-xs">{saleNo(x.sale_number)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {fmtDateTime(x.sale_date)}
                      {x.cashier?.full_name && (
                        <div className="text-xs text-muted-foreground">{x.cashier.full_name}</div>
                      )}
                    </TableCell>
                    <TableCell className="max-w-64 truncate text-sm">
                      {x.items
                        .map((l) => (lang === "ar" && l.name_ar ? l.name_ar : l.name_fr))
                        .join(", ")}
                    </TableCell>
                    <TableCell>
                      {payLabel(x.payment_method, tx)}
                      {x.price_type === "wholesale" && (
                        <Badge variant="outline" className="ms-1">
                          {tx("Gros", "جملة")}
                        </Badge>
                      )}
                      {x.customer ? (
                        <div className="text-xs text-muted-foreground">{x.customer.name}</div>
                      ) : null}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-end font-medium">
                      {fmtDT(x.total)}
                    </TableCell>
                    <TableCell>{badge(x.status)}</TableCell>
                    <TableCell className="whitespace-nowrap text-end">
                      <Button size="sm" variant="ghost" onClick={() => setReceipt(x)}>
                        {tx("Reçu", "وصل")}
                      </Button>
                      {canReverse(x) && (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setConfirm({ sale: x, kind: "return" })}
                          >
                            {tx("Retour", "إرجاع")}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-destructive"
                            onClick={() => setConfirm({ sale: x, kind: "cancel" })}
                          >
                            {tx("Annuler", "إلغاء")}
                          </Button>
                        </>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </QueryState>
      </Section>
      <ReceiptDialog sale={receipt} onClose={() => setReceipt(null)} />
      <AlertDialog
        open={!!confirm}
        onOpenChange={(o) => !o && !reverse.isPending && setConfirm(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === "return"
                ? tx("Enregistrer un retour ?", "تسجيل إرجاع؟")
                : tx("Annuler la vente ?", "إلغاء البيع؟")}
              {confirm && ` ${saleNo(confirm.sale.sale_number)}`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm && `${fmtDT(confirm.sale.total)} · `}
              {tx(
                "Toutes les quantités seront remises en stock et la vente sortira du chiffre d'affaires.",
                "سيتم إرجاع كل الكميات إلى المخزون وحذف البيع من رقم المعاملات.",
              )}
              {confirm?.sale.payment_method === "credit" &&
                ` ${tx("Le crédit du client sera diminué d'autant.", "سيتم إنقاص دين الحريف بنفس المبلغ.")}`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={reverse.isPending}>{tx("Non", "لا")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={reverse.isPending}
              onClick={(e) => {
                e.preventDefault();
                runConfirm();
              }}
            >
              {tx("Confirmer", "تأكيد")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
