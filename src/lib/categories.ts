// Category name rules, mirrored from database/003_categories.sql (the database enforces them too).

export interface CategoryName {
  id: number;
  name_fr: string;
  name_ar: string;
}

export type CategoryNameError = "required" | "duplicate_fr" | "duplicate_ar" | null;

const norm = (s: string) => s.trim().toLocaleLowerCase("fr");

/** Validates a new or renamed category against the existing ones (`excludeId` = the one being renamed). */
export function validateCategoryName(
  input: { name_fr: string; name_ar: string },
  existing: CategoryName[],
  excludeId?: number,
): CategoryNameError {
  const fr = norm(input.name_fr);
  const ar = norm(input.name_ar);
  if (!fr) return "required";
  const others = existing.filter((c) => c.id !== excludeId);
  if (others.some((c) => norm(c.name_fr) === fr)) return "duplicate_fr";
  if (ar && others.some((c) => norm(c.name_ar) === ar)) return "duplicate_ar";
  return null;
}

export function categoryErrorText(
  e: Exclude<CategoryNameError, null>,
  tx: (fr: string, ar: string) => string,
): string {
  if (e === "required") return tx("Le nom en français est obligatoire.", "الاسم بالفرنسية إجباري.");
  if (e === "duplicate_fr") return tx("Une catégorie porte déjà ce nom.", "يوجد صنف بهذا الاسم.");
  return tx("Ce nom arabe est déjà utilisé.", "هذا الاسم العربي مستعمل.");
}

/** Display name in the current language, falling back to French when there is no Arabic name. */
export function catLabel(c: { name_fr: string; name_ar: string }, lang: "fr" | "ar"): string {
  return lang === "ar" && c.name_ar.trim() ? c.name_ar : c.name_fr;
}

/** Number of products (active or not) per category id. */
export function countByCategory(products: { category_id: number | null }[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const p of products)
    if (p.category_id !== null) m.set(p.category_id, (m.get(p.category_id) ?? 0) + 1);
  return m;
}
