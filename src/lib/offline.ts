// Offline mode for the till.
//
//  * Reads the POS needs (products, categories, favourites, shop, profile) are kept in
//    localStorage, so the till still opens and sells when the internet drops.
//  * A sale that cannot reach Supabase is stored in IndexedDB with its own client_ref
//    (a UUID made by the till). It is sent again automatically when the connection is
//    back. The database keeps client_ref unique (database/007), so a sale that is sent
//    twice (lost answer, two tabs, retry) is only recorded once.
import { useSyncExternalStore } from "react";

// ------------------------------------------------------------------ network errors

/** True when the request never reached Supabase (no internet, DNS, server unreachable). */
export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const e = (err ?? {}) as { message?: string; name?: string; code?: string };
  const msg = `${e.name ?? ""} ${e.message ?? String(err)}`;
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|internet|ERR_INTERNET|ERR_NETWORK|timeout/i.test(
    msg,
  );
}

// ------------------------------------------------------------------ read cache (localStorage)

const CACHE_PREFIX = "spice-cache:";

export function readCache<T>(key: string): T | undefined {
  if (typeof localStorage === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

export function writeCache(key: string, data: unknown): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(data));
  } catch {
    // Storage full: the app still works online.
  }
}

/** Runs a read; keeps a copy when it works, returns the copy when the network is down. */
export async function cachedRead<T>(key: string, read: () => Promise<T>): Promise<T> {
  try {
    const data = await read();
    writeCache(key, data);
    return data;
  } catch (err) {
    const copy = isNetworkError(err) ? readCache<T>(key) : undefined;
    if (copy !== undefined) return copy;
    throw err;
  }
}

// ------------------------------------------------------------------ pending sales (IndexedDB)

export interface PendingSaleArgs {
  p_items: unknown;
  p_price_type: "retail" | "wholesale";
  p_payment_method: "cash" | "card" | "credit";
  p_discount: number;
  p_customer_name?: string;
}

export interface PendingSale {
  client_ref: string;
  user_id: string;
  /** When the sale was made at the till (kept as the sale date). */
  created_at: string;
  args: PendingSaleArgs;
  total: number;
  /** Product names, for the list of waiting sales. */
  label: string;
  attempts: number;
  /** Last refusal from the database (e.g. stock), shown to the owner. */
  error: string | null;
}

const DB_NAME = "spice-offline";
const STORE = "sales";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE))
        req.result.createObjectStore(STORE, { keyPath: "client_ref" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IDB_OPEN"));
  });
}

async function tx<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = run(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error ?? new Error("IDB_TX"));
      t.onabort = () => reject(t.error ?? new Error("IDB_ABORT"));
    });
  } finally {
    db.close();
  }
}

export async function listPending(): Promise<PendingSale[]> {
  if (typeof indexedDB === "undefined") return [];
  const all = await tx("readonly", (s) => s.getAll() as IDBRequest<PendingSale[]>);
  return all.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function savePending(p: PendingSale): Promise<void> {
  await tx("readwrite", (s) => s.put(p));
  await refresh();
}

export async function deletePending(clientRef: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(clientRef));
  await refresh();
}

// ------------------------------------------------------------------ status store

export interface OfflineState {
  online: boolean;
  pending: PendingSale[];
  syncing: boolean;
}

let state: OfflineState = { online: true, pending: [], syncing: false };
const listeners = new Set<() => void>();
const SERVER_STATE: OfflineState = state;

function set(patch: Partial<OfflineState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export function setOnline(online: boolean) {
  if (state.online !== online) set({ online });
}

export async function refresh(): Promise<void> {
  try {
    set({ pending: await listPending() });
  } catch {
    // IndexedDB unavailable (private mode): nothing is queued.
  }
}

export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function getOfflineState() {
  return state;
}

export function useOfflineState(): OfflineState {
  return useSyncExternalStore(subscribe, getOfflineState, () => SERVER_STATE);
}

/**
 * Sends the waiting sales of this user, oldest first. Stops at the first network error
 * (still offline). A sale refused by the database (e.g. not enough stock) stays in the
 * list with its error so the owner can decide; the others go through.
 */
export async function syncPending(
  userId: string,
  send: (p: PendingSale) => Promise<unknown>,
  describe: (err: unknown) => string,
): Promise<{ sent: number; failed: number }> {
  if (state.syncing) return { sent: 0, failed: 0 };
  set({ syncing: true });
  let sent = 0;
  let failed = 0;
  try {
    for (const p of await listPending()) {
      if (p.user_id !== userId) continue;
      try {
        await send(p);
        await tx("readwrite", (s) => s.delete(p.client_ref));
        sent++;
        setOnline(true);
      } catch (err) {
        if (isNetworkError(err)) {
          setOnline(false);
          break;
        }
        failed++;
        await tx("readwrite", (s) =>
          s.put({ ...p, attempts: p.attempts + 1, error: describe(err) }),
        );
      }
    }
  } finally {
    await refresh();
    set({ syncing: false });
  }
  return { sent, failed };
}
