import { beforeEach, describe, expect, it } from "vitest";
import {
  addRecent,
  clearGame,
  clearLists,
  clearRecent,
  clearWatchlist,
  getGame,
  getRecent,
  getWatchlist,
  onStorage,
  removeWatch,
  saveGame,
  setStorageAllowed,
  STORAGE_KEYS,
  STORAGE_LIMITS,
  storageAllowed,
  storageAvailable,
  storedKeys,
  toggleWatch,
} from "@/lib/client/storage";

/*
 * The storage preferences page and the privacy text describe what this module
 * does. These tests hold it to that: four keys, their limits, and no key left
 * behind when there is nothing to keep.
 */

class FakeStorage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  keys() {
    return [...this.map.keys()].sort();
  }
}

let store: FakeStorage;

beforeEach(() => {
  store = new FakeStorage();
  const target = new EventTarget();
  (globalThis as unknown as { window: unknown }).window = Object.assign(target, { localStorage: store });
});

/** A valid base58 address that differs by index. */
function address(i: number): string {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  return "Agate" + alphabet[i % 58] + alphabet[Math.floor(i / 58) % 58] + "1".repeat(37);
}

describe("browser storage", () => {
  it("holds nothing until something is saved", () => {
    expect(store.keys()).toEqual([]);
    expect(getRecent()).toEqual([]);
    expect(getWatchlist()).toEqual([]);
    expect(storageAllowed()).toBe(true);
    expect(storedKeys()).toEqual({ recent: false, watchlist: false, consent: false, play: false });
    expect(storageAvailable()).toBe(true);
  });

  it("only ever uses its four keys", () => {
    addRecent({ id: address(1), kind: "address" });
    toggleWatch({ id: address(2), kind: "address" });
    setStorageAllowed(false);
    toggleWatch({ id: address(3), kind: "address" });
    saveGame({ late: 40 });
    const allowed = Object.values(STORAGE_KEYS) as string[];
    for (const key of store.keys()) expect(allowed).toContain(key);
  });

  it("keeps the newest recent searches up to the limit, newest first, without repeats", () => {
    for (let i = 0; i < STORAGE_LIMITS.recent + 5; i++) addRecent({ id: address(i), kind: "address" });
    addRecent({ id: address(STORAGE_LIMITS.recent), kind: "address" });
    const list = getRecent();
    expect(list).toHaveLength(STORAGE_LIMITS.recent);
    expect(list[0].id).toBe(address(STORAGE_LIMITS.recent));
    expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
  });

  it("stores only the four known fields of an entry", () => {
    addRecent({ id: address(1), kind: "address", label: "Example" });
    const raw = JSON.parse(store.getItem(STORAGE_KEYS.recent)!) as Record<string, unknown>[];
    expect(Object.keys(raw[0]).sort()).toEqual(["at", "id", "kind", "label"]);
  });

  it("stops remembering searches when switched off, and removes the list", () => {
    addRecent({ id: address(1), kind: "address" });
    setStorageAllowed(false);
    expect(getRecent()).toEqual([]);
    expect(store.getItem(STORAGE_KEYS.recent)).toBeNull();
    addRecent({ id: address(2), kind: "address" });
    expect(getRecent()).toEqual([]);
    expect(storageAllowed()).toBe(false);
  });

  it("writes the choice key only while remembering is off", () => {
    setStorageAllowed(false);
    expect(store.getItem(STORAGE_KEYS.consent)).toBe('{"recent":false}');
    setStorageAllowed(true);
    expect(store.getItem(STORAGE_KEYS.consent)).toBeNull();
    expect(storageAllowed()).toBe(true);
  });

  it("removes a key when its list becomes empty", () => {
    addRecent({ id: address(1), kind: "address" });
    clearRecent();
    expect(store.getItem(STORAGE_KEYS.recent)).toBeNull();
    toggleWatch({ id: address(1), kind: "address" });
    removeWatch(address(1));
    expect(store.getItem(STORAGE_KEYS.watchlist)).toBeNull();
    toggleWatch({ id: address(1), kind: "address" });
    clearWatchlist();
    expect(store.keys()).toEqual([]);
  });

  it("adds and removes a watched address and caps the list", () => {
    expect(toggleWatch({ id: address(1), kind: "address" })).toBe(true);
    expect(toggleWatch({ id: address(1), kind: "address" })).toBe(false);
    for (let i = 0; i < STORAGE_LIMITS.watchlist + 10; i++) toggleWatch({ id: address(i), kind: "address" });
    expect(getWatchlist()).toHaveLength(STORAGE_LIMITS.watchlist);
  });

  it("clears both lists and keeps a choice not to remember", () => {
    toggleWatch({ id: address(1), kind: "address" });
    setStorageAllowed(false);
    clearLists();
    expect(store.keys()).toEqual([STORAGE_KEYS.consent]);
    expect(storageAllowed()).toBe(false);
  });

  it("leaves nothing behind when both lists are cleared and remembering is on", () => {
    addRecent({ id: address(1), kind: "address" });
    toggleWatch({ id: address(2), kind: "address" });
    clearLists();
    expect(store.keys()).toEqual([]);
  });

  it("ignores stored data that is not what it writes", () => {
    store.setItem(
      STORAGE_KEYS.watchlist,
      JSON.stringify([
        { id: "../../evil", kind: "address" },
        { id: address(1), kind: "script" },
        { id: address(2), kind: "address", label: 42, extra: "x" },
        { id: address(2), kind: "address" },
        null,
        "text",
        { id: address(3), kind: "signature", label: "  Named  ", at: "yesterday" },
      ]),
    );
    expect(getWatchlist()).toEqual([
      { id: address(2), kind: "address", at: 0 },
      { id: address(3), kind: "signature", label: "Named", at: 0 },
    ]);
    store.setItem(STORAGE_KEYS.recent, "{not json");
    expect(getRecent()).toEqual([]);
    store.setItem(STORAGE_KEYS.recent, JSON.stringify({ id: address(1) }));
    expect(getRecent()).toEqual([]);
  });

  it("keeps what the game needs, checks it on the way out and removes it whole", () => {
    expect(getGame()).toEqual({ best: {}, late: 0 });
    saveGame({ best: { "ode-easy": 812_345 }, late: 60 });
    saveGame({ name: "Mason", key: "k".repeat(32) });
    expect(getGame()).toEqual({ best: { "ode-easy": 812_345 }, late: 60, name: "Mason", key: "k".repeat(32) });
    store.setItem(STORAGE_KEYS.play, JSON.stringify({ best: { "ode-easy": 9e9, "king-full": "1", other: 5 }, late: 1e6, name: "Mason", key: "<script>" }));
    expect(getGame()).toEqual({ best: {}, late: 0 });
    clearGame();
    expect(store.keys()).toEqual([]);
  });

  it("tells listeners about every change", () => {
    let calls = 0;
    const stop = onStorage(() => calls++);
    addRecent({ id: address(1), kind: "address" });
    toggleWatch({ id: address(2), kind: "address" });
    setStorageAllowed(false);
    clearLists();
    expect(calls).toBe(4);
    stop();
    toggleWatch({ id: address(3), kind: "address" });
    expect(calls).toBe(4);
  });

  it("does not throw when the browser blocks storage", () => {
    const target = new EventTarget();
    (globalThis as unknown as { window: unknown }).window = Object.defineProperty(target, "localStorage", {
      get() {
        throw new Error("blocked");
      },
    });
    expect(storageAvailable()).toBe(false);
    expect(() => addRecent({ id: address(1), kind: "address" })).not.toThrow();
    expect(() => toggleWatch({ id: address(1), kind: "address" })).not.toThrow();
    expect(() => setStorageAllowed(false)).not.toThrow();
    expect(() => clearLists()).not.toThrow();
    expect(getRecent()).toEqual([]);
    expect(storedKeys()).toEqual({ recent: false, watchlist: false, consent: false, play: false });
  });
});
