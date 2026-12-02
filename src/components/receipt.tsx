import { Printer } from "lucide-react";
import { useRef, useState, type CSSProperties } from "react";
import { createPortal, flushSync } from "react-dom";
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

/** Cash handed over by the customer, printed under the total. */
export interface CashInfo {
  received: number;
  change: number;
}

/**
 * The receipt is shown in a dialog, and printed from a copy placed directly in <body>:
 * on paper nothing else takes room (see "@media print" in styles.css), so a thermal
 * printer prints exactly the receipt, 58 or 80 mm wide (Paramètres), then cuts.
 */
export function ReceiptDialog({
  sale,
  cash,
  onClose,
}: {
  sale: Sale | null;
  cash?: CashInfo;
  onClose: () => void;
}) {
  const { tx } = useI18n();
  const shop = useShopSettings().data;
  const width = shop?.receipt_width === 58 ? 58 : 80;
  // Page length = receipt length, so the printer does not feed blank paper.
  const screenRef = useRef<HTMLDivElement>(null);
  const [lengthMm, setLengthMm] = useState<number | null>(null);
  const guessMm = 70 + (sale?.items.length ?? 0) * 9; // before the receipt was measured
  const print = () => {
    const el = screenRef.current;
    if (el) {
      // Measured on screen (about 80 mm wide); narrower 58 mm paper wraps more lines.
      const mm = (el.scrollHeight * 25.4) / 96;
      flushSync(() => setLengthMm(Math.ceil(mm * (width === 58 ? 1.25 : 1.05)) + 6));
    }
    window.print();
  };

  return (
    <>
      <Dialog open={!!sale} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{tx("Reçu", "وصل")}</DialogTitle>
          </DialogHeader>
          {sale && (
            <div ref={screenRef} className="font-mono text-sm">
              <ReceiptBody sale={sale} {...(cash ? { cash } : {})} />
            </div>
          )}
          <Button onClick={print}>
            <Printer className="size-4" /> {tx("Imprimer", "طباعة")}
          </Button>
        </DialogContent>
      </Dialog>
      {sale &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="print-area font-mono"
            aria-hidden
            style={
              {
                "--receipt-width": `${width}mm`,
                "--receipt-font": width === 58 ? "10.5px" : "12px",
              } as CSSProperties
            }
          >
            <style>{`@media print { @page { size: ${width}mm ${lengthMm ?? guessMm}mm; margin: 0; } }`}</style>
            <ReceiptBody sale={sale} {...(cash ? { cash } : {})} />
          </div>,
          document.body,
        )}
    </>
  );
}

function ReceiptBody({ sale, cash }: { sale: Sale; cash?: CashInfo }) {
  const { tx, lang } = useI18n();
  const shop = useShopSettings().data;
  return (
    <>
      <div className="text-center">
        {shop?.logo_url && (
          <img
            src={shop.logo_url}
            alt=""
            className="mx-auto mb-1 max-h-16 max-w-[60%] object-contain grayscale"
          />
        )}
        <div className="font-display text-lg font-bold">{shop?.name || "Spice Store"}</div>
        {shop?.address && <div className="text-xs">{shop.address}</div>}
        {shop?.phone && <div className="text-xs">{shop.phone}</div>}
        {shop?.tax_id && <div className="text-xs">MF {shop.tax_id}</div>}
        <div className="mt-2 text-xs">
          {sale.offline ? tx("Hors ligne", "دون اتصال") : saleNo(sale.sale_number)} ·{" "}
          {fmtDateTime(sale.sale_date)}
        </div>
        {sale.offline && (
          <div className="text-xs">
            {tx("N° attribué à la synchronisation", "يمنح الرقم عند المزامنة")}
          </div>
        )}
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
      {cash && sale.payment_method === "cash" && (
        <>
          <div className="flex justify-between text-xs">
            <span>{tx("Reçu", "المقبوض")}</span>
            <span>{fmtDT(cash.received)}</span>
          </div>
          <div className="flex justify-between text-xs">
            <span>{tx("Rendu", "الباقي")}</span>
            <span>{fmtDT(cash.change)}</span>
          </div>
        </>
      )}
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
    </>
  );
}
