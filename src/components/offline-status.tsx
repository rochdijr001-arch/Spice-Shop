import { useQueryClient } from "@tanstack/react-query";
import { CloudUpload, Loader2, Trash2, WifiOff } from "lucide-react";
import { useCallback, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { errorMessage, invalidateAfterStockChange, sendSale } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDateTime, fmtDT } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import {
  deletePending,
  getOfflineState,
  isNetworkError,
  refresh,
  setOnline,
  syncPending,
  useOfflineState,
} from "@/lib/offline";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const RETRY_MS = 20_000;

/**
 * Watches the connection and sends the sales kept on this device as soon as it is back.
 * Shows "Hors ligne" and the number of sales waiting; nothing when all is fine.
 */
export function OfflineStatus({ className }: { className?: string }) {
  const { tx } = useI18n();
  const { session } = useAuth();
  const qc = useQueryClient();
  const userId = session?.user.id ?? "";
  const { online, pending, syncing } = useOfflineState();
  const mine = pending.filter((p) => p.user_id === userId);
  const blocked = mine.filter((p) => p.error);

  const sync = useCallback(async () => {
    if (!userId) return;
    const res = await syncPending(
      userId,
      (p) => sendSale(p.client_ref, p.args, p.created_at),
      (err) => errorMessage(err, tx),
    );
    if (res.sent) {
      invalidateAfterStockChange(qc);
      toast.success(
        tx(`${res.sent} vente(s) hors ligne envoyée(s)`, `تم إرسال ${res.sent} عملية بيع محفوظة`),
      );
    }
    if (res.failed)
      toast.error(
        tx(
          `${res.failed} vente(s) refusée(s) : voir « À envoyer »`,
          `تم رفض ${res.failed} عملية بيع: انظر « للإرسال »`,
        ),
      );
  }, [userId, qc, tx]);

  useEffect(() => {
    setOnline(navigator.onLine);
    void refresh().then(() => {
      if (navigator.onLine) void sync();
    });
    const up = () => {
      setOnline(true);
      void sync();
    };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    // Also retry on a timer: "online" events are not always fired (Wi-Fi up, no internet).
    const timer = window.setInterval(() => {
      const s = getOfflineState();
      if (!navigator.onLine) return;
      if (s.pending.some((p) => p.user_id === userId && !p.error)) void sync();
      else if (!s.online)
        void supabase
          .from("categories")
          .select("id")
          .limit(1)
          .then(({ error }) => {
            if (!error || !isNetworkError(error)) {
              setOnline(true);
              invalidateAfterStockChange(qc);
            }
          });
    }, RETRY_MS);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      window.clearInterval(timer);
    };
  }, [sync, userId, qc]);

  if (online && mine.length === 0) return null;

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      {!online && (
        <span
          role="status"
          className="flex h-9 items-center gap-1.5 rounded-full bg-destructive px-3 text-sm font-semibold text-destructive-foreground"
        >
          <WifiOff className="size-4" />
          {tx("Hors ligne", "دون اتصال")}
        </span>
      )}
      {mine.length > 0 && (
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className={cn(
                "h-9 rounded-full",
                blocked.length ? "border-destructive text-destructive" : "border-amber-500",
              )}
            >
              {syncing ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <CloudUpload className="size-4" />
              )}
              {tx(`${mine.length} à envoyer`, `${mine.length} للإرسال`)}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-80">
            <p className="mb-2 text-sm font-semibold">
              {tx("Ventes gardées sur cet appareil", "مبيعات محفوظة على هذا الجهاز")}
            </p>
            <p className="mb-3 text-xs text-muted-foreground">
              {tx(
                "Elles partent toutes seules dès que internet revient. Ne videz pas les données du navigateur.",
                "ترسل تلقائيا عند عودة الإنترنت. لا تمسح بيانات المتصفح.",
              )}
            </p>
            <ul className="max-h-64 space-y-2 overflow-y-auto">
              {mine.map((p) => (
                <li key={p.client_ref} className="rounded-lg border p-2 text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="truncate">{p.label}</span>
                    <span className="font-semibold whitespace-nowrap">{fmtDT(p.total)}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">{fmtDateTime(p.created_at)}</div>
                  {p.error && (
                    <div className="mt-1 flex items-start justify-between gap-2">
                      <span className="text-xs text-destructive">{p.error}</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 shrink-0 text-destructive"
                        onClick={() =>
                          void deletePending(p.client_ref).then(() =>
                            toast.success(tx("Vente supprimée", "تم حذف البيع")),
                          )
                        }
                      >
                        <Trash2 className="size-3.5" />
                        {tx("Supprimer", "حذف")}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <Button className="mt-3 w-full" disabled={syncing} onClick={() => void sync()}>
              {tx("Envoyer maintenant", "إرسال الآن")}
            </Button>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
