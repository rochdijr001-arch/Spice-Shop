import { ImagePlus, Store, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { uploadImage } from "@/lib/images";

/**
 * Shop logo picker: uploads straight away (shrunk to 320 px) and hands back the public
 * URL. Removing only clears the value; the parent decides when to save it.
 */
export function LogoField({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
}) {
  const { tx } = useI18n();
  const [busy, setBusy] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      onChange(await uploadImage(file, "shop", 320));
    } catch (err) {
      toast.error(errorMessage(err, tx));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-4">
      <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl border bg-muted">
        {value ? (
          <img src={value} alt={tx("Logo", "الشعار")} className="size-full object-contain" />
        ) : (
          <Store className="size-8 text-muted-foreground" />
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" disabled={busy}>
          <label className="cursor-pointer">
            <ImagePlus className="size-4" />
            {busy
              ? tx("Envoi…", "جار الرفع…")
              : value
                ? tx("Changer le logo", "تغيير الشعار")
                : tx("Choisir un logo", "اختيار شعار")}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              aria-label={tx("Logo de la boutique", "شعار المحل")}
              disabled={busy}
              onChange={(e) => {
                void pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </Button>
        {value && (
          <Button variant="ghost" onClick={() => onChange(null)} disabled={busy}>
            <Trash2 className="size-4" />
            {tx("Retirer", "إزالة")}
          </Button>
        )}
      </div>
    </div>
  );
}
