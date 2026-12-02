// Product import from Excel (.xlsx) or CSV: column matching, checks and a preview
// before anything is saved. Pure functions: reading the file and saving live elsewhere.
import { fmtWeight, parseDecimal } from "./format";

export type Cell = string | number | boolean | Date | null | undefined;

export type ImportField =
  | "name_fr"
  | "name_ar"
  | "aliases"
  | "category"
  | "sold_by"
  | "unit_grams"
  | "retail"
  | "wholesale"
  | "cost"
  | "stock_kg"
  | "min_kg"
  | "expiry";

/** Column titles of the downloadable template, in order. */
export const TEMPLATE_HEADERS: Record<ImportField, string> = {
  name_fr: "Nom (français)*",
  name_ar: "Nom (arabe)",
  aliases: "Autres noms",
  category: "Catégorie",
  sold_by: "Vendu (poids/unité)",
  unit_grams: "Poids d'une unité (g)",
  retail: "Prix détail (DT/kg)*",
  wholesale: "Prix gros (DT/kg)",
  cost: "Coût d'achat (DT/kg)",
  stock_kg: "Stock (kg)",
  min_kg: "Stock minimum (kg)",
  expiry: "Péremption (AAAA-MM-JJ)",
};

export const TEMPLATE_EXAMPLES: Cell[][] = [
  [
    "Kammoun — cumin",
    "كمون",
    "kammoun, cumin, كمون",
    "Graines",
    "poids",
    null,
    45,
    38,
    28,
    6,
    5,
    "2027-06-30",
  ],
  [
    "Harissa sachet 200 g",
    "هريسة",
    "harissa, hrissa",
    "Piments",
    "unité",
    200,
    30,
    25,
    16,
    4,
    1,
    null,
  ],
];

const normHeader = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9؀-ۿ]/g, "");

// Checked in order: the first pattern that matches a column title wins.
const HEADER_PATTERNS: [ImportField, RegExp][] = [
  ["name_ar", /^(nomar|nomarabe|arabe|namear|الاسمبالعربية|بالعربية)/],
  ["name_fr", /^(nomfr|nomfrancais|nom|produit|name|الاسم)/],
  ["aliases", /^(autresnoms|alias|اسماءاخرى)/],
  ["category", /^(categorie|category|الصنف)/],
  ["sold_by", /^(vendu|vente|soldby)/],
  ["unit_grams", /^(poidsduneunite|poidsunite|poidsunitaire|unitgrams)/],
  ["retail", /^(prixdetail|prixdevente|prix$|prixkg|retail)/],
  ["wholesale", /^(prixgros|prixdegros|wholesale)/],
  ["cost", /^(cout|prixachat|prixdachat|cost)/],
  ["min_kg", /^(stockmin|minimum|min)/],
  ["stock_kg", /^(stock|quantite)/],
  ["expiry", /^(peremption|dateperemption|datedeperemption|expiry|expiration|dlc)/],
];

/** Column index of each known field, from the title row. */
export function mapHeaders(header: Cell[]): Partial<Record<ImportField, number>> {
  const map: Partial<Record<ImportField, number>> = {};
  header.forEach((h, i) => {
    const n = normHeader(String(h ?? ""));
    if (!n) return;
    const hit = HEADER_PATTERNS.find(([f, re]) => map[f] === undefined && re.test(n));
    if (hit) map[hit[0]] = i;
  });
  return map;
}

/** Splits CSV text: "," or ";" (French Excel) separators, quoted values, CRLF. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const sep =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export interface ExistingProduct {
  id: string;
  name_fr: string;
  stock_grams: number;
}
export interface ExistingCategory {
  id: number;
  name_fr: string;
  name_ar: string;
}

export interface ImportRow {
  /** Line number in the file (title row = 1). */
  line: number;
  status: "new" | "update" | "error";
  errors: string[];
  /** Notes shown in the preview (not errors). */
  notes: string[];
  existingId: string | null;
  name_fr: string;
  name_ar: string;
  aliases: string;
  categoryName: string;
  categoryId: number | null;
  newCategory: boolean;
  sold_by: "weight" | "unit";
  unit_grams: number | null;
  retail: number;
  wholesale: number;
  cost: number;
  /** Stock to set, in grams (null = not given). */
  stockGrams: number | null;
  minGrams: number;
  expiry: string | null;
}

type Tx = (fr: string, ar: string) => string;

const text = (c: Cell) => (c instanceof Date ? "" : String(c ?? "").trim());

function num(c: Cell): number | null {
  if (c === null || c === undefined || c === "") return null;
  if (typeof c === "number") return c;
  const n = parseDecimal(String(c).replace(/dt|kg|g$/gi, ""));
  return Number.isFinite(n) ? n : NaN;
}

function day(c: Cell): string | null | "invalid" {
  if (c === null || c === undefined || c === "") return null;
  if (c instanceof Date)
    return Number.isNaN(c.getTime()) ? "invalid" : c.toISOString().slice(0, 10);
  const s = String(c).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s); // 31/12/2027
  if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  return "invalid";
}

/**
 * Checks every line of the sheet (first line = titles) against the shop's data.
 * Products with the same French name are updated; others are created.
 */
export function validateImport(
  sheet: Cell[][],
  existing: ExistingProduct[],
  categories: ExistingCategory[],
  tx: Tx,
): { rows: ImportRow[]; missingColumns: ImportField[]; newCategories: string[] } {
  const [header = [], ...body] = sheet;
  const cols = mapHeaders(header);
  const missingColumns = (["name_fr", "retail"] as const).filter((f) => cols[f] === undefined);
  if (missingColumns.length)
    return { rows: [], missingColumns: [...missingColumns], newCategories: [] };

  const lower = (s: string) => s.trim().toLocaleLowerCase("fr");
  const byName = new Map(existing.map((p) => [lower(p.name_fr), p]));
  const catByName = new Map<string, number>();
  for (const c of categories) {
    catByName.set(lower(c.name_fr), c.id);
    if (c.name_ar.trim()) catByName.set(lower(c.name_ar), c.id);
  }
  const seen = new Set<string>();
  const newCategories = new Map<string, string>();
  const rows: ImportRow[] = [];
  const get = (r: Cell[], f: ImportField) => (cols[f] === undefined ? null : r[cols[f]]);

  body.forEach((r, i) => {
    if (r.every((c) => text(c) === "" && !(c instanceof Date) && typeof c !== "number")) return;
    const errors: string[] = [];
    const notes: string[] = [];
    const name_fr = text(get(r, "name_fr"));
    if (!name_fr) errors.push(tx("Nom en français manquant", "الاسم بالفرنسية ناقص"));
    const key = lower(name_fr);
    if (name_fr && seen.has(key))
      errors.push(tx("Nom en double dans le fichier", "اسم مكرر في الملف"));
    seen.add(key);

    const numbers = {
      retail: num(get(r, "retail")),
      wholesale: num(get(r, "wholesale")),
      cost: num(get(r, "cost")),
      stock: num(get(r, "stock_kg")),
      min: num(get(r, "min_kg")),
      unit: num(get(r, "unit_grams")),
    };
    for (const [k, v] of Object.entries(numbers))
      if (v !== null && (Number.isNaN(v) || v < 0))
        errors.push(
          tx(
            `Nombre invalide (${TEMPLATE_HEADERS[fieldOf(k)]})`,
            `رقم غير صالح (${TEMPLATE_HEADERS[fieldOf(k)]})`,
          ),
        );
    if (!(numbers.retail && numbers.retail > 0))
      errors.push(tx("Prix détail manquant", "سعر التفصيل ناقص"));

    const soldRaw = normHeader(text(get(r, "sold_by")));
    const sold_by: "weight" | "unit" = /^(unit|piece|sachet|pot|وحد)/.test(soldRaw)
      ? "unit"
      : "weight";
    if (soldRaw && sold_by === "weight" && !/^(poids|kg|weight|vrac|وزن)/.test(soldRaw))
      errors.push(tx("« Vendu » doit être poids ou unité", "«يباع» يجب أن يكون وزن أو وحدة"));
    if (sold_by === "unit" && !(numbers.unit && numbers.unit > 0))
      errors.push(tx("Poids d'une unité (g) manquant", "وزن الوحدة ناقص"));

    const expiry = day(get(r, "expiry"));
    if (expiry === "invalid")
      errors.push(tx("Date de péremption invalide (AAAA-MM-JJ)", "تاريخ صلاحية غير صالح"));

    const categoryName = text(get(r, "category"));
    let categoryId: number | null = null;
    let newCategory = false;
    if (categoryName) {
      categoryId = catByName.get(lower(categoryName)) ?? null;
      if (categoryId === null) {
        newCategory = true;
        newCategories.set(lower(categoryName), categoryName);
      }
    }

    const match = name_fr ? byName.get(key) : undefined;
    const stockGrams =
      numbers.stock === null || Number.isNaN(numbers.stock)
        ? null
        : Math.round(numbers.stock * 1000);
    if (match && stockGrams !== null && stockGrams !== match.stock_grams)
      notes.push(
        tx(
          `Stock ajusté : ${fmtWeight(match.stock_grams)} → ${fmtWeight(stockGrams)}`,
          `تعديل المخزون: ${fmtWeight(match.stock_grams)} ← ${fmtWeight(stockGrams)}`,
        ),
      );
    if (newCategory)
      notes.push(tx(`Nouvelle catégorie « ${categoryName} »`, `صنف جديد «${categoryName}»`));

    const retail = numbers.retail && numbers.retail > 0 ? numbers.retail : 0;
    rows.push({
      line: i + 2,
      status: errors.length ? "error" : match ? "update" : "new",
      errors,
      notes,
      existingId: match?.id ?? null,
      name_fr,
      name_ar: text(get(r, "name_ar")),
      aliases: text(get(r, "aliases")),
      categoryName,
      categoryId,
      newCategory,
      sold_by,
      unit_grams: sold_by === "unit" ? Math.round(numbers.unit ?? 0) : null,
      retail,
      wholesale: numbers.wholesale && numbers.wholesale > 0 ? numbers.wholesale : retail,
      cost: numbers.cost && numbers.cost > 0 ? numbers.cost : 0,
      stockGrams,
      minGrams: Math.round((numbers.min && numbers.min > 0 ? numbers.min : 0) * 1000),
      expiry: expiry === "invalid" ? null : expiry,
    });
  });
  return { rows, missingColumns: [], newCategories: [...newCategories.values()] };
}

function fieldOf(k: string): ImportField {
  return k === "stock"
    ? "stock_kg"
    : k === "min"
      ? "min_kg"
      : k === "unit"
        ? "unit_grams"
        : (k as ImportField);
}
