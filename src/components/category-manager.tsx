import { Check, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { QueryState } from "@/components/common";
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
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  errorMessage,
  useCategories,
  useDeleteCategory,
  useProducts,
  useSaveCategory,
  type Category,
} from "@/lib/api";
import {
  categoryErrorText,
  countByCategory,
  validateCategoryName,
  type CategoryNameError,
} from "@/lib/categories";
import { useI18n } from "@/lib/i18n";
import { undoToast } from "@/lib/undo";

/**
 * Name fields + save button for a category. Not a <form>: it is also used inside the
 * product form, so Enter is handled here instead of submitting the product.
 */
export function CategoryEditor({
  initial,
  editingId,
  submitLabel,
  onSaved,
  onCancel,
  autoFocus,
}: {
  initial?: { name_fr: string; name_ar: string };
  editingId?: number;
  submitLabel: string;
  onSaved: (c: Category) => void;
  onCancel?: () => void;
  autoFocus?: boolean;
}) {
  const { tx } = useI18n();
  const categories = useCategories();
  const save = useSaveCategory();
  const [fr, setFr] = useState(initial?.name_fr ?? "");
  const [ar, setAr] = useState(initial?.name_ar ?? "");
  const [error, setError] = useState<string | null>(null);
  const idPrefix = `cat-${editingId ?? "new"}`;

  const submit = () => {
    const v: CategoryNameError = validateCategoryName(
      { name_fr: fr, name_ar: ar },
      categories.data ?? [],
      editingId,
    );
    if (v) return setError(categoryErrorText(v, tx));
    setError(null);
    save.mutate(
      { ...(editingId ? { id: editingId } : {}), name_fr: fr, name_ar: ar },
      {
        onSuccess: (c) => {
          toast.success(
            editingId
              ? tx("Catégorie renommée", "تم تغيير اسم الصنف")
              : tx("Catégorie créée", "تم إنشاء الصنف"),
          );
          if (!editingId) {
            setFr("");
            setAr("");
          }
          onSaved(c);
        },
        onError: (err) => setError(errorMessage(err, tx)),
      },
    );
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    } else if (e.key === "Escape" && onCancel) {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    }
  };

  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-fr`}>{tx("Nom (français)", "الاسم (فرنسية)")}</Label>
          <Input
            id={`${idPrefix}-fr`}
            value={fr}
            onChange={(e) => {
              setFr(e.target.value);
              setError(null);
            }}
            onKeyDown={onKey}
            autoFocus={autoFocus}
            aria-invalid={!!error}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-ar`}>{tx("Nom (arabe)", "الاسم (عربية)")}</Label>
          <Input
            id={`${idPrefix}-ar`}
            value={ar}
            onChange={(e) => {
              setAr(e.target.value);
              setError(null);
            }}
            onKeyDown={onKey}
            dir="rtl"
          />
        </div>
        <div className="flex gap-1">
          <Button type="button" onClick={submit} disabled={save.isPending}>
            {save.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : editingId ? (
              <Check className="size-4" />
            ) : (
              <Plus className="size-4" />
            )}
            {submitLabel}
          </Button>
          {onCancel && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onCancel}
              aria-label={tx("Annuler", "إلغاء")}
            >
              <X className="size-4" />
            </Button>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Owner-only dialog: list categories with product counts, create, rename, delete. */
export function CategoriesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tx } = useI18n();
  const categories = useCategories();
  const products = useProducts();
  const del = useDeleteCategory();
  const restore = useSaveCategory();
  const [editing, setEditing] = useState<number | null>(null);
  const [toDelete, setToDelete] = useState<Category | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const counts = countByCategory(products.data ?? []);
  const deleteCount = toDelete ? (counts.get(toDelete.id) ?? 0) : 0;

  const confirmDelete = () => {
    if (!toDelete) return;
    const { name_fr, name_ar } = toDelete;
    del.mutate(toDelete.id, {
      // Only empty categories can be deleted, so undo = create it again with the same names.
      onSuccess: () =>
        undoToast(
          tx("Catégorie supprimée", "تم حذف الصنف"),
          () =>
            restore.mutate(
              { name_fr, name_ar },
              {
                onSuccess: () => toast.success(tx("Catégorie rétablie", "تمت استعادة الصنف")),
                onError: (err) => toast.error(errorMessage(err, tx)),
              },
            ),
          tx,
        ),
      onError: (err) => toast.error(errorMessage(err, tx)),
      onSettled: () => setToDelete(null),
    });
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent ref={contentRef} className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{tx("Catégories", "الأصناف")}</DialogTitle>
          </DialogHeader>
          <section
            aria-label={tx("Nouvelle catégorie", "صنف جديد")}
            className="rounded-xl border p-3"
          >
            <h3 className="mb-2 text-sm font-semibold">{tx("Nouvelle catégorie", "صنف جديد")}</h3>
            <CategoryEditor submitLabel={tx("Ajouter", "أضف")} onSaved={() => undefined} />
          </section>
          <QueryState query={categories}>
            {categories.data?.length === 0 ? (
              <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                {tx("Aucune catégorie", "لا توجد أصناف")}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{tx("Nom (français)", "الاسم (فرنسية)")}</TableHead>
                      <TableHead>{tx("Nom (arabe)", "الاسم (عربية)")}</TableHead>
                      <TableHead className="text-end">{tx("Produits", "المنتجات")}</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {categories.data?.map((c) =>
                      editing === c.id ? (
                        <TableRow key={c.id}>
                          <TableCell colSpan={4}>
                            <CategoryEditor
                              initial={c}
                              editingId={c.id}
                              submitLabel={tx("Enregistrer", "حفظ")}
                              onSaved={() => setEditing(null)}
                              onCancel={() => setEditing(null)}
                              autoFocus
                            />
                          </TableCell>
                        </TableRow>
                      ) : (
                        <TableRow key={c.id} data-testid="category-row">
                          <TableCell className="font-medium">{c.name_fr}</TableCell>
                          <TableCell dir="rtl" className="text-start">
                            {c.name_ar || <span className="text-muted-foreground">—</span>}
                          </TableCell>
                          <TableCell className="text-end">
                            {products.data ? (counts.get(c.id) ?? 0) : "…"}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-end">
                            {/* Icon-only on phones so the row fits; the name stays for screen readers. */}
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setEditing(c.id)}
                              aria-label={tx("Renommer", "تغيير الاسم")}
                              title={tx("Renommer", "تغيير الاسم")}
                            >
                              <Pencil className="size-3" />
                              <span className="hidden sm:inline">
                                {tx("Renommer", "تغيير الاسم")}
                              </span>
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive"
                              onClick={() => setToDelete(c)}
                              aria-label={tx("Supprimer", "حذف")}
                              title={tx("Supprimer", "حذف")}
                            >
                              <Trash2 className="size-3" />
                              <span className="hidden sm:inline">{tx("Supprimer", "حذف")}</span>
                            </Button>
                          </TableCell>
                        </TableRow>
                      ),
                    )}
                  </TableBody>
                </Table>
              </div>
            )}
          </QueryState>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && !del.isPending && setToDelete(null)}
      >
        <AlertDialogContent
          // The clicked Delete button may be gone (row deleted): keep focus inside the list dialog
          // so keyboard users (Escape, Tab) are not stranded on <body>.
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            contentRef.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleteCount > 0
                ? tx("Suppression impossible", "لا يمكن الحذف")
                : tx("Supprimer la catégorie ?", "حذف الصنف؟")}{" "}
              « {toDelete?.name_fr} »
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteCount > 0
                ? tx(
                    `Déplacez d'abord les produits : cette catégorie contient encore ${deleteCount} produit(s). Modifiez-les dans la page Stock pour choisir une autre catégorie.`,
                    `انقل المنتجات أولا: هذا الصنف يحتوي على ${deleteCount} منتج. عدلها في صفحة المخزون لاختيار صنف آخر.`,
                  )
                : tx("La catégorie sera supprimée définitivement.", "سيتم حذف الصنف نهائيا.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {deleteCount > 0 ? (
              <AlertDialogCancel>{tx("Compris", "فهمت")}</AlertDialogCancel>
            ) : (
              <>
                <AlertDialogCancel disabled={del.isPending}>
                  {tx("Annuler", "إلغاء")}
                </AlertDialogCancel>
                <AlertDialogAction
                  disabled={del.isPending}
                  onClick={(e) => {
                    e.preventDefault();
                    confirmDelete();
                  }}
                >
                  {tx("Supprimer", "حذف")}
                </AlertDialogAction>
              </>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
