// Till input devices: the place where a connected scale or a barcode reader will plug in.
//
// Nothing is connected today. A future driver only has to call `emitPosInput(...)`:
//   * scale (Web Serial / USB):   emitPosInput({ kind: "weight", grams: 250, stable: true })
//   * barcode reader (keyboard):  emitPosInput({ kind: "barcode", code: "6191234567890" })
// The till (src/routes/sales.tsx) already listens: a stable weight fills the weight of the
// selected product, a barcode selects the product whose aliases contain that code (so codes
// can be added today in the product's "Autres noms" field).

export type PosInput =
  { kind: "weight"; grams: number; stable: boolean } | { kind: "barcode"; code: string };

type Listener = (input: PosInput) => void;
const listeners = new Set<Listener>();

export function emitPosInput(input: PosInput): void {
  for (const l of listeners) l(input);
}

/** Subscribes to device inputs; returns the unsubscribe function. */
export function onPosInput(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Product whose aliases contain this barcode as a whole word, if any. */
export function findByBarcode<T extends { aliases: string }>(
  products: T[],
  code: string,
): T | undefined {
  const c = code.trim();
  if (!c) return undefined;
  return products.find((p) =>
    p.aliases
      .split(/[\s,;]+/)
      .map((a) => a.trim())
      .includes(c),
  );
}
