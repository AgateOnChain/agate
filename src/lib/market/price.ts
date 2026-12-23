import { TtlCache } from "../cache";
import type { MarketPool } from "./answer";
import { candlePlan, parseCandles, parseTokenPools, type Candle, type CandlePlan } from "./candles";
import { MarketError } from "./reader";

/**
 * A token's price history, read sparingly.
 *
 * The market source is used without a key, which allows about five calls a minute for
 * everything Agate asks of it. A price history costs two calls the first time, one to
 * learn which pool to draw and one for its candles, so this reader spends from a small
 * budget of its own, keeps what it learned, and tells a visitor to wait when the budget
 * is used up instead of asking anyway.
 */

export interface PriceHistory {
  mint: string;
  /** "none": the source lists no pool for this token, so there is no price to draw. */
  status: "found" | "none";
  /** The pool the candles are from. */
  pool: MarketPool | null;
  /** How the period was cut into candles. */
  plan: Pick<CandlePlan, "step" | "span" | "stepLabel" | "spanLabel"> | null;
  /** Oldest first. Empty when the pool did not trade in the period. */
  candles: Candle[];
  /** Rows of the source's answer that could not be a candle and were left out. */
  dropped: number;
  /** When the source was read, in ms. A copy served later keeps this time. */
  fetchedAt: number;
}

export const PRICE_FAILED = "The price history could not be read from GeckoTerminal just now.";

/** The budget for the minute is spent, or the source asked for a pause. Not a failure: the reading works a little later. */
export class PriceBusyError extends Error {
  /** Seconds until a reading can go through. */
  readonly retryAfter: number;
  constructor(retryAfter: number) {
    super("GeckoTerminal allows only a few readings a minute, and they are used up for the moment.");
    this.name = "PriceBusyError";
    this.retryAfter = retryAfter;
  }
}

/** Thrown by a fetcher when the source answers that it is being asked too often. */
export class SourceLimitError extends Error {
  constructor() {
    super("price: the source says it is asked too often");
    this.name = "SourceLimitError";
  }
}

/** How long a price history is served without asking again. */
export const PRICE_FRESH_MS = 5 * 60_000;
/** How old a history may be when it stands in for a source that fails or is busy. */
export const PRICE_KEEP_MS = 60 * 60_000;
/** How long the pool of a token is remembered. */
export const PRICE_POOLS_MS = 6 * 60 * 60_000;
/** How long "the source lists no pool" is believed. A new token can be listed minutes later. */
export const PRICE_NONE_MS = 10 * 60_000;
/** Calls to the source in any minute, for all price histories together. The trending list needs the rest. */
export const PRICE_CALLS_PER_MINUTE = 3;

const MINUTE = 60_000;

export interface PriceReaderOptions {
  /** The source's answer for a token with its pools, parsed as JSON. Null when the source does not know the token. */
  fetchPools(mint: string): Promise<unknown>;
  /** The source's answer for a pool's candles, priced for `mint`. Null when the source does not know the pool. */
  fetchCandles(poolAddress: string, mint: string, plan: CandlePlan): Promise<unknown>;
  /** A pool already known for this token, such as the one the trending list names. Saves the first call. */
  knownPool?: (mint: string) => MarketPool | null;
  now?: () => number;
  freshMs?: number;
  keepMs?: number;
  poolsMs?: number;
  noneMs?: number;
  /** How long a token is left alone after a reading of it failed. */
  retryMs?: number;
  /** How long nothing is asked after the source said it is asked too often. */
  pauseMs?: number;
  callsPerMinute?: number;
  /** How many tokens are remembered at once. */
  maxTokens?: number;
  /** Told what went wrong when a reading fails, for the server's log. The visitor gets a sentence of Agate's own. */
  report?: (err: unknown) => void;
}

/**
 * The pool the trending list names for a token, while that list is not older than an hour.
 * Its row on the list shows that pool's figures, so the chart draws the same pool.
 */
export function trendingPool(list: { tokens: { mint: string; pool: MarketPool }[]; fetchedAt: number } | null, mint: string, nowMs: number, keepMs = PRICE_KEEP_MS): MarketPool | null {
  if (!list || nowMs - list.fetchedAt > keepMs) return null;
  return list.tokens.find((t) => t.mint === mint)?.pool ?? null;
}

export function createPriceReader(opts: PriceReaderOptions): (mint: string) => Promise<PriceHistory> {
  const now = opts.now ?? Date.now;
  const freshMs = opts.freshMs ?? PRICE_FRESH_MS;
  const keepMs = opts.keepMs ?? PRICE_KEEP_MS;
  const poolsMs = opts.poolsMs ?? PRICE_POOLS_MS;
  const noneMs = opts.noneMs ?? PRICE_NONE_MS;
  const retryMs = opts.retryMs ?? 30_000;
  const pauseMs = opts.pauseMs ?? MINUTE;
  const callsPerMinute = opts.callsPerMinute ?? PRICE_CALLS_PER_MINUTE;
  const maxTokens = opts.maxTokens ?? 200;

  const copies = new TtlCache<PriceHistory>(maxTokens, now);
  const pools = new TtlCache<MarketPool>(maxTokens, now);
  const failed = new TtlCache<true>(maxTokens, now);
  const running = new Map<string, Promise<PriceHistory>>();
  /** When the calls of the last minute were made, oldest first. */
  const spent: number[] = [];
  let pausedUntil = -Infinity;

  /** One call to the source, if the minute still has room for it. */
  async function ask<T>(call: () => Promise<T>): Promise<T> {
    const t = now();
    if (t < pausedUntil) throw new PriceBusyError(Math.ceil((pausedUntil - t) / 1000));
    while (spent.length > 0 && t - spent[0] >= MINUTE) spent.shift();
    if (spent.length >= callsPerMinute) throw new PriceBusyError(Math.max(1, Math.ceil((spent[0] + MINUTE - t) / 1000)));
    spent.push(t);
    try {
      return await call();
    } catch (err) {
      if (!(err instanceof SourceLimitError)) throw err;
      pausedUntil = now() + pauseMs;
      throw new PriceBusyError(Math.ceil(pauseMs / 1000));
    }
  }

  async function load(mint: string): Promise<PriceHistory> {
    const fetchedAt = now();
    let pool = opts.knownPool?.(mint) ?? pools.get(mint)?.value ?? null;
    if (!pool) {
      const body = await ask(() => opts.fetchPools(mint));
      const listed = body === null ? [] : parseTokenPools(body, mint);
      if (listed.length === 0) return { mint, status: "none", pool: null, plan: null, candles: [], dropped: 0, fetchedAt };
      pool = listed[0];
      pools.set(mint, pool, poolsMs);
    }

    const address = pool.address;
    const plan = candlePlan(pool.createdAt, Math.floor(now() / 1000));
    const body = await ask(() => opts.fetchCandles(address, mint, plan));
    if (body === null) {
      // The pool is gone from the source. Ask which pool to draw the next time.
      pools.delete(mint);
      throw new Error("price: the source does not know the pool");
    }
    const { candles, dropped } = parseCandles(body, mint, plan, Math.floor(now() / 1000));
    return { mint, status: "found", pool, plan: { step: plan.step, span: plan.span, stepLabel: plan.stepLabel, spanLabel: plan.spanLabel }, candles, dropped, fetchedAt };
  }

  /**
   * What stands in when the source cannot be asked: the last history, while it is kept.
   * "No pool" is kept for its own short time only, so it never stands in past it: the token may have a pool by now.
   */
  const last = (mint: string): PriceHistory | null => copies.get(mint)?.value ?? null;

  return async function read(mint: string): Promise<PriceHistory> {
    const held = copies.get(mint)?.value;
    if (held && (held.status === "none" || now() - held.fetchedAt < freshMs)) return held;
    if (failed.get(mint)) {
      const stale = last(mint);
      if (stale) return stale;
      throw new MarketError(PRICE_FAILED);
    }

    let job = running.get(mint);
    if (!job) {
      job = load(mint)
        .then(
          (fresh) => {
            copies.set(mint, fresh, fresh.status === "none" ? noneMs : keepMs);
            return fresh;
          },
          (err: unknown) => {
            const busy = err instanceof PriceBusyError;
            if (!busy) {
              failed.set(mint, true, retryMs);
              opts.report?.(err);
            }
            const stale = last(mint);
            if (stale) return stale;
            throw busy ? err : new MarketError(PRICE_FAILED);
          },
        )
        .finally(() => {
          running.delete(mint);
        });
      running.set(mint, job);
    }
    return job;
  };
}
