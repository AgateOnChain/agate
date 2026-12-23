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
