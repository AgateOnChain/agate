import { getTrending } from "@/lib/market/geckoterminal";
import { MarketError } from "@/lib/market/reader";
import { TRENDING_SOURCE, type TrendingToken } from "@/lib/market/trending";
import { note } from "@/lib/server/log";
import { fail, guard, ok } from "@/lib/server/respond";

export interface TrendingResponse {
  tokens: TrendingToken[];
  /** When the source was read, in ms. */
  fetchedAt: number;
  source: { name: string; url: string };
  /** The span the ranking covers. */
  window: "1h";
}

/**
 * The tokens trending on Solana in the last hour. Market data from a third party,
 * not read from the chain: the answer always names its source and its time.
 */
export async function GET(request: Request) {
  const limited = guard(request, "trending");
  if (limited) return limited;

  try {
    const snapshot = await getTrending();
    const body: TrendingResponse = { ...snapshot, source: { ...TRENDING_SOURCE }, window: "1h" };
    return ok(body, 300);
  } catch (err) {
    if (!(err instanceof MarketError)) note("error", "[api] trending", err);
    return fail("PROVIDER_ERROR", new MarketError().message, 30);
  }
}
