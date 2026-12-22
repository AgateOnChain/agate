import "server-only";
import { TtlCache } from "../cache";

/**
 * JSON-RPC access to Solana mainnet, server side only.
 *
 * Provider order: a Helius key or a custom RPC URL when configured, then the
 * public endpoints. Keys are read from server environment variables and are
 * never sent to the browser. Public endpoints are slow and rate-limited; they
 * exist so the explorer works before a key is configured.
 */

/**
 * `message` is written for the visitor and never contains what a provider sent back.
 * `detail` is for the server log: which provider, and its own words.
 */
export class RpcError extends Error {
  constructor(
    public code: "PROVIDER_LIMIT" | "PROVIDER_ERROR" | "TIMEOUT" | "INVALID_INPUT",
    message: string,
    public retryAfter?: number,
    public detail?: string,
  ) {
    super(message);
    this.name = "RpcError";
  }
}

const PROVIDER_FAILED = "The Solana RPC provider could not answer this request. Try again in a moment.";

interface Provider {
  name: string;
  url: string;
  keyed: boolean;
  /** Minimum gap between requests in ms. */
  gapMs: number;
  maxConcurrent: number;
  // runtime state
  active: number;
  nextSlot: number;
  coolUntil: number;
  queue: Array<() => void>;
  /** The oldest block this provider still serves, as it reports it. null until it has answered. */
  floor: number | null;
  /** When to ask again. */
  floorDue: number;
  floorCheck: Promise<void> | null;
}

function makeProvider(name: string, url: string, keyed: boolean): Provider {
  return {
    name,
    url,
    keyed,
    // The public endpoints allow roughly 40 calls of one method per 10 seconds.
    gapMs: keyed ? 25 : 260,
    maxConcurrent: keyed ? 8 : 4,
    active: 0,
    nextSlot: 0,
    coolUntil: 0,
    queue: [],
    floor: null,
    floorDue: 0,
    floorCheck: null,
  };
}

let cached: Provider[] | null = null;

function providers(): Provider[] {
  if (cached) return cached;
  const list: Provider[] = [];
  const helius = process.env.HELIUS_API_KEY?.trim();
  if (helius) list.push(makeProvider("helius", `https://mainnet.helius-rpc.com/?api-key=${helius}`, true));
  const custom = process.env.SOLANA_RPC_URL?.trim();
  if (custom) list.push(makeProvider("custom", custom, true));
  if (process.env.AGATE_DISABLE_PUBLIC_RPC !== "1") {
    list.push(makeProvider("solana-public", "https://api.mainnet-beta.solana.com", false));
    list.push(makeProvider("publicnode", "https://solana-rpc.publicnode.com", false));
  }
  cached = list;
  return list;
}

/** Names of the configured providers, for the data-source panel. Never includes keys. */
export function providerNames(): { name: string; keyed: boolean }[] {
  return providers().map((p) => ({ name: p.name, keyed: p.keyed }));
}

export function hasKeyedProvider(): boolean {
  return providers().some((p) => p.keyed);
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function acquire(p: Provider): Promise<void> {
  if (p.active >= p.maxConcurrent) {
    await new Promise<void>((resolve) => p.queue.push(resolve));
  }
  p.active += 1;
  const now = Date.now();
  const wait = Math.max(0, p.nextSlot - now);
  p.nextSlot = Math.max(now, p.nextSlot) + p.gapMs;
  if (wait > 0) await sleep(wait);
}

function release(p: Provider) {
  p.active -= 1;
  const next = p.queue.shift();
  if (next) next();
}

const cache = new TtlCache<unknown>(4000);

export interface RpcOptions {
  signal?: AbortSignal;
  /**
   * Only ask providers that keep the ledger from its first block.
   *
   * Many nodes drop old blocks. Such a node answers a question about the past
   * with whatever it still has and gives no sign that anything is missing: its
   * list of an address's transactions simply ends early. Anything that claims
   * "this is the whole history" or "this was the first" must set this.
   */
  fullHistory?: boolean;
  /** Cache lifetime in ms. 0 disables caching. */
  ttl?: number;
  /** Overall timeout for this call in ms. */
  timeout?: number;
  /**
   * Ask the next provider when one answers null. Nodes keep different amounts
   * of history, so a node that does not have a transaction answers null for it
   * although it is finalized. Null is only returned once every provider said so.
   */
  retryNull?: boolean;
}

interface JsonRpcResponse<T> {
  result?: T;
  error?: { code: number; message: string };
}

const RATE_LIMIT_CODES = new Set([429, -32005, -32429, -32007]);

function isRateLimit(status: number, body?: JsonRpcResponse<unknown>): boolean {
  if (status === 429 || status === 403) return true;
  const e = body?.error;
  if (!e) return false;
  return RATE_LIMIT_CODES.has(e.code) || /rate limit|too many requests/i.test(e.message);
}

async function callOnce<T>(p: Provider, method: string, params: unknown[], signal: AbortSignal): Promise<T> {
  await acquire(p);
  try {
    const res = await fetch(p.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal,
      cache: "no-store",
    });
    let body: JsonRpcResponse<T> | undefined;
    try {
      body = (await res.json()) as JsonRpcResponse<T>;
    } catch {
      body = undefined;
    }
    if (isRateLimit(res.status, body)) {
      throw new RpcError("PROVIDER_LIMIT", "The RPC provider is rate limiting this request. Try again in a moment.", 5, `${p.name} is rate limiting ${method}`);
    }
    if (!res.ok || !body) {
      throw new RpcError("PROVIDER_ERROR", PROVIDER_FAILED, undefined, `${p.name} answered ${res.status} for ${method}`);
    }
    if (body.error) {
      const detail = `${p.name} on ${method}: ${String(body.error.message).slice(0, 300)}`;
      if (body.error.code === -32602) throw new RpcError("INVALID_INPUT", "The Solana node rejected this request as invalid.", undefined, detail);
      throw new RpcError("PROVIDER_ERROR", PROVIDER_FAILED, undefined, detail);
    }
    return body.result as T;
  } finally {
    release(p);
  }
}

const FLOOR_TTL = 60 * 60_000;
const FLOOR_RETRY = 15_000;

/**
 * Asks a provider for the oldest block it serves and remembers the answer.
 * The question has its own timeout, so a visitor who leaves mid-request does
 * not leave the provider marked as unknown. A failed repeat keeps the last
 * answer: a node that kept the whole ledger an hour ago has not dropped it.
 */
async function knowFloor(p: Provider): Promise<void> {
  if (Date.now() < p.floorDue) return;
  p.floorCheck ??= (async () => {
    try {
      const floor = await callOnce<number>(p, "getFirstAvailableBlock", [], AbortSignal.timeout(8000));
      if (typeof floor !== "number" || !Number.isInteger(floor) || floor < 0) throw new Error("unusable answer");
      p.floor = floor;
      p.floorDue = Date.now() + FLOOR_TTL;
    } catch {
      p.floorDue = Date.now() + FLOOR_RETRY;
    } finally {
      p.floorCheck = null;
    }
  })();
  await p.floorCheck;
}

/** Whether each configured provider keeps the whole ledger, for the data-source panel. */
export function providerHistory(): { name: string; history: "full" | "partial" | "unknown" }[] {
  return providers().map((p) => ({ name: p.name, history: p.floor === null ? "unknown" : p.floor === 0 ? "full" : "partial" }));
}

/**
 * Calls a JSON-RPC method with caching, retries, provider fallback and a
 * timeout. Throws RpcError with a code the API layer can map to a status.
 */
export async function rpc<T>(method: string, params: unknown[], opts: RpcOptions = {}): Promise<T> {
  const ttl = opts.ttl ?? 0;
  const key = ttl > 0 ? method + ":" + JSON.stringify(params) : "";
  if (key) {
    const hit = cache.get(key);
    if (hit) return hit.value as T;
  }

  const deadline = AbortSignal.timeout(opts.timeout ?? 20_000);
  const signal = opts.signal ? AbortSignal.any([opts.signal, deadline]) : deadline;

  // Keyed providers first. Among the rest, whichever is free soonest, so load spreads.
  let list = [...providers()].sort((a, b) => Number(b.keyed) - Number(a.keyed) || a.nextSlot - b.nextSlot);
  if (list.length === 0) throw new RpcError("PROVIDER_ERROR", "No Solana RPC provider is configured.");

  if (opts.fullHistory) {
    await Promise.all(list.map((p) => knowFloor(p)));
    const unknown = list.some((p) => p.floor === null);
    list = list.filter((p) => p.floor === 0);
    if (list.length === 0) {
      throw unknown
        ? new RpcError("PROVIDER_LIMIT", "The Solana RPC provider that keeps the full history did not answer. Try again in a moment.", 5)
        : new RpcError("PROVIDER_ERROR", "None of the configured Solana RPC providers keeps the full transaction history, so this cannot be read reliably.");
    }
  }

  let lastError: RpcError | null = null;
  let sawLimit = false;
  const saidNull = new Set<Provider>();
  // Two passes over the provider list, so a cooled-down provider gets a second chance.
  for (let pass = 0; pass < 2; pass++) {
    for (const p of list) {
      if (signal.aborted) break;
      if (saidNull.has(p)) continue;
      const now = Date.now();
      if (p.coolUntil > now) {
        if (pass === 0) continue;
        await sleep(Math.min(p.coolUntil - now, 1500));
      }
      try {
        const result = await callOnce<T>(p, method, params, signal);
        if (result === null && opts.retryNull) {
          saidNull.add(p);
          continue;
        }
        if (key) cache.set(key, result, ttl);
        return result;
      } catch (err) {
        if (err instanceof RpcError) {
          if (err.code === "INVALID_INPUT") throw err;
          if (err.code === "PROVIDER_LIMIT") {
            sawLimit = true;
            p.coolUntil = Date.now() + (p.keyed ? 800 : 2500);
          }
          lastError = err;
          continue;
        }
        if (signal.aborted) {
          if (opts.signal?.aborted) throw err;
          throw new RpcError("TIMEOUT", `The Solana RPC provider did not answer ${method} in time.`);
        }
        lastError = new RpcError("PROVIDER_ERROR", PROVIDER_FAILED, undefined, `${p.name} could not be reached for ${method}`);
      }
    }
  }
  // Every provider that answered said the same thing: there is no such record.
  if (saidNull.size === list.length) return null as T;
  if (signal.aborted && !opts.signal?.aborted) {
    throw new RpcError("TIMEOUT", `The Solana RPC provider did not answer ${method} in time.`);
  }
  if (sawLimit) {
    throw new RpcError(
      "PROVIDER_LIMIT",
      hasKeyedProvider()
        ? "The RPC provider is rate limiting this request. Try again in a moment."
        : "The public Solana endpoints are rate limiting this request. Try again in a moment.",
      5,
    );
  }
  throw lastError ?? new RpcError("PROVIDER_ERROR", "The Solana RPC request failed.");
}

/** Runs `fn` over `items` with a concurrency cap, keeping input order. */
export async function mapLimit<I, O>(items: I[], limit: number, fn: (item: I, index: number) => Promise<O>): Promise<O[]> {
  const out = new Array<O>(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export const TTL = {
  /** Finalized transactions never change. */
  transaction: 24 * 60 * 60 * 1000,
  signatures: 20 * 1000,
  account: 30 * 1000,
  supply: 60 * 1000,
  holders: 5 * 60 * 1000,
  metadata: 60 * 60 * 1000,
} as const;
