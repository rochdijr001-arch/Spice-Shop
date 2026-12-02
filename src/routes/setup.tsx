import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Check, FileUp, Plus, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { head } from "@/components/common";
import { ImportDialog } from "@/components/import-dialog";
import { LogoField } from "@/components/logo-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  errorMessage,
  importProducts,
  invalidateAfterStockChange,
  qk,
  useCategories,
  useSaveCategory,
  useShopSettings,
  useUpdateShopSettings,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDT, parseDecimal } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { ImportRow } from "@/lib/import";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/setup")({
  head: () => head("Premier démarrage", "Assistant de configuration de la boutique."),
  component: SetupPage,
});

const SUGGESTED_CATEGORIES = [
  ["Poudres", "مساحيق"],
  ["Graines", "بذور"],
  ["Piments", "فلفل"],
  ["Mélanges", "خلطات"],
  ["Herbes", "أعشاب"],
  ["Écorces & racines", "لحاء وجذور"],
  ["Fruits secs", "فواكه جافة"],
  ["Thés & infusions", "شاي وأعشاب منقوعة"],
] as const;

interface QuickProduct {
  key: number;
  name_fr: string;
  name_ar: string;
  categoryId: string;
  price: string;
  stockKg: string;
}

const emptyProduct = (key: number): QuickProduct => ({
  key,
  name_fr: "",
  name_ar: "",
  categoryId: "",
  price: "",
  stockKg: "",
});

const STEPS = [
  ["Boutique", "المحل"],
  ["Logo & reçu", "الشعار والوصل"],
  ["Catégories", "الأصناف"],
  ["Produits", "المنتجات"],
  ["Terminé", "انتهى"],
] as const;

function SetupPage() {
  const { tx, lang } = useI18n();
  const { isOwner } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const shop = useShopSettings();
  const categories = useCategories();
  const saveShop = useUpdateShopSettings();
  const saveCategory = useSaveCategory();

  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ name: "", phone: "", address: "", receipt_footer: "" });
  const [logo, setLogo] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [custom, setCustom] = useState("");
  const [rows, setRows] = useState<QuickProduct[]>([emptyProduct(1)]);
  const [importOpen, setImportOpen] = useState(false);
  const [created, setCreated] = useState(0);

  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!shop.data || loaded) return;
    setLoaded(true);
    setF({
      name: shop.data.name === "Spice Store" ? "" : shop.data.name,
      phone: shop.data.phone,
      address: shop.data.address,
      receipt_footer: shop.data.receipt_footer,
    });
    setLogo(shop.data.logo_url);
  }, [shop.data, loaded]);

  if (!isOwner) return null;

  const existing = new Set(
    (categories.data ?? []).map((c) => c.name_fr.toLocaleLowerCase("fr").trim()),
  );
  const catName = (c: { name_fr: string; name_ar: string }) =>
    lang === "ar" && c.name_ar ? c.name_ar : c.name_fr;

  const finish = async (to: "/" | "/sales") => {
    try {
      await saveShop.mutateAsync({ setup_done: true });
    } catch (err) {
      toast.error(errorMessage(err, tx));
      return;
    }
    void navigate({ to });
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      setStep((s) => s + 1);
    } catch (err) {
      toast.error(errorMessage(err, tx));
    } finally {
      setBusy(false);
    }
  };

  const next = () => {
    if (step === 0) {
      if (!f.name.trim())
        return void toast.error(tx("Donnez un nom à la boutique.", "أدخل اسم المحل."));
      return void run(async () => {
        await saveShop.mutateAsync({
          name: f.name.trim(),
          phone: f.phone.trim(),
          address: f.address.trim(),
        });
      });
    }
    if (step === 1)
      return void run(async () => {
        await saveShop.mutateAsync({ logo_url: logo, receipt_footer: f.receipt_footer.trim() });
      });
    if (step === 2)
      return void run(async () => {
        const wanted = [
          ...SUGGESTED_CATEGORIES.filter(([fr]) => picked.includes(fr)),
          ...custom
            .split(/[,;\n]/)
            .map((s) => s.trim())
            .filter(Boolean)
            .map((s) => [s, ""] as const),
        ].filter(([fr]) => !existing.has(fr.toLocaleLowerCase("fr")));
        for (const [name_fr, name_ar] of wanted)
          await saveCategory.mutateAsync({ name_fr, name_ar });
        setCustom("");
        setPicked([]);
      });
    if (step === 3) {
      const filled = rows.filter((r) => r.name_fr.trim() || r.price.trim());
      const bad = filled.find((r) => !r.name_fr.trim() || !(parseDecimal(r.price) > 0));
      if (bad)
        return void toast.error(
          tx(
            "Chaque produit a besoin d'un nom et d'un prix au kg.",
            "كل منتج يحتاج اسما وسعرا للكيلو.",
          ),
        );
      return void run(async () => {
        if (!filled.length) return;
        const importRows: ImportRow[] = filled.map((r, i) => {
          const price = parseDecimal(r.price);
          const kg = parseDecimal(r.stockKg);
          return {
            line: i + 1,
            status: "new",
            errors: [],
            notes: [],
            existingId: null,
            name_fr: r.name_fr.trim(),
            name_ar: r.name_ar.trim(),
            aliases: "",
            categoryName: "",
            categoryId: r.categoryId ? Number(r.categoryId) : null,
            newCategory: false,
            sold_by: "weight",
            unit_grams: null,
            retail: price,
            wholesale: price,
            cost: 0,
            stockGrams: Number.isFinite(kg) && kg > 0 ? Math.round(kg * 1000) : null,
            minGrams: 1000,
            expiry: null,
          };
        });
        const res = await importProducts(importRows);
        setCreated((c) => c + res.created);
        invalidateAfterStockChange(qc);
        void qc.invalidateQueries({ queryKey: qk.categories });
      });
    }
  };

  const setRow = (key: number, patch: Partial<QuickProduct>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <div className="mx-auto max-w-2xl py-4">
      <div className="mb-6 flex items-start justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2 text-sm font-medium text-primary">
            <Sparkles className="size-4" />
            {tx("Bienvenue !", "مرحبا!")}
          </div>
          <h1 className="font-display text-2xl font-bold">
            {tx("Préparons votre boutique", "لنجهز محلك")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {tx(
              "Quelques questions, 2 minutes. Tout reste modifiable plus tard dans Paramètres.",
              "بعض الأسئلة، دقيقتان. يمكن تعديل كل شيء لاحقا في الإعدادات.",
            )}
          </p>
        </div>
        {step < 4 && (
          <Button variant="ghost" onClick={() => void finish("/")}>
            {tx("Passer", "تخطي")}
          </Button>
        )}
      </div>

      <ol className="mb-6 flex gap-1.5" aria-label={tx("Étapes", "المراحل")}>
        {STEPS.map(([fr, ar], i) => (
          <li key={fr} className="flex-1">
            <div
              className={cn("h-1.5 rounded-full", i <= step ? "bg-primary" : "bg-muted")}
              aria-hidden
            />
            <div
              className={cn(
                "mt-1 hidden text-xs sm:block",
                i === step ? "font-semibold" : "text-muted-foreground",
              )}
              {...(i === step ? { "aria-current": "step" as const } : {})}
            >
              {tx(fr, ar)}
            </div>
          </li>
        ))}
      </ol>

      <div className="rounded-2xl border bg-card p-5 shadow-sm">
        {step === 0 && (
          <Fields>
            <Field id="setup-name" label={tx("Nom de la boutique *", "اسم المحل *")}>
              <Input
                id="setup-name"
                autoFocus
                value={f.name}
                placeholder={tx("Épices Ben Ali", "توابل بن علي")}
                onChange={(e) => setF({ ...f, name: e.target.value })}
              />
            </Field>
            <Field id="setup-phone" label={tx("Téléphone", "الهاتف")}>
              <Input
                id="setup-phone"
                dir="ltr"
                inputMode="tel"
                value={f.phone}
                placeholder="22 123 456"
                onChange={(e) => setF({ ...f, phone: e.target.value })}
              />
            </Field>
            <Field id="setup-address" label={tx("Adresse", "العنوان")}>
              <Input
                id="setup-address"
                value={f.address}
                placeholder={tx("Souk El Attarine, Tunis", "سوق العطارين، تونس")}
                onChange={(e) => setF({ ...f, address: e.target.value })}
              />
            </Field>
          </Fields>
        )}

        {step === 1 && (
          <div className="grid gap-5 sm:grid-cols-[1fr_200px]">
            <Fields>
              <div className="space-y-1.5">
                <span className="text-sm font-medium">
                  {tx("Logo (facultatif)", "الشعار (اختياري)")}
                </span>
                <LogoField value={logo} onChange={setLogo} />
              </div>
              <Field id="setup-footer" label={tx("Message en bas du reçu", "رسالة أسفل الوصل")}>
                <Input
                  id="setup-footer"
                  value={f.receipt_footer}
                  placeholder={tx("Merci de votre visite !", "شكرا على زيارتكم!")}
                  onChange={(e) => setF({ ...f, receipt_footer: e.target.value })}
                />
              </Field>
            </Fields>
            <div
              className="rounded-lg border border-dashed bg-white p-3 text-center font-mono text-[11px] leading-tight text-black"
              aria-label={tx("Aperçu du reçu", "معاينة الوصل")}
            >
              {logo && (
                <img src={logo} alt="" className="mx-auto mb-1 max-h-12 object-contain grayscale" />
              )}
              <div className="text-sm font-bold">{f.name || "Spice Store"}</div>
              {f.address && <div>{f.address}</div>}
              {f.phone && <div dir="ltr">{f.phone}</div>}
              <div className="my-2 border-t border-dashed" />
              <div className="flex justify-between">
                <span>{tx("Cumin", "كمون")} 250 g</span>
                <span>{fmtDT(5.5)}</span>
              </div>
              <div className="my-2 border-t border-dashed" />
              <div>{f.receipt_footer || tx("Merci de votre visite !", "شكرا على زيارتكم!")}</div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {tx(
                "Touchez les catégories que vous vendez. Elles servent de filtres à la caisse.",
                "اختر الأصناف التي تبيعها. تستعمل كمرشحات في نقطة البيع.",
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTED_CATEGORIES.map(([fr, ar]) => {
                const has = existing.has(fr.toLocaleLowerCase("fr"));
                const on = has || picked.includes(fr);
                return (
                  <button
                    key={fr}
                    type="button"
                    disabled={has}
                    aria-pressed={on}
                    onClick={() =>
                      setPicked((p) => (p.includes(fr) ? p.filter((x) => x !== fr) : [...p, fr]))
                    }
                    className={cn(
                      "flex h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition",
                      on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
                      has && "opacity-60",
                    )}
                  >
                    {on && <Check className="size-4" />}
                    {tx(fr, ar)}
                  </button>
                );
              })}
            </div>
            <Field
              id="setup-custom"
              label={tx(
                "Autres catégories (séparées par une virgule)",
                "أصناف أخرى (مفصولة بفاصلة)",
              )}
            >
              <Input
                id="setup-custom"
                value={custom}
                placeholder={tx("Encens, Henné", "بخور، حناء")}
                onChange={(e) => setCustom(e.target.value)}
              />
            </Field>
            {(categories.data?.length ?? 0) > 0 && (
              <p className="text-xs text-muted-foreground">
                {tx("Déjà créées :", "موجودة:")} {(categories.data ?? []).map(catName).join(", ")}
              </p>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {tx(
                "Ajoutez vos premiers produits (prix au kg). Vous avez une liste Excel ? Importez-la.",
                "أضف منتجاتك الأولى (السعر للكيلو). عندك قائمة Excel؟ استوردها.",
              )}
            </p>
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <FileUp className="size-4" />
              {tx("Importer un fichier Excel / CSV", "استيراد ملف Excel / CSV")}
            </Button>
            <ul className="space-y-3">
              {rows.map((r, i) => (
                <li
                  key={r.key}
                  className="grid grid-cols-2 gap-2 rounded-xl border p-3 sm:grid-cols-6"
                >
                  <Input
                    className="col-span-2 sm:col-span-2"
                    aria-label={`${tx("Nom (français)", "الاسم (فرنسية)")} ${i + 1}`}
                    placeholder={tx("Nom (ex. Cumin)", "الاسم بالفرنسية")}
                    value={r.name_fr}
                    onChange={(e) => setRow(r.key, { name_fr: e.target.value })}
                  />
                  <Input
                    className="col-span-2 sm:col-span-2"
                    dir="rtl"
                    aria-label={`${tx("Nom (arabe)", "الاسم (عربية)")} ${i + 1}`}
                    placeholder="كمون"
                    value={r.name_ar}
                    onChange={(e) => setRow(r.key, { name_ar: e.target.value })}
                  />
                  <select
                    className="col-span-2 h-10 rounded-md border bg-background px-2 text-sm sm:col-span-2"
                    aria-label={`${tx("Catégorie", "الصنف")} ${i + 1}`}
                    value={r.categoryId}
                    onChange={(e) => setRow(r.key, { categoryId: e.target.value })}
                  >
                    <option value="">{tx("— Catégorie —", "— الصنف —")}</option>
                    {(categories.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {catName(c)}
                      </option>
                    ))}
                  </select>
                  <Input
                    inputMode="decimal"
                    className="sm:col-span-2"
                    aria-label={`${tx("Prix (DT/kg)", "السعر (د.ت/كغ)")} ${i + 1}`}
                    placeholder={tx("Prix DT/kg", "السعر د.ت/كغ")}
                    value={r.price}
                    onChange={(e) => setRow(r.key, { price: e.target.value })}
                  />
                  <Input
                    inputMode="decimal"
                    className="sm:col-span-2"
                    aria-label={`${tx("Stock (kg)", "المخزون (كغ)")} ${i + 1}`}
                    placeholder={tx("Stock kg", "المخزون كغ")}
                    value={r.stockKg}
                    onChange={(e) => setRow(r.key, { stockKg: e.target.value })}
                  />
                  <Button
                    variant="ghost"
                    className="col-span-2 sm:col-span-2"
                    disabled={rows.length === 1}
                    onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                  >
                    <Trash2 className="size-4" />
                    {tx("Retirer", "إزالة")}
                  </Button>
                </li>
              ))}
            </ul>
            <Button
              variant="outline"
              onClick={() =>
                setRows((rs) => [...rs, emptyProduct(Math.max(...rs.map((x) => x.key)) + 1)])
              }
            >
              <Plus className="size-4" />
              {tx("Ajouter un produit", "إضافة منتج")}
            </Button>
          </div>
        )}

        {step === 4 && (
          <div className="py-4 text-center">
            <div className="mx-auto mb-3 grid size-14 place-items-center rounded-full bg-primary/10 text-primary">
              <Check className="size-7" />
            </div>
            <h2 className="font-display text-xl font-bold">
              {tx("Votre boutique est prête !", "محلك جاهز!")}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {created > 0
                ? tx(`${created} produit(s) ajouté(s).`, `تمت إضافة ${created} منتج.`)
                : tx(
                    "Vous pourrez ajouter des produits depuis la page Stock.",
                    "يمكنك إضافة المنتجات من صفحة المخزون.",
                  )}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button className="bg-spice h-12 px-6" onClick={() => void finish("/sales")}>
                {tx("Ouvrir la caisse", "فتح نقطة البيع")}
              </Button>
              <Button variant="outline" className="h-12" onClick={() => void finish("/")}>
                {tx("Tableau de bord", "لوحة القيادة")}
              </Button>
            </div>
          </div>
        )}

        {step < 4 && (
          <div className="mt-6 flex justify-between gap-2">
            <Button
              variant="ghost"
              disabled={step === 0 || busy}
              onClick={() => setStep((s) => s - 1)}
            >
              {tx("Retour", "رجوع")}
            </Button>
            <Button className="bg-spice h-11 px-6" disabled={busy} onClick={next}>
              {busy ? tx("Enregistrement…", "جار الحفظ…") : tx("Suivant", "التالي")}
            </Button>
          </div>
        )}
      </div>
      <ImportDialog
        open={importOpen}
        onClose={() => {
          setImportOpen(false);
          void qc.invalidateQueries({ queryKey: qk.products });
        }}
      />
    </div>
  );
}

function Fields({ children }: { children: ReactNode }) {
  return <div className="space-y-4">{children}</div>;
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}
