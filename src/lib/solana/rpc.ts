import "server-only";
import { TtlCache } from "../cache";
import { AccountScan, ScanCut, ScanTooLong, type LargestRow } from "./account-scan";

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

/** An answer with more bytes than the caller wants to take. Another provider would send the same, so none is asked. */
export class TooLargeError extends RpcError {
  constructor(detail: string) {
    super("PROVIDER_ERROR", "There is more to read here than Agate can take at once.", undefined, detail);
    this.name = "TooLargeError";
  }
}

const PROVIDER_FAILED = "The Solana RPC provider could not answer this request. Try again in a moment.";

/** How many calls may start within a stretch of time: of one method, and of all together. */
interface Pace {
  ms: number;
  method: number;
  all: number;
}

/** Solana allows an address 40 calls of one method and 100 of all in ten seconds. A little is left for a call that is sent again. */
const PUBLIC: Pace[] = [
  { ms: 1000, method: 10, all: 20 },
  { ms: 10_000, method: 36, all: 90 },
];
/** What the free plan of a provider with a key usually allows. */
const KEYED: Pace[] = [{ ms: 1000, method: 10, all: 10 }];

interface Provider {
  name: string;
  url: string;
  keyed: boolean;
  /** Whether it hands out all accounts of a token, so the largest can be found among them. */
  scans: boolean;
  paces: Pace[];
  maxConcurrent: number;
  /** How often a refused call is sent again before the provider rests. */
  again: number;
  // runtime state
  active: number;
  /** When recent calls were sent or will be, oldest first. */
  sent: { at: number; method: string }[];
  coolUntil: number;
  queue: Array<() => void>;
  /** The oldest block this provider still serves, as it reports it. null until it has answered. */
  floor: number | null;
  /** When to ask again. */
  floorDue: number;
  floorCheck: Promise<void> | null;
}

function makeProvider(name: string, url: string, keyed: boolean, scans = false): Provider {
  return {
    name,
    url,
    keyed,
    scans,
    paces: keyed ? KEYED : PUBLIC,
    maxConcurrent: 10,
    again: keyed ? 0 : 2,
    active: 0,
    sent: [],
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
    list.push(makeProvider("solana-public", "https://api.mainnet-beta.solana.com", false, true));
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

/** The earliest moment at which one more call of a method keeps every pace of a provider. */
function opening(p: Provider, method: string, now: number): number {
  let at = now;
  for (const pace of p.paces) {
    const same = p.sent.filter((c) => c.method === method);
    for (const [calls, most] of [[p.sent, pace.all], [same, pace.method]] as const) {
      if (calls.length >= most) at = Math.max(at, calls[calls.length - most].at + pace.ms);
    }
  }
  return at;
}

async function acquire(p: Provider, method: string): Promise<void> {
  if (p.active >= p.maxConcurrent) {
    await new Promise<void>((resolve) => p.queue.push(resolve));
  }
  p.active += 1;
  const now = Date.now();
  const longest = Math.max(...p.paces.map((pace) => pace.ms));
  p.sent = p.sent.filter((c) => c.at > now - longest);
  const at = opening(p, method, now);
  p.sent.push({ at, method });
  p.sent.sort((a, b) => a.at - b.at);
  if (at > now) await sleep(at - now);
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
  /** Only ask providers with a key. For methods the public endpoints refuse: a refusal makes them rest. */
  keyedOnly?: boolean;
  /** For a search over the accounts of a program: ask the public endpoint that allows it first, and spend a key only when that one is busy. */
  search?: boolean;
  /** Stop reading an answer after this many bytes and throw `TooLargeError`. For questions whose answer can have any size. */
  maxBytes?: number;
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

/** Reads an answer and counts its bytes as they arrive. What a server says about the size beforehand is not relied on. */
async function readUpTo(res: Response, max: number, what: string): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      throw new TooLargeError(`${what} sent more than ${max} bytes`);
    }
    text += decoder.decode(value, { stream: true });
  }
}

async function callOnce<T>(p: Provider, method: string, params: unknown[], signal: AbortSignal, maxBytes?: number): Promise<T> {
  await acquire(p, method);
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
      body = (maxBytes === undefined ? await res.json() : JSON.parse(await readUpTo(res, maxBytes, `${p.name} on ${method}`))) as JsonRpcResponse<T>;
    } catch (err) {
      if (err instanceof TooLargeError) throw err;
      body = undefined;
    }
    if (isRateLimit(res.status, body)) {
      throw new RpcError("PROVIDER_LIMIT", "The RPC provider is rate limiting this request. Try again in a moment.", res.status === 403 ? undefined : 5, `${p.name} is rate limiting ${method}`);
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

/**
 * A public endpoint is many machines, and each counts for itself. One may refuse a call while the endpoint as a
 * whole is well within its limits, so the call is sent again and usually meets another machine.
 */
async function call<T>(p: Provider, method: string, params: unknown[], signal: AbortSignal, maxBytes?: number): Promise<T> {
  for (let left = p.again; ; left--) {
    try {
      return await callOnce<T>(p, method, params, signal, maxBytes);
    } catch (err) {
      if (left <= 0 || !(err instanceof RpcError) || err.code !== "PROVIDER_LIMIT" || !err.retryAfter) throw err;
      await sleep(250);
    }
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
  const now = Date.now();
  let list = providers()
    .filter((p) => p.keyed || (opts.search ? p.scans : !opts.keyedOnly))
    .sort((a, b) => (opts.search ? Number(b.scans) - Number(a.scans) : 0) || Number(b.keyed) - Number(a.keyed) || opening(a, method, now) - opening(b, method, now));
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
        const result = await call<T>(p, method, params, signal, opts.maxBytes);
        if (result === null && opts.retryNull) {
          saidNull.add(p);
          continue;
        }
        if (key) cache.set(key, result, ttl);
        return result;
      } catch (err) {
        if (err instanceof RpcError) {
          if (err.code === "INVALID_INPUT" || err instanceof TooLargeError) throw err;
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

// --- the largest accounts of a token --------------------------------------------

export interface LargestAccounts {
  /** Largest first. */
  rows: LargestRow[];
  /** How many accounts hold the token. Null when only the largest were read. */
  holding: number | null;
}

/** Accounts kept from a full reading. A node's own list has 20. */
export const LARGEST_KEPT = 40;
/** The size of a token account without extensions, and where its balance stands. */
const TOKEN_ACCOUNT_SIZE = 165;
const BALANCE = { offset: 64, length: 8 } as const;
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
/** A token with two million accounts took 23 seconds. */
const SCAN_TIMEOUT = 50_000;
const TOO_MANY = "This token has too many accounts to read them all in time.";
/** A host that stops a program after so much computing sets this lower, so that it is never stopped in the middle. */
export const scanLimit = { accounts: Infinity };

const scans = new Map<string, Promise<LargestAccounts>>();
let scanning: Promise<unknown> = Promise.resolve();

/**
 * The largest accounts of a token. A keyed provider has a list of them. The public
 * endpoints refuse that list, but Solana's own one hands out all accounts of a mint,
 * so without a key the largest are found by reading every balance once.
 *
 * Such a reading is large. Visitors who ask for the same token share one, readings run
 * one after the other, and a finished one is kept for a while. It does not stop when a
 * visitor leaves: the next one finds it done.
 */
export async function largestTokenAccounts(mint: string, program: string, opts: { signal?: AbortSignal } = {}): Promise<LargestAccounts> {
  if (hasKeyedProvider()) {
    try {
      const res = await rpc<{ value: LargestRow[] }>("getTokenLargestAccounts", [mint, { commitment: "finalized" }], { ttl: TTL.holders, signal: opts.signal, keyedOnly: true });
      return { rows: res.value.map((r) => ({ address: r.address, amount: r.amount })), holding: null };
    } catch (err) {
      if (!(err instanceof RpcError) || !providers().some((p) => p.scans)) throw err;
    }
  }
  const key = `scan:${mint}`;
  const hit = cache.get(key);
  if (hit?.value instanceof RpcError) throw hit.value;
  if (hit) return hit.value as LargestAccounts;
  let run = scans.get(mint);
  if (!run) {
    run = scanning.then(() => scanAccounts(mint, program));
    scanning = run.catch(() => undefined);
    scans.set(mint, run);
    run.then(
      (value) => cache.set(key, value, TTL.holders),
      // A list over the limit stays over it, so the next visitors need not read it again to learn that.
      (err) => (err instanceof RpcError && err.code === "PROVIDER_ERROR" && err.message === TOO_MANY ? cache.set(key, err, TTL.holders) : undefined),
    ).finally(() => scans.delete(mint));
  }
  return run;
}

async function scanAccounts(mint: string, program: string): Promise<LargestAccounts> {
  const p = providers().find((x) => x.scans);
  if (!p) throw new RpcError("PROVIDER_ERROR", "No configured Solana RPC provider lists the accounts of a token.");
  const filters = [...(program === TOKEN_PROGRAM ? [{ dataSize: TOKEN_ACCOUNT_SIZE }] : []), { memcmp: { offset: 0, bytes: mint } }];
  const signal = AbortSignal.timeout(SCAN_TIMEOUT);
  await acquire(p, "getProgramAccounts");
  try {
    const res = await fetch(p.url, {
      method: "POST",
      // Unpacking half a gigabyte takes more computing than reading it.
      headers: { "content-type": "application/json", "accept-encoding": "identity" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getProgramAccounts", params: [program, { encoding: "base64", commitment: "finalized", dataSlice: BALANCE, filters }] }),
      signal,
      cache: "no-store",
    });
    if (isRateLimit(res.status)) throw new RpcError("PROVIDER_LIMIT", "The public Solana endpoint is rate limiting this request. Try again in a moment.", 10);
    if (!res.ok || !res.body) throw new RpcError("PROVIDER_ERROR", PROVIDER_FAILED, undefined, `${p.name} answered ${res.status} for getProgramAccounts`);
    const scan = new AccountScan(LARGEST_KEPT, scanLimit.accounts);
    for await (const piece of res.body as unknown as AsyncIterable<Uint8Array>) scan.push(piece);
    const refusal = scan.refusal();
    if (refusal) throw new RpcError("PROVIDER_ERROR", PROVIDER_FAILED, undefined, `${p.name} on getProgramAccounts: ${refusal.message.slice(0, 300)}`);
    const found = scan.end();
    return { rows: found.largest, holding: found.holding };
  } catch (err) {
    if (err instanceof RpcError) throw err;
    if (signal.aborted) throw new RpcError("TIMEOUT", TOO_MANY);
    if (err instanceof ScanTooLong) throw new RpcError("PROVIDER_ERROR", TOO_MANY);
    const why = err instanceof ScanCut ? err.message : "could not be reached";
    throw new RpcError("PROVIDER_ERROR", PROVIDER_FAILED, undefined, `${p.name} on getProgramAccounts: ${why}`);
  } finally {
    release(p);
  }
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
  /** Every trade changes a pool. */
  pool: 10 * 1000,
  supply: 60 * 1000,
  holders: 5 * 60 * 1000,
  metadata: 60 * 60 * 1000,
} as const;
