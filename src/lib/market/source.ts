import { createCallBudget, MARKET_CALLS_PER_MINUTE, SOURCE_PAUSE_MS, SourceLimitError } from "./budget";
import type { CandlePlan, Period } from "./candles";
import { createPriceReader, trendingPool, type PriceHistory } from "./price";
import { createTrendingReader, type TrendingSnapshot } from "./reader";

/**
 * Everything Agate asks of the market source, behind one count.
 *
 * The trending list and the price histories each have a reader of their own. Without a
 * key the source allows about five calls a minute for all of them together, so every
 * call either reader sends is counted here. Price histories take at most three of the
 * five, which leaves the list two: enough for its first pages. A third page that finds
 * the minute used up is left out, and the list shows what the first two held.
 */

export interface MarketSourceOptions {
  /** One page of the pools trending in the last hour, parsed as JSON. Rejects when the source cannot be read. */
  fetchPage(page: number): Promise<unknown>;
  /** The source's answer for a token with its pools. Null when the source does not know the token. */
  fetchPools(mint: string): Promise<unknown>;
  /** The source's answer for a pool's candles, priced for `mint`. Null when the source does not know the pool. */
  fetchCandles(poolAddress: string, mint: string, plan: CandlePlan): Promise<unknown>;
  now?: () => number;
  /** Calls let out in any minute, for the list and the price histories together. Five without a key. */
  callsPerMinute?: number;
  /** How many of them price histories may take. Three without a key. */
  priceCallsPerMinute?: number;
  /** Told what went wrong when a request fails, for the server's log. The visitor gets a sentence of Agate's own. */
  report?: (err: unknown) => void;
}

export interface MarketSource {
  /** The tokens trending in the last hour, from a copy shared by all visitors and refreshed every five minutes. */
  getTrending(): Promise<TrendingSnapshot>;
  /** A token's price history in one pool, each period read at most once in five minutes. Without a period the age of the pool decides. */
  getPriceHistory(mint: string, period?: Period): Promise<PriceHistory>;
}

export function createMarketSource(opts: MarketSourceOptions): MarketSource {
  const now = opts.now ?? Date.now;
  const budget = createCallBudget(opts.callsPerMinute ?? MARKET_CALLS_PER_MINUTE, now);

  const readTrending = createTrendingReader({
    now,
    async fetchPage(page) {
      try {
        if (budget.wait() > 0) throw new Error("trending: no call left in this minute");
        budget.count();
        return await opts.fetchPage(page);
      } catch (err) {
        if (err instanceof SourceLimitError) budget.pause(SOURCE_PAUSE_MS);
        opts.report?.(err);
        throw err;
      }
    },
  });

  /** The last trending list this server read, for the pools it names. */
  let lastTrending: TrendingSnapshot | null = null;

  const readPrice = createPriceReader({
    now,
    budget,
    callsPerMinute: opts.priceCallsPerMinute,
    fetchPools: opts.fetchPools,
    fetchCandles: opts.fetchCandles,
    // A token's row on the list shows the figures of one pool, so its chart draws that pool.
    knownPool: (mint) => trendingPool(lastTrending, mint, now()),
    report: opts.report,
  });

  return {
    async getTrending() {
      lastTrending = await readTrending();
      return lastTrending;
    },
    getPriceHistory: (mint, period) => readPrice(mint, period),
  };
}
