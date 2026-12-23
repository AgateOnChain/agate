import "server-only";
import { isSolanaAddress } from "../solana/validate";
import type { CandlePlan } from "./candles";
import { createPriceReader, SourceLimitError, trendingPool, type PriceHistory } from "./price";
import { createTrendingReader, type TrendingSnapshot } from "./reader";

/**
 * The only requests Agate makes to a market data source. They run on the server,
 * carry nothing about the visitor, and need no key: GeckoTerminal's public
 * interface is free for a small number of calls per minute. The trending reader's
 * single shared copy and the price reader's budget keep Agate under it.
 */

const BASE = "https://api.geckoterminal.com/api/v2/networks/solana";
export const TRENDING_TIMEOUT_MS = 8000;
/** A page of twenty pools is about 40 KB, a thousand candles about 100 KB. Anything near this is neither. */
const MAX_BYTES = 2_000_000;

/**
 * One GET to the source. `label` names the request in errors, which go to the server's log only.
 * With `price`, a 404 is the answer "not known" (null) and a 429 is the source asking for a pause.
 */
async function request(pathAndQuery: string, label: string, fetcher: typeof fetch, timeoutMs: number, price = false): Promise<unknown> {
  const res = await fetcher(`${BASE}/${pathAndQuery}`, {
    headers: { accept: "application/json" },
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (price && res.status === 404) return null;
  if (price && res.status === 429) throw new SourceLimitError();
  if (!res.ok) throw new Error(`${label}: status ${res.status}`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error(`${label}: answer too large`);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error(`${label}: answer too large`);
  return JSON.parse(text) as unknown;
}

export async function fetchTrendingPage(page: number, fetcher: typeof fetch = fetch, timeoutMs = TRENDING_TIMEOUT_MS): Promise<unknown> {
  if (typeof page !== "number" || !Number.isInteger(page) || page < 1 || page > 10) throw new Error("trending: page out of range");
  return request(`trending_pools?duration=1h&include=base_token&page=${page}`, "trending", fetcher, timeoutMs);
}

/** A token with the pools the source lists for it. Null when the source does not know the token. */
export async function fetchTokenPools(mint: string, fetcher: typeof fetch = fetch, timeoutMs = TRENDING_TIMEOUT_MS): Promise<unknown> {
  // An address is the only thing that goes into the path, so nothing else can be asked for by way of it.
  if (!isSolanaAddress(mint)) throw new Error("price: not a mint address");
  return request(`tokens/${mint}?include=top_pools`, "price pools", fetcher, timeoutMs, true);
}

const TIMEFRAMES: Record<string, readonly number[]> = { minute: [1, 5, 15], hour: [1, 4, 12] };

/** A pool's candles in US dollars, priced for `mint` whichever side of the pool it is on. Null when the source does not know the pool. */
export async function fetchPoolCandles(pool: string, mint: string, plan: CandlePlan, fetcher: typeof fetch = fetch, timeoutMs = TRENDING_TIMEOUT_MS): Promise<unknown> {
  if (!isSolanaAddress(pool) || !isSolanaAddress(mint)) throw new Error("price: not an address");
  const { timeframe, aggregate, limit } = plan;
  if (!TIMEFRAMES[timeframe]?.includes(aggregate)) throw new Error("price: candle size out of range");
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error("price: number of candles out of range");
  return request(`pools/${pool}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}&currency=usd&token=${mint}`, "price candles", fetcher, timeoutMs, true);
}

/** What went wrong stays in the server log. The visitor gets the reader's own sentence. */
const logged = (err: unknown) => console.warn("[market] geckoterminal:", err instanceof Error ? err.message : err);

const read = createTrendingReader({
  async fetchPage(page) {
    try {
      return await fetchTrendingPage(page);
    } catch (err) {
      logged(err);
      throw err;
    }
  },
});

/** The last trending list this server read, for the pools it names. */
let lastTrending: TrendingSnapshot | null = null;

/** The tokens trending in the last hour, from a copy shared by all visitors and refreshed every five minutes. */
export async function getTrending(): Promise<TrendingSnapshot> {
  lastTrending = await read();
  return lastTrending;
}

const readPrice = createPriceReader({
  fetchPools: (mint) => fetchTokenPools(mint),
  fetchCandles: (pool, mint, plan) => fetchPoolCandles(pool, mint, plan),
  knownPool: (mint) => trendingPool(lastTrending, mint, Date.now()),
  report: logged,
});

/** A token's price history in its first-listed pool, read at most once in five minutes and within the budget for the source. */
export function getPriceHistory(mint: string): Promise<PriceHistory> {
  return readPrice(mint);
}
