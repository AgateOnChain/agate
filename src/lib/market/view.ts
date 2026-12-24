import { timeAgo } from "../solana/format";
import type { TrendingToken } from "./trending";

/** How the trending list is put into words and proportions. */

/** The buyers' part of everyone who traded in the hour, from 0 to 1. Null when a count is missing or nobody traded. */
export function buyerShare(buyers: number | null, sellers: number | null): number | null {
  if (buyers === null || sellers === null) return null;
  const all = buyers + sellers;
  return all > 0 ? buyers / all : null;
}

/** Which pool a token's figures are from: the pair and the exchange. */
export function poolWhere(pool: TrendingToken["pool"]): string {
  return `${pool.pair || "Pool"} on ${pool.dex}`;
}

/** How long that pool has been open. A pool a few hours old is a different thing from one that has traded for months. */
export function poolAge(pool: TrendingToken["pool"], nowMs: number): string {
  return pool.createdAt === null ? "Not reported" : timeAgo(pool.createdAt, nowMs / 1000);
}

/** How long ago the list was read from its source. */
export function readAgo(fetchedAtMs: number, nowMs: number): string {
  return timeAgo(fetchedAtMs / 1000, nowMs / 1000);
}

/**
 * Tokens of the trending list whose ticker or name matches what was typed, best match first.
 * Only this list is searched: names on Solana are not unique, so a token outside it is opened by its mint.
 */
export function matchTrending(tokens: TrendingToken[], query: string): TrendingToken[] {
  const q = query.trim().toLowerCase().replace(/^\$/, "");
  if (!q) return [];
  const score = (t: TrendingToken) => {
    const name = t.name.toLowerCase();
    const symbol = t.symbol.toLowerCase();
    if (symbol === q || name === q) return 3;
    if (symbol.startsWith(q) || name.startsWith(q)) return 2;
    return symbol.includes(q) || name.includes(q) ? 1 : 0;
  };
  return tokens
    .map((t) => ({ t, s: score(t) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.t.rank - b.t.rank)
    .map((x) => x.t);
}
