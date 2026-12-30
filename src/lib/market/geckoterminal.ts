import "server-only";
import { note } from "@/lib/server/log";
import { isSolanaAddress } from "../solana/validate";
import { marketAccess, marketWays, type MarketAccess } from "./access";
import { SourceLimitError, SourceRefusedError } from "./budget";
import type { CandlePlan, Period } from "./candles";
import type { PriceHistory } from "./price";
import type { TrendingSnapshot } from "./reader";
import { createMarketSource } from "./source";
import { createWays } from "./ways";

/**
 * The only requests Agate makes to a market data source. They run on the server,
 * carry nothing about the visitor, and need no key: GeckoTerminal's public
 * interface is free for a small number of calls per minute. With a CoinGecko key
 * the same questions can go to CoinGecko, which serves the same data to that key.
 * `ways.ts` picks the way and counts the calls on each, and `source.ts` keeps this
 * server under the number `access.ts` names for all of them together.
 */

export const TRENDING_TIMEOUT_MS = 8000;
/** The answers that turn the server away: no right to ask, nothing left to spend, blocked. */
const REFUSED = [401, 402, 403];
/** A page of twenty pools is about 40 KB, a thousand candles about 100 KB. Anything near this is neither. */
const MAX_BYTES = 2_000_000;

/**
 * One GET to the source. `label` names the request in errors, which go to the server's log only.
 * A 429 is the source asking for a pause. With `unknownIsNull`, a 404 is the answer "not known" (null).
 */
async function request(pathAndQuery: string, label: string, fetcher: typeof fetch, timeoutMs: number, { base, headers }: MarketAccess, unknownIsNull = false): Promise<unknown> {
  const res = await fetcher(`${base}/${pathAndQuery}`, {
    headers: { accept: "application/json", ...headers },
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (unknownIsNull && res.status === 404) return null;
  if (res.status === 429) throw new SourceLimitError();
  if (REFUSED.includes(res.status)) throw new SourceRefusedError(label, res.status);
  if (!res.ok) throw new Error(`${label}: status ${res.status}`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error(`${label}: answer too large`);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error(`${label}: answer too large`);
  return JSON.parse(text) as unknown;
}

export async function fetchTrendingPage(page: number, fetcher: typeof fetch = fetch, timeoutMs = TRENDING_TIMEOUT_MS, access = marketAccess()): Promise<unknown> {
  if (typeof page !== "number" || !Number.isInteger(page) || page < 1 || page > 10) throw new Error("trending: page out of range");
  return request(`trending_pools?duration=1h&include=base_token&page=${page}`, "trending", fetcher, timeoutMs, access);
}

/** A token with the pools the source lists for it. Null when the source does not know the token. */
export async function fetchTokenPools(mint: string, fetcher: typeof fetch = fetch, timeoutMs = TRENDING_TIMEOUT_MS, access = marketAccess()): Promise<unknown> {
  // An address is the only thing that goes into the path, so nothing else can be asked for by way of it.
  if (!isSolanaAddress(mint)) throw new Error("price: not a mint address");
  return request(`tokens/${mint}?include=top_pools`, "price pools", fetcher, timeoutMs, access, true);
}

const TIMEFRAMES: Record<string, readonly number[]> = { minute: [1, 5, 15], hour: [1, 4, 12], day: [1] };

/** A pool's candles in US dollars, priced for `mint` whichever side of the pool it is on. Null when the source does not know the pool. */
export async function fetchPoolCandles(pool: string, mint: string, plan: CandlePlan, fetcher: typeof fetch = fetch, timeoutMs = TRENDING_TIMEOUT_MS, access = marketAccess()): Promise<unknown> {
  if (!isSolanaAddress(pool) || !isSolanaAddress(mint)) throw new Error("price: not an address");
  const { timeframe, aggregate, limit } = plan;
  if (!TIMEFRAMES[timeframe]?.includes(aggregate)) throw new Error("price: candle size out of range");
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error("price: number of candles out of range");
  return request(`pools/${pool}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}&currency=usd&token=${mint}`, "price candles", fetcher, timeoutMs, access, true);
}

/** What went wrong stays in the server log. The visitor gets the reader's own sentence. */
const logged = (err: unknown) => note("warn", "[market] geckoterminal:", err);

const { callsPerMinute, priceCallsPerMinute } = marketAccess();
const ask = createWays(marketWays(), { report: logged });
const market = createMarketSource({
  callsPerMinute,
  priceCallsPerMinute,
  fetchPage: (page) => ask((access) => fetchTrendingPage(page, fetch, TRENDING_TIMEOUT_MS, access)),
  fetchPools: (mint) => ask((access) => fetchTokenPools(mint, fetch, TRENDING_TIMEOUT_MS, access)),
  fetchCandles: (pool, mint, plan) => ask((access) => fetchPoolCandles(pool, mint, plan, fetch, TRENDING_TIMEOUT_MS, access)),
  report: logged,
});

/** The tokens trending in the last hour, from a copy shared by all visitors and refreshed every five minutes. */
export function getTrending(): Promise<TrendingSnapshot> {
  return market.getTrending();
}

/** A token's price history in one pool, read at most once in five minutes and within the count of calls for the source. */
export function getPriceHistory(mint: string, period?: Period): Promise<PriceHistory> {
  return market.getPriceHistory(mint, period);
}
