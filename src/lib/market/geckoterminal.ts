import "server-only";
import { createTrendingReader, type TrendingSnapshot } from "./reader";

/**
 * The only request Agate makes to a market data source. It runs on the server,
 * carries nothing about the visitor, and needs no key: GeckoTerminal's public
 * interface is free for a small number of calls per minute, which the reader's
 * single shared copy keeps Agate well under.
 */

const ENDPOINT = "https://api.geckoterminal.com/api/v2/networks/solana/trending_pools";
export const TRENDING_TIMEOUT_MS = 8000;
/** A page of twenty pools is about 40 KB. Anything near this is not that page. */
const MAX_BYTES = 2_000_000;

export async function fetchTrendingPage(page: number, fetcher: typeof fetch = fetch, timeoutMs = TRENDING_TIMEOUT_MS): Promise<unknown> {
  if (typeof page !== "number" || !Number.isInteger(page) || page < 1 || page > 10) throw new Error("trending: page out of range");
  const res = await fetcher(`${ENDPOINT}?duration=1h&include=base_token&page=${page}`, {
    headers: { accept: "application/json" },
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`trending: status ${res.status}`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error("trending: answer too large");
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error("trending: answer too large");
  return JSON.parse(text) as unknown;
}

const read = createTrendingReader({
  async fetchPage(page) {
    try {
      return await fetchTrendingPage(page);
    } catch (err) {
      // What went wrong stays in the server log. The visitor gets the reader's own sentence.
      console.warn("[market] geckoterminal:", err instanceof Error ? err.message : err);
      throw err;
    }
  },
});

/** The tokens trending in the last hour, from a copy shared by all visitors and refreshed every five minutes. */
export function getTrending(): Promise<TrendingSnapshot> {
  return read();
}
