import { isSolanaAddress } from "../solana/validate";
import { count, field, figure, isObject, MARKET_SOURCE, poolOf, sideOf, text, type Json, type MarketPool } from "./answer";

/**
 * The tokens trading hottest on Solana in the last hour, read from GeckoTerminal's
 * list of trending pools.
 *
 * This is market data from a third party, not something Agate reads from the
 * chain. Every field is checked before it is shown: an answer of an unexpected
 * shape yields an empty list, a figure that is missing stays empty, and names,
 * which anyone can give a token, are treated as untrusted text.
 */

export interface TrendingToken {
  /** Position in the list, from 1. */
  rank: number;
  mint: string;
  /** What the token calls itself. Not checked against anything. */
  name: string;
  symbol: string;
  /** The pool the figures below are from: the token's best-ranked pool in the list. */
  pool: MarketPool;
  /** As reported, in US dollars. Null when the source gave no usable number. */
  priceUsd: number | null;
  /** Price change over the last hour in percent. */
  change1h: number | null;
  volume1hUsd: number | null;
  /** Distinct addresses that bought and sold in that pool in the last hour, as the source counts them. */
  buyers1h: number | null;
  sellers1h: number | null;
  /** Value of both sides of the pool. */
  liquidityUsd: number | null;
  /** Price times total supply. */
  fdvUsd: number | null;
  /** How many pools of this token are in the trending list. */
  pools: number;
}

export const TRENDING_LIMIT = 10;

/** Where the list is from. */
export const TRENDING_SOURCE = MARKET_SOURCE;

/** What tokens are priced in. A pool is listed under its other side, never under these. */
const QUOTE_ASSETS = new Set([
  "So11111111111111111111111111111111111111112", // wrapped SOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

/**
 * Turns pages of GeckoTerminal's trending pools into a list of tokens: each token once,
 * at the place of its best-ranked pool, with that pool's figures.
 */
export function parseTrending(pages: unknown[], limit = TRENDING_LIMIT): TrendingToken[] {
  const out: TrendingToken[] = [];
  const at = new Map<string, TrendingToken>();
  const skipped = new Set<string>();

  for (const body of Array.isArray(pages) ? pages : []) {
    const pools = field(body, "data");
    if (!Array.isArray(pools)) continue;
    const tokens = new Map<string, Json>();
    const included = field(body, "included");
    for (const item of Array.isArray(included) ? included : []) {
      const attrs = field(item, "attributes");
      const address = field(attrs, "address");
      if (field(item, "type") === "token" && isObject(attrs) && typeof address === "string") tokens.set(address, attrs);
    }

    for (const pool of pools) {
      const mint = sideOf(pool, "base_token");
      if (!mint || skipped.has(mint)) continue;
      const listed = at.get(mint);
      if (listed) {
        listed.pools += 1;
        continue;
      }
      // Pools of a token that came too late for the list are not counted for anyone.
      if (out.length >= limit) continue;

      const attrs = field(pool, "attributes");
      const token = tokens.get(mint);
      const place = poolOf(pool);
      const symbol = text(token?.symbol, 16);
      const name = text(token?.name, 40) || symbol;
      if (!token || !name || QUOTE_ASSETS.has(mint) || !isSolanaAddress(mint) || !place) {
        // Remember only what can never be listed. A token missing from one page may be complete on the next.
        if (QUOTE_ASSETS.has(mint) || !isSolanaAddress(mint)) skipped.add(mint);
        continue;
      }

      const hour = field(field(attrs, "transactions"), "h1");
      const row: TrendingToken = {
        rank: out.length + 1,
        mint,
        name,
        symbol: symbol || name.slice(0, 16),
        pool: place,
        priceUsd: figure(field(attrs, "base_token_price_usd")),
        change1h: figure(field(field(attrs, "price_change_percentage"), "h1"), -100),
        volume1hUsd: figure(field(field(attrs, "volume_usd"), "h1")),
        buyers1h: count(field(hour, "buyers")),
        sellers1h: count(field(hour, "sellers")),
        liquidityUsd: figure(field(attrs, "reserve_in_usd")),
        fdvUsd: figure(field(attrs, "fdv_usd")),
        pools: 1,
      };
      out.push(row);
      at.set(mint, row);
    }
  }
  return out;
}
