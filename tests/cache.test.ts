import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { RateLimiter, TtlCache } from "@/lib/cache";

/** A clock the test moves by hand. */
function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe("TtlCache", () => {
  it("returns a value until it expires and reports its age", () => {
    const c = clock();
    const cache = new TtlCache<string>(10, c.now);
    cache.set("a", "one", 1000);
    c.advance(400);
    expect(cache.get("a")).toEqual({ value: "one", ageMs: 400 });
    c.advance(600);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  it("does not store with a lifetime of zero", () => {
    const cache = new TtlCache<string>(10);
    cache.set("a", "one", 0);
    expect(cache.get("a")).toBeUndefined();
  });

  it("drops the entry used longest ago when it is full", () => {
    const c = clock();
    const cache = new TtlCache<number>(2, c.now);
    cache.set("a", 1, 10_000);
    cache.set("b", 2, 10_000);
    cache.get("a"); // "a" is now the most recently used
    cache.set("c", 3, 10_000);
    expect(cache.get("a")?.value).toBe(1);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("c")?.value).toBe(3);
  });

  it("never holds more entries than its cap", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 8 }), fc.array(fc.string({ maxLength: 3 }), { maxLength: 60 }), (cap, keys) => {
        const cache = new TtlCache<number>(cap);
        for (const k of keys) {
          cache.set(k, 1, 60_000);
          if (cache.size > cap) return false;
        }
        return true;
      }),
    );
  });
});

describe("RateLimiter", () => {
  it("allows the limit and then says how long to wait", () => {
    const c = clock();
    const limiter = new RateLimiter(3, 60_000, c.now);
    expect(limiter.check("1.2.3.4")).toBe(0);
    expect(limiter.check("1.2.3.4")).toBe(0);
    expect(limiter.check("1.2.3.4")).toBe(0);
    c.advance(15_000);
    expect(limiter.check("1.2.3.4")).toBe(45);
  });

  it("counts each key on its own", () => {
    const limiter = new RateLimiter(1, 60_000, clock().now);
    expect(limiter.check("a")).toBe(0);
    expect(limiter.check("b")).toBe(0);
    expect(limiter.check("a")).toBeGreaterThan(0);
  });

  it("starts a new count once the window has passed", () => {
    const c = clock();
    const limiter = new RateLimiter(1, 60_000, c.now);
    expect(limiter.check("a")).toBe(0);
    expect(limiter.check("a")).toBeGreaterThan(0);
    c.advance(60_000);
    expect(limiter.check("a")).toBe(0);
  });

  it("forgets a key once its window has passed and another request arrives", () => {
    const c = clock();
    const limiter = new RateLimiter(5, 60_000, c.now);
    limiter.check("visitor-1");
    limiter.check("visitor-2");
    expect(limiter.size).toBe(2);
    c.advance(60_000);
    limiter.check("visitor-3");
    // Only the key of the request that was just counted is still held.
    expect(limiter.size).toBe(1);
  });

  it("keeps a count that is still inside its window when others are removed", () => {
    const c = clock();
    const limiter = new RateLimiter(1, 60_000, c.now);
    limiter.check("early");
    c.advance(50_000);
    limiter.check("late");
    c.advance(15_000); // "early" is 65 s old, "late" 15 s
    limiter.check("other");
    expect(limiter.size).toBe(2);
    expect(limiter.check("late")).toBeGreaterThan(0);
  });

  it("never holds a key whose window ended before the previous window began", async () => {
    await fc.assert(
      fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 5 }), fc.integer({ min: 0, max: 90_000 })), { minLength: 1, maxLength: 80 }), (steps) => {
        const c = clock();
        const windowMs = 60_000;
        const limiter = new RateLimiter(3, windowMs, c.now);
        const started = new Map<string, number>();
        let lastSweep = -Infinity;
        for (const [who, wait] of steps) {
          c.advance(wait);
          const t = c.now();
          const key = "k" + who;
          const swept = t - lastSweep >= windowMs;
          if (swept) {
            lastSweep = t;
            for (const [k, s] of started) if (t - s >= windowMs) started.delete(k);
          }
          const s = started.get(key);
          if (s === undefined || t - s >= windowMs) started.set(key, t);
          limiter.check(key);
          if (limiter.size !== started.size) return false;
          // After any check, nothing held is older than two windows.
          for (const s2 of started.values()) if (t - s2 >= 2 * windowMs) return false;
        }
        return true;
      }),
    );
  });
});
