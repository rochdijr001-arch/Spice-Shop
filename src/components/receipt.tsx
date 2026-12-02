import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useShopSettings, type PaymentMethod, type Sale } from "@/lib/api";
import { fmtDateTime, fmtDT, fmtWeight, saleNo } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export function payLabel(p: PaymentMethod, tx: (a: string, b: string) => string) {
  return p === "cash"
    ? tx("Espèces", "نقدا")
    : p === "card"
      ? tx("Carte", "بطاقة")
      : tx("Crédit client", "دين الحريف");
}

export function ReceiptDialog({ sale, onClose }: { sale: Sale | null; onClose: () => void }) {
  const { tx, lang } = useI18n();
  const shop = useShopSettings().data;
  return (
    <Dialog open={!!sale} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{tx("Reçu", "وصل")}</DialogTitle>
        </DialogHeader>
        {sale && (
          <div className="print-area font-mono text-sm">
            <div className="text-center">
              <div className="font-display text-lg font-bold">{shop?.name || "Spice Store"}</div>
              {shop?.address && <div className="text-xs">{shop.address}</div>}
              {shop?.phone && <div className="text-xs">{shop.phone}</div>}
              {shop?.tax_id && <div className="text-xs">MF {shop.tax_id}</div>}
              <div className="mt-2 text-xs">
                {saleNo(sale.sale_number)} · {fmtDateTime(sale.sale_date)}
              </div>
              {sale.price_type === "wholesale" && (
                <div className="text-xs font-bold">{tx("Prix de gros", "سعر الجملة")}</div>
              )}
              {sale.status !== "completed" && (
                <div className="mt-1 text-xs font-bold uppercase">
                  {sale.status === "returned" ? tx("Retournée", "مرجعة") : tx("Annulée", "ملغاة")}
                </div>
              )}
            </div>
            <div className="my-3 border-t border-dashed" />
            {sale.items.map((l) => (
              <div key={l.id} className="mb-1">
                <div>{lang === "ar" && l.name_ar ? l.name_ar : l.name_fr}</div>
                <div className="flex justify-between gap-2 text-xs">
                  <span>
                    {l.units
                      ? `${l.units} × ${fmtDT(l.unit_price)}`
                      : `${fmtWeight(l.grams)} × ${fmtDT(l.unit_price)}/kg`}
                  </span>
                  <span className="whitespace-nowrap">{fmtDT(l.line_total)}</span>
                </div>
              </div>
            ))}
            <div className="my-3 border-t border-dashed" />
            <div className="flex justify-between">
              <span>{tx("Sous-total", "المجموع الفرعي")}</span>
              <span>{fmtDT(sale.subtotal)}</span>
            </div>
            {sale.discount > 0 && (
              <div className="flex justify-between">
                <span>{tx("Remise", "تخفيض")}</span>
                <span>-{fmtDT(sale.discount)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold">
              <span>{tx("Total", "المجموع")}</span>
              <span>{fmtDT(sale.total)}</span>
            </div>
            <div className="mt-1 text-xs">
              {payLabel(sale.payment_method, tx)}
              {sale.customer ? ` · ${sale.customer.name}` : ""}
            </div>
            {sale.cashier?.full_name && (
              <div className="text-xs">
                {tx("Caissier", "الكاشير")} : {sale.cashier.full_name}
              </div>
            )}
            <div className="mt-3 text-center text-xs">
              {shop?.receipt_footer || tx("Merci de votre visite !", "شكرا على زيارتكم!")}
            </div>
          </div>
        )}
        <Button onClick={() => window.print()}>
          <Printer className="size-4" /> {tx("Imprimer", "طباعة")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
