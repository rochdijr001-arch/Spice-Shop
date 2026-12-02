import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  ArrowDownUp,
  FileUp,
  ImagePlus,
  Leaf,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  SearchX,
  Tags,
  X,
} from "lucide-react";
import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useState,
  type FormEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import {
  EmptyState,
  ExpiryBadge,
  head,
  PageHeader,
  QueryState,
  Section,
  StockBadge,
} from "@/components/common";
import { CategoriesDialog, CategoryEditor } from "@/components/category-manager";
import { ImportDialog } from "@/components/import-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  useCategories,
  useMovements,
  useProductCosts,
  useProducts,
  invalidateAfterStockChange,
  recordMovement,
  useRecordMovement,
  useSaveProduct,
  type Category,
  type LossReason,
  type MovementType,
  type Product,
  type ProductInput,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { catLabel } from "@/lib/categories";
import { stockStatus } from "@/lib/calc";
import { daysUntil, fmtDate, fmtDateTime, fmtDT, fmtWeight, parseDecimal } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { undoToast } from "@/lib/undo";
import { removeImage, uploadImage } from "@/lib/images";
import { matchScore } from "@/lib/search";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/stock")({
  head: () => head("Stock", "Produits, niveaux de stock, entrées, sorties, pertes et ajustements."),
  // /stock?new=1 opens the "Nouveau produit" form straight away (empty-state buttons).
  validateSearch: (s: Record<string, unknown>): { new?: true } =>
    [true, "true", 1, "1"].includes(s["new"] as never) ? { new: true } : {},
  component: StockPage,
});

type Tx = (fr: string, ar: string) => string;

function movementLabel(t: MovementType, tx: Tx) {
  switch (t) {
    case "in":
      return tx("Entrée", "دخول");
    case "out":
      return tx("Sortie", "خروج");
    case "sale":
      return tx("Vente", "بيع");
    case "loss":
      return tx("Perte", "خسارة");
    case "adjustment":
      return tx("Ajustement", "تعديل");
    case "return":
      return tx("Retour", "إرجاع");
  }
}
function reasonLabel(r: LossReason, tx: Tx) {
  return r === "damaged"
    ? tx("Abîmé", "تالف")
    : r === "spilled"
      ? tx("Renversé", "منسكب")
      : tx("Périmé", "منتهي الصلاحية");
}

function StockPage() {
  const { tx, lang } = useI18n();
  const { isOwner } = useAuth();
  const products = useProducts();
  const categories = useCategories();
  const costs = useProductCosts();
  const movements = useMovements(50);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [alertsOnly, setAlertsOnly] = useState(false);
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [moving, setMoving] = useState<Product | null>(null);
  const [catsOpen, setCatsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const openNew = Route.useSearch().new === true;
  const navigate = useNavigate();
  useEffect(() => {
    if (!openNew) return;
    if (isOwner) setEditing("new");
    void navigate({ to: "/stock", search: {}, replace: true });
  }, [openNew, isOwner, navigate]);
  const clearFilters = () => {
    setQ("");
    setCat("all");
    setAlertsOnly(false);
  };
  // A deleted category must not leave the filter stuck on an empty list.
  const catFilter =
    cat === "all" || categories.data?.some((c) => String(c.id) === cat) ? cat : "all";

  const catName = (id: number | null) => {
    const c = categories.data?.find((x) => x.id === id);
    return c ? catLabel(c, lang) : "—";
  };
  const name = (p: { name_fr: string; name_ar: string }) =>
    lang === "ar" && p.name_ar ? p.name_ar : p.name_fr;
  const productName = (id: string) => {
    const p = products.data?.find((x) => x.id === id);
    return p ? name(p) : "—";
  };

  const rows = (products.data ?? []).filter((p) => {
    if (catFilter !== "all" && String(p.category_id) !== catFilter) return false;
    if (q && matchScore(p, q) === 0) return false;
    if (
      alertsOnly &&
      stockStatus(p.stock_grams, p.min_stock_grams) === "ok" &&
      !(p.expiry_date && daysUntil(p.expiry_date) <= 30)
    )
      return false;
    return true;
  });
  const lowCount = (products.data ?? []).filter(
    (p) => p.active && stockStatus(p.stock_grams, p.min_stock_grams) === "low",
  ).length;

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title={tx("Stock", "المخزون")}
        subtitle={
          products.data
            ? `${products.data.length} ${tx("produits", "منتج")} · ${lowCount} ${tx("en stock bas", "بمخزون منخفض")}`
            : undefined
        }
        actions={
          isOwner && (
            <>
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <FileUp className="size-4" />
                {tx("Importer", "استيراد")}
              </Button>
              <Button variant="outline" onClick={() => setCatsOpen(true)}>
                <Tags className="size-4" />
                {tx("Catégories", "الأصناف")}
              </Button>
              <Button className="bg-spice" onClick={() => setEditing("new")}>
                <Plus className="size-4" />
                {tx("Nouveau produit", "منتج جديد")}
              </Button>
            </>
          )
        }
      />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tx("Rechercher…", "ابحث…")}
            className="ps-9"
          />
        </div>
        <Select value={catFilter} onValueChange={setCat}>
          <SelectTrigger className="sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tx("Toutes catégories", "كل الأصناف")}</SelectItem>
            {categories.data?.map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {catLabel(c, lang)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={alertsOnly} onCheckedChange={setAlertsOnly} />
          {tx("Alertes seulement", "التنبيهات فقط")}
        </label>
      </div>

      <Section title={tx("Produits", "المنتجات")}>
        <QueryState query={products} rows={8}>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tx("Produit", "المنتج")}</TableHead>
                  <TableHead>{tx("Catégorie", "الصنف")}</TableHead>
                  <TableHead className="text-end">{tx("Stock", "المخزون")}</TableHead>
                  <TableHead className="text-end">{tx("Minimum", "الأدنى")}</TableHead>
                  <TableHead className="text-end">{tx("Détail / kg", "تفصيل / كغ")}</TableHead>
                  <TableHead className="text-end">{tx("Gros / kg", "جملة / كغ")}</TableHead>
                  {isOwner && (
                    <TableHead className="text-end">{tx("Coût / kg", "الكلفة / كغ")}</TableHead>
                  )}
                  <TableHead>{tx("Péremption", "الصلاحية")}</TableHead>
                  {isOwner && <TableHead />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={9} className="p-2">
                      {(products.data ?? []).length === 0 ? (
                        <EmptyState
                          icon={PackagePlus}
                          title={tx("Votre stock est vide", "المخزون فارغ")}
                          text={tx(
                            "Ajoutez vos épices une par une : nom, prix au kilo et quantité en stock.",
                            "أضف التوابل واحدة تلو الأخرى: الاسم وسعر الكيلو والكمية.",
                          )}
                          action={
                            isOwner && (
                              <>
                                <Button className="bg-spice" onClick={() => setEditing("new")}>
                                  <Plus className="size-4" />
                                  {tx("Ajouter mon premier produit", "إضافة أول منتج")}
                                </Button>
                                <Button variant="outline" onClick={() => setImportOpen(true)}>
                                  <FileUp className="size-4" />
                                  {tx("Importer depuis Excel", "استيراد من Excel")}
                                </Button>
                              </>
                            )
                          }
                        />
                      ) : (
                        <EmptyState
                          compact
                          icon={SearchX}
                          title={tx("Aucun produit ne correspond", "لا يوجد منتج مطابق")}
                          action={
                            <Button variant="outline" onClick={clearFilters}>
                              {tx("Effacer les filtres", "مسح المرشحات")}
                            </Button>
                          }
                        />
                      )}
                    </TableCell>
                  </TableRow>
                )}
                {rows.map((p) => (
                  <TableRow key={p.id} className={cn(!p.active && "opacity-50")}>
                    <TableCell>
                      <div className="font-medium">{name(p)}</div>
                      <div className="text-xs text-muted-foreground">
                        {lang === "ar" ? p.name_fr : p.name_ar}
                        {p.sold_by === "unit" &&
                          ` · ${tx("à l'unité", "بالوحدة")} (${fmtWeight(p.unit_grams ?? 0)})`}
                        {!p.active && ` · ${tx("Inactif", "معطل")}`}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm">
                      {catName(p.category_id)}
                    </TableCell>
                    <TableCell className="text-end">
                      <div className="whitespace-nowrap font-medium">
                        {fmtWeight(p.stock_grams)}
                      </div>
                      <StockBadge stockG={p.stock_grams} minG={p.min_stock_grams} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-end text-sm text-muted-foreground">
                      {fmtWeight(p.min_stock_grams)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-end">
                      {fmtDT(p.retail_price_per_kg)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-end">
                      {fmtDT(p.wholesale_price_per_kg)}
                    </TableCell>
                    {isOwner && (
                      <TableCell className="whitespace-nowrap text-end text-muted-foreground">
                        {costs.data ? fmtDT(costs.data.get(p.id) ?? 0) : "…"}
                      </TableCell>
                    )}
                    <TableCell className="whitespace-nowrap">
                      <div className="text-sm">{p.expiry_date ? fmtDate(p.expiry_date) : "—"}</div>
                      <ExpiryBadge date={p.expiry_date} />
                    </TableCell>
                    {isOwner && (
                      <TableCell className="whitespace-nowrap text-end">
                        <Button size="sm" variant="ghost" onClick={() => setMoving(p)}>
                          <ArrowDownUp className="size-3" />
                          {tx("Mouvement", "حركة")}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditing(p)}
                          aria-label={tx("Modifier", "تعديل")}
                        >
                          <Pencil className="size-3" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </QueryState>
      </Section>

      <Section title={tx("Derniers mouvements de stock", "آخر حركات المخزون")} className="mt-4">
        <QueryState query={movements}>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tx("Date", "التاريخ")}</TableHead>
                  <TableHead>{tx("Produit", "المنتج")}</TableHead>
                  <TableHead>{tx("Type", "النوع")}</TableHead>
                  <TableHead className="text-end">{tx("Quantité", "الكمية")}</TableHead>
                  <TableHead className="text-end">{tx("Stock après", "المخزون بعد")}</TableHead>
                  <TableHead>{tx("Détail", "التفاصيل")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movements.data?.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-6 text-center text-muted-foreground">
                      {tx(
                        "Aucun mouvement. Le bouton « Mouvement » d'un produit enregistre une réception, une perte ou un inventaire.",
                        "لا توجد حركات. زر «حركة» لكل منتج يسجل استلاما أو خسارة أو جردا.",
                      )}
                    </TableCell>
                  </TableRow>
                )}
                {movements.data?.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="whitespace-nowrap text-sm">
                      {fmtDateTime(m.movement_date)}
                    </TableCell>
                    <TableCell className="text-sm">{productName(m.product_id)}</TableCell>
                    <TableCell>
                      <Badge variant={m.type === "loss" ? "destructive" : "secondary"}>
                        {movementLabel(m.type, tx)}
                      </Badge>
                    </TableCell>
                    <TableCell
                      className={cn(
                        "whitespace-nowrap text-end font-medium",
                        m.grams < 0 ? "text-destructive" : "text-success",
                      )}
                    >
                      {m.grams > 0 ? "+" : ""}
                      {fmtWeight(m.grams)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-end text-sm">
                      {fmtWeight(m.stock_after)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {[m.reason ? reasonLabel(m.reason, tx) : null, m.note, m.user?.full_name]
                        .filter(Boolean)
                        .join(" · ")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </QueryState>
      </Section>

      {editing && (
        <ProductDialog
          product={editing === "new" ? null : editing}
          cost={editing === "new" ? 0 : (costs.data?.get(editing.id) ?? 0)}
          categories={categories.data ?? []}
          onClose={() => setEditing(null)}
        />
      )}
      {isOwner && <CategoriesDialog open={catsOpen} onClose={() => setCatsOpen(false)} />}
      {isOwner && <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} />}
      {moving && <MovementDialog product={moving} onClose={() => setMoving(null)} />}
    </div>
  );
}

const NEW_CATEGORY = "__new__";
const kgStr = (g: number) => String(g / 1000).replace(".", ",");
const dtStr = (n: number) => String(n).replace(".", ",");

function ProductDialog({
  product,
  cost,
  categories,
  onClose,
}: {
  product: Product | null;
  cost: number;
  categories: Category[];
  onClose: () => void;
}) {
  const { tx, lang } = useI18n();
  const save = useSaveProduct();
  const [f, setF] = useState({
    name_fr: product?.name_fr ?? "",
    name_ar: product?.name_ar ?? "",
    category_id: product?.category_id ? String(product.category_id) : "none",
    sold_by: product?.sold_by ?? ("weight" as "weight" | "unit"),
    unit_grams: product?.unit_grams ? String(product.unit_grams) : "",
    min_kg: product ? kgStr(product.min_stock_grams) : "",
    opening_kg: "",
    cost: product ? dtStr(cost) : "",
    retail: product ? dtStr(product.retail_price_per_kg) : "",
    wholesale: product ? dtStr(product.wholesale_price_per_kg) : "",
    expiry_date: product?.expiry_date ?? "",
    active: product?.active ?? true,
    aliases: product?.aliases ?? "",
    pinned: product?.pinned ?? false,
  });
  // Photo: the saved URL, or a new file chosen (uploaded on save), or removed.
  const [imageUrl, setImageUrl] = useState<string | null>(product?.image_url ?? null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const chooseImage = (file: File | null) => {
    if (preview) URL.revokeObjectURL(preview);
    setImageFile(file);
    setPreview(file ? URL.createObjectURL(file) : null);
    if (!file) setImageUrl(null);
  };
  const [creatingCat, setCreatingCat] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const num = (s: string) => (s.trim() === "" ? 0 : parseDecimal(s));
    const nums = {
      min: num(f.min_kg),
      opening: num(f.opening_kg),
      cost: num(f.cost),
      retail: num(f.retail),
      wholesale: num(f.wholesale),
      unit: num(f.unit_grams),
    };
    if (!f.name_fr.trim())
      return void toast.error(tx("Le nom en français est obligatoire.", "الاسم بالفرنسية إجباري."));
    if (Object.values(nums).some((n) => !Number.isFinite(n) || n < 0))
      return void toast.error(tx("Vérifiez les nombres saisis.", "تحقق من الأرقام."));
    if (f.sold_by === "unit" && !(nums.unit > 0))
      return void toast.error(tx("Indiquez le poids d'une unité (g).", "حدد وزن الوحدة (غ)."));
    if (!(nums.retail > 0))
      return void toast.error(tx("Le prix de détail est obligatoire.", "سعر التفصيل إجباري."));

    const input: ProductInput = {
      name_fr: f.name_fr.trim(),
      name_ar: f.name_ar.trim(),
      category_id: f.category_id === "none" ? null : Number(f.category_id),
      sold_by: f.sold_by,
      unit_grams: f.sold_by === "unit" ? Math.round(nums.unit) : null,
      min_stock_grams: Math.round(nums.min * 1000),
      cost_per_kg: nums.cost,
      retail_price_per_kg: nums.retail,
      wholesale_price_per_kg: nums.wholesale || nums.retail,
      expiry_date: f.expiry_date || null,
      active: f.active,
      aliases: f.aliases.trim(),
      pinned: f.pinned,
      image_url: imageUrl,
    };
    if (imageFile) {
      setUploading(true);
      try {
        input.image_url = await uploadImage(imageFile);
      } catch (err) {
        toast.error(errorMessage(err, tx));
        return;
      } finally {
        setUploading(false);
      }
    }
    const oldImage = product?.image_url ?? null;
    save.mutate(
      {
        ...(product ? { id: product.id } : {}),
        input,
        openingStockGrams: Math.round(nums.opening * 1000),
      },
      {
        onSuccess: () => {
          if (oldImage && oldImage !== input.image_url) void removeImage(oldImage);
          toast.success(tx("Produit enregistré", "تم حفظ المنتج"));
          onClose();
        },
        onError: (err) => {
          if (imageFile) void removeImage(input.image_url);
          toast.error(errorMessage(err, tx));
        },
      },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {product
              ? tx("Modifier le produit", "تعديل المنتج")
              : tx("Nouveau produit", "منتج جديد")}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={(e) => void submit(e)} className="grid gap-3 sm:grid-cols-2">
          <Field label={tx("Nom (français)", "الاسم (فرنسية)")} className="sm:col-span-2">
            <Input value={f.name_fr} onChange={(e) => set("name_fr", e.target.value)} required />
          </Field>
          <Field label={tx("Nom (arabe)", "الاسم (عربية)")} className="sm:col-span-2">
            <Input value={f.name_ar} onChange={(e) => set("name_ar", e.target.value)} dir="rtl" />
          </Field>
          <Field
            label={tx("Autres noms (pour la recherche)", "أسماء أخرى (للبحث)")}
            className="sm:col-span-2"
          >
            <Input
              value={f.aliases}
              onChange={(e) => set("aliases", e.target.value)}
              placeholder={tx("ex. kammoun, cumin, كمون", "مثال: كمون، kammoun، cumin")}
            />
          </Field>
          <div className="flex items-center gap-3 sm:col-span-2">
            <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl border bg-muted text-muted-foreground">
              {preview || imageUrl ? (
                <img src={preview ?? imageUrl ?? ""} alt="" className="size-full object-cover" />
              ) : (
                <Leaf className="size-8" aria-hidden />
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" asChild>
                <label className="cursor-pointer">
                  <ImagePlus className="size-4" />
                  {preview || imageUrl
                    ? tx("Changer la photo", "تغيير الصورة")
                    : tx("Ajouter une photo", "إضافة صورة")}
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      chooseImage(e.target.files?.[0] ?? null);
                      e.target.value = "";
                    }}
                  />
                </label>
              </Button>
              {(preview || imageUrl) && (
                <Button type="button" variant="ghost" onClick={() => chooseImage(null)}>
                  <X className="size-4" />
                  {tx("Retirer", "حذف")}
                </Button>
              )}
            </div>
          </div>
          <Field label={tx("Catégorie", "الصنف")}>
            <Select
              value={f.category_id}
              onValueChange={(v) => {
                // Radix Select reports "" when the chosen option was only just added to the
                // list (e.g. a category created inline): ignore it, "none" is the real empty value.
                if (v === "") return;
                if (v === NEW_CATEGORY) setCreatingCat(true);
                else set("category_id", v);
              }}
            >
              <SelectTrigger aria-label={tx("Catégorie", "الصنف")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">—</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={String(c.id)}>
                    {catLabel(c, lang)}
                  </SelectItem>
                ))}
                <SelectItem value={NEW_CATEGORY} className="font-medium text-primary">
                  {tx("+ Nouvelle catégorie", "+ صنف جديد")}
                </SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label={tx("Vendu", "يباع")}>
            <Select value={f.sold_by} onValueChange={(v) => set("sold_by", v as "weight" | "unit")}>
              <SelectTrigger aria-label={tx("Vendu", "يباع")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="weight">{tx("Au poids", "بالوزن")}</SelectItem>
                <SelectItem value="unit">{tx("À l'unité", "بالوحدة")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {creatingCat && (
            <div className="rounded-xl border bg-muted/40 p-3 sm:col-span-2">
              <p className="mb-2 text-sm font-semibold">{tx("Nouvelle catégorie", "صنف جديد")}</p>
              <CategoryEditor
                submitLabel={tx("Créer", "إنشاء")}
                autoFocus
                onSaved={(c) => {
                  set("category_id", String(c.id));
                  setCreatingCat(false);
                }}
                onCancel={() => setCreatingCat(false)}
              />
            </div>
          )}
          {f.sold_by === "unit" && (
            <Field label={tx("Poids d'une unité (g)", "وزن الوحدة (غ)")} className="sm:col-span-2">
              <Input
                inputMode="numeric"
                value={f.unit_grams}
                onChange={(e) => set("unit_grams", e.target.value)}
                placeholder="g"
              />
            </Field>
          )}
          <Field label={tx("Prix détail (DT/kg)", "سعر التفصيل (د.ت/كغ)")}>
            <Input
              inputMode="decimal"
              value={f.retail}
              onChange={(e) => set("retail", e.target.value)}
              placeholder="0,000"
            />
          </Field>
          <Field label={tx("Prix gros (DT/kg)", "سعر الجملة (د.ت/كغ)")}>
            <Input
              inputMode="decimal"
              value={f.wholesale}
              onChange={(e) => set("wholesale", e.target.value)}
              placeholder="0,000"
            />
          </Field>
          <Field label={tx("Coût d'achat (DT/kg)", "كلفة الشراء (د.ت/كغ)")}>
            <Input
              inputMode="decimal"
              value={f.cost}
              onChange={(e) => set("cost", e.target.value)}
              placeholder="0,000"
            />
          </Field>
          <Field label={tx("Stock minimum (kg)", "المخزون الأدنى (كغ)")}>
            <Input
              inputMode="decimal"
              value={f.min_kg}
              onChange={(e) => set("min_kg", e.target.value)}
              placeholder="0"
            />
          </Field>
          {!product && (
            <Field label={tx("Stock d'ouverture (kg)", "المخزون الافتتاحي (كغ)")}>
              <Input
                inputMode="decimal"
                value={f.opening_kg}
                onChange={(e) => set("opening_kg", e.target.value)}
                placeholder="0"
              />
            </Field>
          )}
          <Field label={tx("Date de péremption", "تاريخ انتهاء الصلاحية")}>
            <Input
              type="date"
              value={f.expiry_date}
              onChange={(e) => set("expiry_date", e.target.value)}
            />
          </Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Switch checked={f.active} onCheckedChange={(v) => set("active", v)} />
            {tx("Actif (proposé à la caisse)", "نشط (يظهر في نقطة البيع)")}
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Switch checked={f.pinned} onCheckedChange={(v) => set("pinned", v)} />
            {tx("Épinglé dans les Favoris de la caisse", "مثبت في مفضلة نقطة البيع")}
          </label>
          {product && (
            <p className="text-xs text-muted-foreground sm:col-span-2">
              {tx(
                "Le stock se modifie avec « Mouvement » pour garder l'historique.",
                "يتم تغيير المخزون عبر «حركة» للحفاظ على السجل.",
              )}
            </p>
          )}
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {tx("Annuler", "إلغاء")}
            </Button>
            <Button type="submit" className="bg-spice" disabled={save.isPending || uploading}>
              {tx("Enregistrer", "حفظ")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MovementDialog({ product, onClose }: { product: Product; onClose: () => void }) {
  const { tx, lang } = useI18n();
  const name = (p: Product) => (lang === "ar" && p.name_ar ? p.name_ar : p.name_fr);
  const qc = useQueryClient();
  const record = useRecordMovement();
  const [type, setType] = useState<"in" | "out" | "loss" | "adjustment">("in");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState<"kg" | "g">("kg");
  const [reason, setReason] = useState<LossReason>("damaged");
  const [note, setNote] = useState("");

  const value = parseDecimal(qty);
  const grams = Number.isFinite(value) ? Math.round(unit === "kg" ? value * 1000 : value) : NaN;
  const after = !Number.isFinite(grams)
    ? null
    : type === "in"
      ? product.stock_grams + grams
      : type === "adjustment"
        ? grams
        : product.stock_grams - grams;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(grams) || grams < 0 || (type !== "adjustment" && grams === 0))
      return void toast.error(tx("Quantité invalide.", "كمية غير صالحة."));
    if (after !== null && after < 0)
      return void toast.error(
        tx("Le stock ne peut pas devenir négatif.", "لا يمكن أن يصبح المخزون سالبا."),
      );
    record.mutate(
      {
        productId: product.id,
        type,
        grams,
        ...(type === "loss" ? { reason } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      },
      {
        onSuccess: (m) => {
          onClose();
          // Undo = the opposite movement, so the history keeps both lines.
          const delta = m.grams;
          if (delta === 0) return void toast.success(tx("Mouvement enregistré", "تم تسجيل الحركة"));
          undoToast(
            tx("Mouvement enregistré", "تم تسجيل الحركة"),
            () =>
              void recordMovement({
                productId: product.id,
                type: delta > 0 ? "out" : "in",
                grams: Math.abs(delta),
                note: tx("Annulation du mouvement", "إلغاء الحركة"),
              })
                .then(() => {
                  invalidateAfterStockChange(qc);
                  toast.success(tx("Mouvement annulé", "تم إلغاء الحركة"));
                })
                .catch((err: unknown) => toast.error(errorMessage(err, tx))),
            tx,
            `${name(product)} : ${delta > 0 ? "+" : ""}${fmtWeight(delta)}`,
          );
        },
        onError: (err) => toast.error(errorMessage(err, tx)),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {tx("Mouvement de stock", "حركة مخزون")} ·{" "}
            {lang === "ar" && product.name_ar ? product.name_ar : product.name_fr}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {tx("Stock actuel", "المخزون الحالي")} :{" "}
            <span className="font-medium text-foreground">{fmtWeight(product.stock_grams)}</span>
          </p>
          <Field label={tx("Type", "النوع")}>
            <Select value={type} onValueChange={(v) => setType(v as typeof type)}>
              <SelectTrigger aria-label={tx("Type", "النوع")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="in">{tx("Entrée (réception)", "دخول (استلام)")}</SelectItem>
                <SelectItem value="out">{tx("Sortie", "خروج")}</SelectItem>
                <SelectItem value="loss">{tx("Perte", "خسارة")}</SelectItem>
                <SelectItem value="adjustment">
                  {tx("Ajustement (inventaire)", "تعديل (جرد)")}
                </SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field
            label={
              type === "adjustment"
                ? tx("Stock compté", "المخزون المعدود")
                : tx("Quantité", "الكمية")
            }
          >
            <div className="flex gap-2">
              <Input
                inputMode="decimal"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                autoFocus
              />
              <Select value={unit} onValueChange={(v) => setUnit(v as "kg" | "g")}>
                <SelectTrigger className="w-24">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="kg">kg</SelectItem>
                  <SelectItem value="g">g</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </Field>
          {type === "loss" && (
            <Field label={tx("Raison", "السبب")}>
              <Select value={reason} onValueChange={(v) => setReason(v as LossReason)}>
                <SelectTrigger aria-label={tx("Raison", "السبب")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["damaged", "spilled", "expired"] as const).map((r) => (
                    <SelectItem key={r} value={r}>
                      {reasonLabel(r, tx)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field label={tx("Note (facultatif)", "ملاحظة (اختياري)")}>
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {after !== null && (
            <p className={cn("text-sm", after < 0 && "text-destructive")}>
              {tx("Stock après", "المخزون بعد")} :{" "}
              <span className="font-semibold">{fmtWeight(after)}</span>
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tx("Annuler", "إلغاء")}
            </Button>
            <Button type="submit" className="bg-spice" disabled={record.isPending}>
              {tx("Enregistrer", "حفظ")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  // Link the label to its control (screen readers, click-to-focus) when the child is a plain input.
  const id = useId();
  // Components (Input, Textarea…) receive the id; plain wrappers such as <div> are left alone.
  const el = isValidElement<{ id?: string }>(children)
    ? (children as ReactElement<{ id?: string }>)
    : null;
  const linkable = !!el && typeof el.type !== "string";
  const control = el && linkable && !el.props.id ? cloneElement(el, { id }) : children;
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={linkable ? id : undefined}>{label}</Label>
      {control}
    </div>
  );
}
