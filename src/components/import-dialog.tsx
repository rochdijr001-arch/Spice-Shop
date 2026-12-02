import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Download, FileUp, Loader2, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { errorMessage, importProducts, qk, useCategories, useProducts } from "@/lib/api";
import { downloadXlsx, readSpreadsheet } from "@/lib/excel";
import { fmtDT, fmtWeight } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import {
  TEMPLATE_EXAMPLES,
  TEMPLATE_HEADERS,
  validateImport,
  type ImportField,
  type ImportRow,
} from "@/lib/import";
import { cn } from "@/lib/utils";

export async function downloadProductTemplate(tx: (fr: string, ar: string) => string) {
  await downloadXlsx("modele-produits.xlsx", [
    {
      sheet: tx("Produits", "المنتجات"),
      rows: [Object.values(TEMPLATE_HEADERS), ...TEMPLATE_EXAMPLES],
      widths: [30, 18, 28, 14, 18, 20, 18, 16, 18, 10, 18, 22],
    },
    {
      sheet: tx("Aide", "مساعدة"),
      rows: [
        [tx("Colonne", "العمود"), tx("Explication", "الشرح")],
        [
          TEMPLATE_HEADERS.name_fr,
          tx(
            "Obligatoire. Si le nom existe déjà, le produit est mis à jour.",
            "إجباري. إذا كان الاسم موجودا يتم تحديث المنتج.",
          ),
        ],
        [
          TEMPLATE_HEADERS.aliases,
          tx(
            "Autres noms pour la recherche, séparés par des virgules.",
            "أسماء أخرى للبحث مفصولة بفواصل.",
          ),
        ],
        [
          TEMPLATE_HEADERS.category,
          tx(
            "Créée automatiquement si elle n'existe pas.",
            "يتم إنشاؤه تلقائيا إذا لم يكن موجودا.",
          ),
        ],
        [
          TEMPLATE_HEADERS.sold_by,
          tx("« poids » (vrac) ou « unité » (sachet, pot).", "«وزن» أو «وحدة»."),
        ],
        [
          TEMPLATE_HEADERS.unit_grams,
          tx("Seulement pour les produits à l'unité.", "فقط للمنتجات بالوحدة."),
        ],
        [
          TEMPLATE_HEADERS.retail,
          tx("Obligatoire, en DT par kilo. Virgule ou point acceptés.", "إجباري، بالدينار للكيلو."),
        ],
        [
          TEMPLATE_HEADERS.stock_kg,
          tx("Quantité en stock aujourd'hui, en kilos.", "الكمية في المخزون اليوم بالكيلو."),
        ],
        [
          TEMPLATE_HEADERS.expiry,
          tx("Exemple : 2027-06-30 ou 30/06/2027.", "مثال: 2027-06-30 أو 30/06/2027."),
        ],
      ],
      widths: [28, 80],
    },
  ]);
}

export function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tx, lang } = useI18n();
  const qc = useQueryClient();
  const products = useProducts();
  const categories = useCategories();
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<ReturnType<typeof validateImport> | null>(null);
  const [reading, setReading] = useState(false);
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const reset = () => {
    setFileName(null);
    setResult(null);
    setErrorsOnly(false);
    setProgress(null);
  };
  const close = () => {
    if (progress) return; // never interrupt a running import
    reset();
    onClose();
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    try {
      const sheet = await readSpreadsheet(file);
      setFileName(file.name);
      setResult(validateImport(sheet, products.data ?? [], categories.data ?? [], tx));
    } catch (err) {
      toast.error(
        (err as Error).message === "FILE_UNREADABLE"
          ? tx(
              "Fichier illisible. Utilisez le modèle Excel (.xlsx) ou un fichier CSV.",
              "ملف غير مقروء. استعمل نموذج Excel أو ملف CSV.",
            )
          : errorMessage(err, tx),
      );
    } finally {
      setReading(false);
    }
  };

  const rows = result?.rows ?? [];
  const valid = rows.filter((r) => r.status !== "error");
  const count = (s: ImportRow["status"]) => rows.filter((r) => r.status === s).length;

  const run = async () => {
    setProgress({ done: 0, total: valid.length });
    try {
      const r = await importProducts(rows, (done, total) => setProgress({ done, total }));
      for (const key of [qk.products, qk.categories, qk.movements, qk.productCosts, qk.dashboard])
        void qc.invalidateQueries({ queryKey: key });
      toast.success(
        tx(
          `Import terminé : ${r.created} produit(s) créé(s), ${r.updated} mis à jour.`,
          `انتهى الاستيراد: ${r.created} منتج جديد، ${r.updated} تم تحديثه.`,
        ),
      );
      setProgress(null);
      reset();
      onClose();
    } catch (err) {
      setProgress(null);
      void qc.invalidateQueries({ queryKey: qk.products });
      toast.error(errorMessage(err, tx));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tx("Importer des produits", "استيراد المنتجات")}</DialogTitle>
          <DialogDescription>
            {tx(
              "Depuis un fichier Excel (.xlsx) ou CSV. Rien n'est enregistré avant votre confirmation.",
              "من ملف Excel أو CSV. لا يتم حفظ أي شيء قبل تأكيدك.",
            )}
          </DialogDescription>
        </DialogHeader>

        {!result ? (
          <div className="space-y-4">
            <ol className="list-inside list-decimal space-y-1 text-sm">
              <li>
                {tx(
                  "Téléchargez le modèle et remplissez une ligne par produit.",
                  "حمّل النموذج واملأ سطرا لكل منتج.",
                )}
              </li>
              <li>
                {tx(
                  "Choisissez le fichier : vous verrez un aperçu avec les erreurs.",
                  "اختر الملف: سترى معاينة مع الأخطاء.",
                )}
              </li>
              <li>{tx("Confirmez l'import.", "أكد الاستيراد.")}</li>
            </ol>
            <Button variant="outline" onClick={() => void downloadProductTemplate(tx)}>
              <Download className="size-4" />
              {tx("Télécharger le modèle Excel", "تحميل نموذج Excel")}
            </Button>
            <label
              className={cn(
                "flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-8 text-center transition hover:border-primary",
                reading && "pointer-events-none opacity-60",
              )}
            >
              {reading ? (
                <Loader2 className="size-8 animate-spin text-primary" />
              ) : (
                <FileUp className="size-8 text-primary" />
              )}
              <span className="font-medium">
                {tx("Choisir le fichier (.xlsx ou .csv)", "اختر الملف (.xlsx أو .csv)")}
              </span>
              <input
                type="file"
                accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="sr-only"
                aria-label={tx("Fichier à importer", "الملف المراد استيراده")}
                onChange={(e) => {
                  void onFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        ) : result.missingColumns.length ? (
          <div
            role="alert"
            className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm"
          >
            <p className="flex items-center gap-2 font-semibold text-destructive">
              <AlertCircle className="size-4" />
              {tx("Colonnes obligatoires introuvables :", "أعمدة إجبارية غير موجودة:")}{" "}
              {result.missingColumns.map((c: ImportField) => TEMPLATE_HEADERS[c]).join(", ")}
            </p>
            <p>
              {tx(
                "La première ligne du fichier doit contenir les titres du modèle.",
                "يجب أن يحتوي السطر الأول على عناوين النموذج.",
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => void downloadProductTemplate(tx)}>
                <Download className="size-4" />
                {tx("Télécharger le modèle", "تحميل النموذج")}
              </Button>
              <Button variant="outline" onClick={reset}>
                <RefreshCw className="size-4" />
                {tx("Choisir un autre fichier", "اختيار ملف آخر")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">{fileName}</span>
              <Badge className="bg-success text-success-foreground hover:bg-success">
                {count("new")} {tx("nouveau(x)", "جديد")}
              </Badge>
              <Badge variant="secondary">
                {count("update")} {tx("mise(s) à jour", "تحديث")}
              </Badge>
              <Badge variant={count("error") ? "destructive" : "outline"}>
                {count("error")} {tx("erreur(s)", "خطأ")}
              </Badge>
              {result.newCategories.length > 0 && (
                <span className="text-muted-foreground">
                  · {tx("Nouvelles catégories", "أصناف جديدة")} : {result.newCategories.join(", ")}
                </span>
              )}
              {count("error") > 0 && (
                <label className="ms-auto flex items-center gap-2">
                  <Switch checked={errorsOnly} onCheckedChange={setErrorsOnly} />
                  {tx("Erreurs seulement", "الأخطاء فقط")}
                </label>
              )}
            </div>
            {count("error") > 0 && (
              <p className="rounded-lg bg-destructive/5 p-2 text-sm text-destructive">
                {tx(
                  "Les lignes en erreur seront ignorées. Corrigez-les dans le fichier puis importez-le à nouveau.",
                  "سيتم تجاهل الأسطر الخاطئة. صححها في الملف ثم أعد الاستيراد.",
                )}
              </p>
            )}
            <div className="max-h-[45vh] overflow-auto rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">{tx("Ligne", "سطر")}</TableHead>
                    <TableHead>{tx("Statut", "الحالة")}</TableHead>
                    <TableHead>{tx("Produit", "المنتج")}</TableHead>
                    <TableHead>{tx("Catégorie", "الصنف")}</TableHead>
                    <TableHead className="text-end">{tx("Détail / kg", "تفصيل / كغ")}</TableHead>
                    <TableHead className="text-end">{tx("Stock", "المخزون")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows
                    .filter((r) => !errorsOnly || r.status === "error")
                    .map((r) => (
                      <TableRow
                        key={r.line}
                        className={cn(r.status === "error" && "bg-destructive/5")}
                      >
                        <TableCell className="text-xs text-muted-foreground">{r.line}</TableCell>
                        <TableCell>
                          {r.status === "error" ? (
                            <Badge variant="destructive">{tx("Erreur", "خطأ")}</Badge>
                          ) : r.status === "update" ? (
                            <Badge variant="secondary">{tx("Mise à jour", "تحديث")}</Badge>
                          ) : (
                            <Badge className="bg-success text-success-foreground hover:bg-success">
                              {tx("Nouveau", "جديد")}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">
                            {(lang === "ar" && r.name_ar) || r.name_fr || "—"}
                          </div>
                          {r.errors.map((e) => (
                            <div key={e} className="text-xs font-medium text-destructive">
                              {e}
                            </div>
                          ))}
                          {r.notes.map((n) => (
                            <div key={n} className="text-xs text-muted-foreground">
                              {n}
                            </div>
                          ))}
                        </TableCell>
                        <TableCell className="text-sm">{r.categoryName || "—"}</TableCell>
                        <TableCell className="whitespace-nowrap text-end">
                          {r.retail ? fmtDT(r.retail) : "—"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-end">
                          {r.stockGrams === null ? "—" : fmtWeight(r.stockGrams)}
                        </TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </div>
            {progress && (
              <div className="space-y-1" aria-live="polite">
                <Progress value={(progress.done / Math.max(progress.total, 1)) * 100} />
                <p className="text-xs text-muted-foreground">
                  {progress.done} / {progress.total}
                </p>
              </div>
            )}
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={reset} disabled={!!progress}>
                <RefreshCw className="size-4" />
                {tx("Choisir un autre fichier", "اختيار ملف آخر")}
              </Button>
              <Button
                className="bg-spice"
                onClick={() => void run()}
                disabled={!valid.length || !!progress}
              >
                {progress ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="size-4" />
                )}
                {tx(`Importer ${valid.length} produit(s)`, `استيراد ${valid.length} منتج`)}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
