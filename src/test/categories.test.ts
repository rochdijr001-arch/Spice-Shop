import { describe, expect, it } from "vitest";
import { catLabel, countByCategory, validateCategoryName } from "@/lib/categories";

const existing = [
  { id: 1, name_fr: "Poudres", name_ar: "مساحيق" },
  { id: 2, name_fr: "Écorces", name_ar: "" },
];

describe("category name validation", () => {
  it("requires a French name", () => {
    expect(validateCategoryName({ name_fr: "   ", name_ar: "x" }, existing)).toBe("required");
  });
  it("rejects duplicates ignoring case and spaces", () => {
    expect(validateCategoryName({ name_fr: " POUDRES ", name_ar: "" }, existing)).toBe(
      "duplicate_fr",
    );
    expect(validateCategoryName({ name_fr: "écorces", name_ar: "" }, existing)).toBe(
      "duplicate_fr",
    );
    expect(validateCategoryName({ name_fr: "Herbes", name_ar: "مساحيق" }, existing)).toBe(
      "duplicate_ar",
    );
  });
  it("allows several categories without an Arabic name", () => {
    expect(validateCategoryName({ name_fr: "Herbes", name_ar: "" }, existing)).toBeNull();
  });
  it("renaming a category to itself (or another case) is allowed", () => {
    expect(validateCategoryName({ name_fr: "poudres", name_ar: "مساحيق" }, existing, 1)).toBeNull();
    expect(validateCategoryName({ name_fr: "Écorces", name_ar: "" }, existing, 1)).toBe(
      "duplicate_fr",
    );
  });
});

describe("category display", () => {
  it("falls back to French when there is no Arabic name", () => {
    expect(catLabel(existing[0]!, "ar")).toBe("مساحيق");
    expect(catLabel(existing[1]!, "ar")).toBe("Écorces");
    expect(catLabel(existing[0]!, "fr")).toBe("Poudres");
  });
  it("counts products per category, ignoring uncategorised ones", () => {
    const m = countByCategory([
      { category_id: 1 },
      { category_id: 1 },
      { category_id: null },
      { category_id: 2 },
    ]);
    expect([...m]).toEqual([
      [1, 2],
      [2, 1],
    ]);
  });
});
