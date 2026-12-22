/**
 * Small in-memory TTL cache with a size cap. One instance lives per server
 * process, so on serverless it is a best-effort layer in front of the RPC
 * provider. CDN caching (Cache-Control on API responses) does the rest.
 */
interface Entry<T> {
  value: T;
  expires: number;
  storedAt: number;
}

export class TtlCache<T = unknown> {
  private map = new Map<string, Entry<T>>();
  constructor(
    private maxEntries = 2000,
    private now: () => number = Date.now,
  ) {}

  get(key: string): { value: T; ageMs: number } | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    const t = this.now();
    if (hit.expires <= t) {
      this.map.delete(key);
      return undefined;
    }
    // refresh recency
    this.map.delete(key);
    this.map.set(key, hit);
    return { value: hit.value, ageMs: t - hit.storedAt };
  }

  set(key: string, value: T, ttlMs: number) {
    if (ttlMs <= 0) return;
    const t = this.now();
    this.map.delete(key);
    this.map.set(key, { value, expires: t + ttlMs, storedAt: t });
    while (this.map.size > this.maxEntries) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }

  delete(key: string) {
    this.map.delete(key);
  }

  get size() {
    return this.map.size;
  }
}

/**
 * Fixed-window request counter per key (an IP address).
 *
 * The counts live in memory only. A count that is older than its window is
 * removed the next time any request is checked after the window has passed,
 * so a key is not kept longer than the limit needs it. The privacy page
 * describes exactly this.
 */
export class RateLimiter {
  private hits = new Map<string, { count: number; windowStart: number }>();
  private swept = 0;
  constructor(
    private limit: number,
    private windowMs: number,
    private now: () => number = Date.now,
  ) {}

  /** How many keys are held right now. For tests. */
  get size(): number {
    return this.hits.size;
  }

  /** Returns seconds to wait when the caller is over the limit, otherwise 0. */
  check(key: string): number {
    const t = this.now();
    if (t - this.swept >= this.windowMs) this.sweep(t);
    const hit = this.hits.get(key);
    if (!hit || t - hit.windowStart >= this.windowMs) {
      this.hits.set(key, { count: 1, windowStart: t });
      return 0;
    }
    hit.count += 1;
    if (hit.count <= this.limit) return 0;
    return Math.max(1, Math.ceil((hit.windowStart + this.windowMs - t) / 1000));
  }

  private sweep(t: number) {
    this.swept = t;
    for (const [k, v] of this.hits) if (t - v.windowStart >= this.windowMs) this.hits.delete(k);
  }
}
