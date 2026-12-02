// "Répéter la dernière vente": the last cart of this user, kept on this device.
import type { PriceType } from "./api";

export interface LastSale {
  priceType: PriceType;
  /** Grams for weight products, units for unit products. */
  items: { product_id: string; qty: number }[];
}

const key = (userId: string) => `spice-last-sale:${userId}`;

export function loadLastSale(userId: string): LastSale | null {
  try {
    const raw = localStorage.getItem(key(userId));
    const v = raw ? (JSON.parse(raw) as LastSale) : null;
    return v && Array.isArray(v.items) && v.items.length ? v : null;
  } catch {
    return null;
  }
}

export function saveLastSale(userId: string, sale: LastSale): void {
  try {
    localStorage.setItem(key(userId), JSON.stringify(sale));
  } catch {
    // Storage full or disabled: the button simply stays unavailable.
  }
}
