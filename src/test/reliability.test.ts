import { afterEach, describe, expect, it, vi } from "vitest";
import { emitPosInput, findByBarcode, onPosInput } from "@/lib/devices";
import { cachedRead, isNetworkError, readCache, writeCache } from "@/lib/offline";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("isNetworkError", () => {
  it("recognises a dropped connection", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    expect(
      isNetworkError({ message: "TypeError: NetworkError when attempting to fetch resource." }),
    ).toBe(true);
    expect(isNetworkError({ message: "Load failed" })).toBe(true);
  });

  it("does not mistake a database refusal for a network error", () => {
    expect(isNetworkError({ message: "INSUFFICIENT_STOCK: Cumin", code: "P0001" })).toBe(false);
    expect(isNetworkError({ message: "permission denied", code: "42501" })).toBe(false);
  });

  it("treats the browser being offline as a network error", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    expect(isNetworkError({ message: "anything" })).toBe(true);
  });
});

describe("cachedRead", () => {
  it("keeps a copy of a successful read", async () => {
    expect(await cachedRead("t", async () => [1, 2])).toEqual([1, 2]);
    expect(readCache("t")).toEqual([1, 2]);
  });

  it("returns the copy when the network is down", async () => {
    writeCache("t", ["copie"]);
    const res = await cachedRead("t", () => Promise.reject(new TypeError("Failed to fetch")));
    expect(res).toEqual(["copie"]);
  });

  it("still reports real errors, even with a copy", async () => {
    writeCache("t", ["copie"]);
    await expect(
      cachedRead("t", () => Promise.reject({ message: "permission denied", code: "42501" })),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("reports the network error when there is no copy yet", async () => {
    await expect(
      cachedRead("vide", () => Promise.reject(new TypeError("Failed to fetch"))),
    ).rejects.toThrow("Failed to fetch");
  });
});

describe("devices (scale / barcode, for later)", () => {
  const products = [
    { id: "a", aliases: "kammoun, cumin, 6191234567890" },
    { id: "b", aliases: "felfel 6190000000001" },
  ];

  it("finds a product by a barcode written in its aliases", () => {
    expect(findByBarcode(products, "6191234567890")?.id).toBe("a");
    expect(findByBarcode(products, " 6190000000001 ")?.id).toBe("b");
  });

  it("only matches whole codes", () => {
    expect(findByBarcode(products, "619123")).toBeUndefined();
    expect(findByBarcode(products, "")).toBeUndefined();
  });

  it("delivers inputs to listeners until they unsubscribe", () => {
    const seen: unknown[] = [];
    const off = onPosInput((i) => seen.push(i));
    emitPosInput({ kind: "weight", grams: 250, stable: true });
    off();
    emitPosInput({ kind: "barcode", code: "x" });
    expect(seen).toEqual([{ kind: "weight", grams: 250, stable: true }]);
  });
});
