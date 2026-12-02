import { describe, expect, it } from "vitest";
import {
  mapHeaders,
  parseCsv,
  TEMPLATE_EXAMPLES,
  TEMPLATE_HEADERS,
  validateImport,
} from "@/lib/import";
import {
  averageBasket,
  creditReminderText,
  dailySummaryText,
  expectedCash,
  purchaseOrderText,
  suggestOrderGrams,
  sumDenominations,
} from "@/lib/reports";
import { normalizePhone, whatsappLink } from "@/lib/whatsapp";

const fr = (f: string) => f;

describe("WhatsApp links", () => {
  it("adds the Tunisian country code to 8-digit numbers", () => {
    expect(normalizePhone("22 123 456")).toBe("21622123456");
    expect(normalizePhone("+216 22 123 456")).toBe("21622123456");
    expect(normalizePhone("00216 22123456")).toBe("21622123456");
    expect(normalizePhone("")).toBe("");
    expect(normalizePhone("123")).toBe("");
  });
  it("builds a wa.me link with the text encoded", () => {
    expect(whatsappLink("22123456", "Bonjour & merci")).toBe(
      "https://wa.me/21622123456?text=Bonjour%20%26%20merci",
    );
    expect(whatsappLink(null, "x")).toBe("https://wa.me/?text=x");
  });
});

describe("bon de commande", () => {
  it("suggests enough to reach twice the minimum, rounded up to 500 g", () => {
    expect(suggestOrderGrams(1500, 2000)).toBe(2500);
    expect(suggestOrderGrams(2400, 3000)).toBe(4000);
    expect(suggestOrderGrams(0, 1000)).toBe(2000);
    expect(suggestOrderGrams(5000, 2000)).toBe(0);
    expect(suggestOrderGrams(100, 0)).toBe(0);
  });
  it("writes a readable order message", () => {
    const t = purchaseOrderText(
      "Épices Sidi Bou",
      "02/12/2026",
      [
        { name: "Kammoun", grams: 2500 },
        { name: "Sanouj", grams: 0 },
      ],
      fr,
    );
    expect(t).toContain("Bon de commande — Épices Sidi Bou");
    expect(t).toContain("• Kammoun : 2,5 kg");
    expect(t).not.toContain("Sanouj");
    expect(t).toContain("1 article(s)");
  });
});

describe("crédit et caisse", () => {
  it("writes a polite credit reminder with the DT amount", () => {
    expect(creditReminderText("Hédi", 35.5, "Épices", fr)).toContain("35,500 DT");
  });
  it("counts Tunisian notes and coins", () => {
    expect(sumDenominations({ 50: 2, 20: 1, 5: 3, 0.5: 3, 0.1: 2 })).toBe(136.7);
    expect(sumDenominations({})).toBe(0);
  });
  it("computes expected cash", () => {
    expect(
      expectedCash({ openingFloat: 50, cashSales: 320.75, cashPayments: 20, cashOut: 15.5 }),
    ).toBe(375.25);
  });
});

describe("résumé du jour", () => {
  it("includes revenue, profit, orders and low stock", () => {
    const t = dailySummaryText(
      {
        dayLabel: "mercredi 2 décembre",
        shop: "Épices",
        revenue: 250,
        grossProfit: 100,
        orders: 10,
        expenses: 0,
        byPayment: { cash: 200, card: 50, credit: 0 },
        top: [{ name: "Kammoun", grams: 1250, revenue: 56.25 }],
        lowStock: [{ name: "Sanouj", stockG: 1500, minG: 2000 }],
      },
      fr,
    );
    expect(t).toContain("Chiffre d'affaires : 250,000 DT");
    expect(t).toContain("Marge brute : 100,000 DT");
    expect(t).toContain("Commandes : 10 (panier moyen 25,000 DT)");
    expect(t).toContain("• Kammoun : 1,25 kg (56,250 DT)");
    expect(t).toContain("• Sanouj : stock 1,5 kg, minimum 2 kg");
    expect(averageBasket(0, 0)).toBe(0);
  });
  it("hides profit for a cashier", () => {
    const t = dailySummaryText(
      {
        dayLabel: "d",
        shop: "s",
        revenue: 1,
        grossProfit: null,
        orders: 1,
        expenses: 0,
        byPayment: { cash: 1, card: 0, credit: 0 },
        top: [],
        lowStock: [],
      },
      fr,
    );
    expect(t).not.toContain("Marge");
    expect(t).toContain("aucune alerte");
  });
});

describe("import produits", () => {
  const header = Object.values(TEMPLATE_HEADERS);
  it("recognises the template titles and common variants", () => {
    const m = mapHeaders(header);
    expect(m.name_fr).toBe(0);
    expect(m.name_ar).toBe(1);
    expect(m.retail).toBe(6);
    expect(m.min_kg).toBe(10);
    expect(m.stock_kg).toBe(9);
    expect(mapHeaders(["Produit", "Prix", "Stock"])).toEqual({
      name_fr: 0,
      retail: 1,
      stock_kg: 2,
    });
  });
  it("parses French CSV with ; and quotes", () => {
    expect(parseCsv('Nom;Prix\r\n"Cumin; moulu";45,5\r\nCurcuma;22\r\n')).toEqual([
      ["Nom", "Prix"],
      ["Cumin; moulu", "45,5"],
      ["Curcuma", "22"],
    ]);
  });
  it("validates the template rows: new products, new category", () => {
    const res = validateImport(
      [header, ...TEMPLATE_EXAMPLES],
      [],
      [{ id: 1, name_fr: "Graines", name_ar: "بذور" }],
      fr,
    );
    expect(res.rows.map((r) => r.status)).toEqual(["new", "new"]);
    expect(res.rows[0]).toMatchObject({
      categoryId: 1,
      retail: 45,
      wholesale: 38,
      stockGrams: 6000,
      minGrams: 5000,
      expiry: "2027-06-30",
    });
    expect(res.rows[1]).toMatchObject({ sold_by: "unit", unit_grams: 200, newCategory: true });
    expect(res.newCategories).toEqual(["Piments"]);
  });
  it("flags errors and marks existing products as updates", () => {
    const res = validateImport(
      [
        ["Nom", "Prix détail", "Stock (kg)", "Péremption", "Vendu"],
        ["Cumin", "45", "8", "31/12/2027", "poids"],
        ["", "20", "", "", ""],
        ["Curcuma", "abc", "", "", ""],
        ["Cumin", "40", "", "", ""],
        ["Sachet", "30", "", "2027-13-45x", "unité"],
        [null, null, null, null, null],
      ],
      [{ id: "p1", name_fr: "cumin", stock_grams: 6200 }],
      [],
      fr,
    );
    const [cumin, noName, badPrice, dup, sachet] = res.rows;
    expect(res.rows).toHaveLength(5);
    expect(cumin).toMatchObject({
      status: "update",
      existingId: "p1",
      stockGrams: 8000,
      expiry: "2027-12-31",
    });
    expect(cumin?.notes[0]).toContain("6,2 kg → 8 kg");
    expect(noName?.errors).toContain("Nom en français manquant");
    expect(badPrice?.status).toBe("error");
    expect(dup?.errors).toContain("Nom en double dans le fichier");
    expect(sachet?.errors).toEqual(
      expect.arrayContaining([
        "Poids d'une unité (g) manquant",
        "Date de péremption invalide (AAAA-MM-JJ)",
      ]),
    );
  });
  it("reports missing required columns", () => {
    expect(validateImport([["Nom", "Stock"]], [], [], fr).missingColumns).toEqual(["retail"]);
  });
});
