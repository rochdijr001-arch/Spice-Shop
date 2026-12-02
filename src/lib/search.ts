// Product search that understands French, Arabic and Tunisian spellings.
//
// "Kammoun", "kamoun", "cumin" and "كمون" should all find the same spice, so the
// search looks at the French name, the Arabic name and the product's aliases, and
// both sides are normalised: case, French accents, Arabic diacritics and letter
// variants, and the digits Tunisians use for Arabic sounds in Latin script
// ("a7mar" = "ahmar", "3assel" = "assel").

const ARABIC_MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g; // tashkeel + tatweel
const LATIN_MARKS = /[̀-ͯ]/g;
const CHAT_DIGITS: Record<string, string> = { "2": "a", "3": "a", "5": "kh", "7": "h", "9": "k" };

export function normalizeSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(LATIN_MARKS, "")
    .replace(ARABIC_MARKS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/œ/g, "oe")
    .replace(/[23579]/g, (d) => CHAT_DIGITS[d] ?? d)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export interface Searchable {
  name_fr: string;
  name_ar: string;
  aliases?: string | null;
}

/** The text a product is searched in: names and aliases, normalised. */
export function searchText(p: Searchable): string {
  return normalizeSearch(`${p.name_fr} ${p.name_ar} ${p.aliases ?? ""}`);
}

/**
 * 0 = no match. Higher = better: a word that starts with the query beats a match in
 * the middle of a word. Every word typed must be found somewhere.
 */
export function matchScore(p: Searchable, query: string): number {
  const words = normalizeSearch(query).split(" ").filter(Boolean);
  if (words.length === 0) return 1;
  const hay = searchText(p);
  const hayWords = hay.split(" ");
  let score = 0;
  for (const w of words) {
    if (!hay.includes(w)) return 0;
    score += hayWords.some((h) => h.startsWith(w)) ? 2 : 1;
  }
  return score;
}

/** Products matching the query, best matches first (stable for equal scores). */
export function searchProducts<T extends Searchable>(items: T[], query: string): T[] {
  if (!normalizeSearch(query)) return items;
  return items
    .map((p, i) => ({ p, i, s: matchScore(p, query) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.p);
}
