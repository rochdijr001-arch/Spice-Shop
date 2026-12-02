import { describe, expect, it } from "vitest";
import { matchScore, normalizeSearch, searchProducts } from "@/lib/search";

const cumin = { name_fr: "Kammoun — cumin", name_ar: "كمون", aliases: "kamoun, cumin, كمون" };
const piment = {
  name_fr: "Felfel a7mar — piment rouge moulu",
  name_ar: "فلفل أحمر مرحي",
  aliases: "ahmar, paprika",
};
const cannelle = { name_fr: "Cannelle", name_ar: "قرفة", aliases: "karfa" };
const all = [piment, cannelle, cumin];

describe("normalizeSearch", () => {
  it("ignores case and French accents", () => {
    expect(normalizeSearch("Épices CRÈME")).toBe("epices creme");
  });
  it("unifies Arabic letter variants and removes diacritics", () => {
    expect(normalizeSearch("أَحْمَر")).toBe(normalizeSearch("احمر"));
    expect(normalizeSearch("قرفة")).toBe(normalizeSearch("قرفه"));
  });
  it("reads Tunisian chat digits as letters", () => {
    expect(normalizeSearch("a7mar")).toBe("ahmar");
    expect(normalizeSearch("k7al")).toBe("khal");
  });
});

describe("searchProducts", () => {
  it("finds a product by French, Arabic, Tunisian name or alias", () => {
    expect(searchProducts(all, "cumin")).toEqual([cumin]);
    expect(searchProducts(all, "kamoun")).toEqual([cumin]);
    expect(searchProducts(all, "كمون")).toEqual([cumin]);
    expect(searchProducts(all, "karfa")).toEqual([cannelle]);
    expect(searchProducts(all, "قرفه")).toEqual([cannelle]);
  });
  it("matches a7mar and ahmar alike, and Arabic with hamza", () => {
    expect(searchProducts(all, "ahmar")).toEqual([piment]);
    expect(searchProducts(all, "a7mar")).toEqual([piment]);
    expect(searchProducts(all, "احمر")).toEqual([piment]);
  });
  it("needs every typed word", () => {
    expect(searchProducts(all, "piment rouge")).toEqual([piment]);
    expect(searchProducts(all, "piment bleu")).toEqual([]);
  });
  it("returns everything for an empty query", () => {
    expect(searchProducts(all, "  ")).toEqual(all);
  });
  it("ranks word starts before matches inside a word", () => {
    const anis = { name_fr: "Anis vert", name_ar: "", aliases: "" };
    const cannelleAnis = { name_fr: "Cannelle", name_ar: "", aliases: "" };
    expect(matchScore(anis, "an")).toBeGreaterThan(matchScore(cannelleAnis, "an"));
    expect(searchProducts([cannelleAnis, anis], "an")).toEqual([anis, cannelleAnis]);
  });
});
