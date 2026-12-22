"use client";

/**
 * Everything Agate keeps in the browser lives here, under three keys, and
 * never leaves the device. The storage preferences page lists exactly these.
 *
 * A key exists only while it holds something: an empty list removes its key,
 * and the choice key is written only when remembering searches is switched off.
 * A browser that has done neither holds nothing from Agate.
 */
export const STORAGE_KEYS = {
  recent: "agate.recent",
  watchlist: "agate.watchlist",
  consent: "agate.storage",
} as const;

/** The most entries each list holds. The oldest entry makes room for a new one. */
export const STORAGE_LIMITS = { recent: 8, watchlist: 100 } as const;

export interface SavedItem {
  id: string;
  kind: "address" | "signature";
  /** Optional name from the registry. */
  label?: string;
  at: number;
}

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function changed(key: string) {
  window.dispatchEvent(new CustomEvent("agate:storage", { detail: key }));
}

function write(key: string, value: unknown) {
  try {
    if (Array.isArray(value) && value.length === 0) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
    changed(key);
  } catch {
    // Storage can be unavailable (blocked, quota). The feature simply does not persist.
  }
}

/** Whether this browser lets the page use local storage at all. */
export function storageAvailable(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return typeof window.localStorage.length === "number";
  } catch {
    return false;
  }
}

/** Which of the three keys exist right now. */
export function storedKeys(): Record<keyof typeof STORAGE_KEYS, boolean> {
  const has = (key: string) => {
    try {
      return window.localStorage.getItem(key) !== null;
    } catch {
      return false;
    }
  };
  return { recent: has(STORAGE_KEYS.recent), watchlist: has(STORAGE_KEYS.watchlist), consent: has(STORAGE_KEYS.consent) };
}

/** Remembering searches is on unless the user turned it off in the storage preferences. */
export function storageAllowed(): boolean {
  return read<{ recent?: boolean }>(STORAGE_KEYS.consent, {}).recent !== false;
}

/** Switching it off also removes the list. Switching it on removes the choice key: on is the state without one. */
export function setStorageAllowed(allowed: boolean) {
  try {
    if (allowed) {
      window.localStorage.removeItem(STORAGE_KEYS.consent);
    } else {
      window.localStorage.setItem(STORAGE_KEYS.consent, JSON.stringify({ recent: false }));
      window.localStorage.removeItem(STORAGE_KEYS.recent);
    }
    changed("*");
  } catch {}
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,88}$/;

/**
 * Stored data is read as untrusted: anything can have written to local storage.
 * Only entries that look like what Agate writes are used, and nothing but their known fields.
 */
function valid(list: unknown, limit: number): SavedItem[] {
  if (!Array.isArray(list)) return [];
  const out: SavedItem[] = [];
  for (const x of list) {
    if (out.length >= limit) break;
    if (!x || typeof x !== "object") continue;
    const { id, kind, label, at } = x as Record<string, unknown>;
    if (typeof id !== "string" || !BASE58.test(id)) continue;
    if (kind !== "address" && kind !== "signature") continue;
    if (out.some((o) => o.id === id)) continue;
    out.push({
      id,
      kind,
      ...(typeof label === "string" && label.trim() ? { label: label.trim().slice(0, 80) } : {}),
      at: typeof at === "number" && Number.isFinite(at) ? at : 0,
    });
  }
  return out;
}

export function getRecent(): SavedItem[] {
  return valid(read<unknown>(STORAGE_KEYS.recent, []), STORAGE_LIMITS.recent);
}

export function addRecent(item: Omit<SavedItem, "at">) {
  if (!storageAllowed()) return;
  const next = [{ ...item, at: Date.now() }, ...getRecent().filter((x) => x.id !== item.id)].slice(0, STORAGE_LIMITS.recent);
  write(STORAGE_KEYS.recent, next);
}

export function clearRecent() {
  write(STORAGE_KEYS.recent, []);
}

export function getWatchlist(): SavedItem[] {
  return valid(read<unknown>(STORAGE_KEYS.watchlist, []), STORAGE_LIMITS.watchlist);
}

export function toggleWatch(item: Omit<SavedItem, "at">): boolean {
  const list = getWatchlist();
  const exists = list.some((x) => x.id === item.id);
  write(STORAGE_KEYS.watchlist, exists ? list.filter((x) => x.id !== item.id) : [{ ...item, at: Date.now() }, ...list].slice(0, STORAGE_LIMITS.watchlist));
  return !exists;
}

export function removeWatch(id: string) {
  write(STORAGE_KEYS.watchlist, getWatchlist().filter((x) => x.id !== id));
}

export function clearWatchlist() {
  write(STORAGE_KEYS.watchlist, []);
}

/**
 * Removes both lists. A choice not to remember searches stays, because without
 * it remembering would start again with the next search.
 */
export function clearLists() {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.recent);
    window.localStorage.removeItem(STORAGE_KEYS.watchlist);
    changed("*");
  } catch {}
}

/** Subscribes to changes made in this tab or another one. */
export function onStorage(fn: () => void): () => void {
  window.addEventListener("agate:storage", fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener("agate:storage", fn);
    window.removeEventListener("storage", fn);
  };
}
