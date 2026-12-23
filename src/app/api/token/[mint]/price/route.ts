import type { NextRequest } from "next/server";
import { MARKET_SOURCE } from "@/lib/market/answer";
import { getPriceHistory } from "@/lib/market/geckoterminal";
import { PRICE_FAILED, PRICE_FRESH_MS, PriceBusyError, type PriceHistory } from "@/lib/market/price";
import { MarketError } from "@/lib/market/reader";
import { isSolanaAddress } from "@/lib/solana/validate";
import { fail, guard, ok } from "@/lib/server/respond";

export type PriceResponse = PriceHistory & { source: { name: string; url: string } };

/** Seconds a shared cache may keep a history that is no longer fresh and only stands in for the source. */
const STAND_IN_SECONDS = 30;

/**
 * A token's price history as candles from one pool: the pool the source lists first, or
 * the one the token's row on the trending list is taken from. Market data from a third
 * party, not read from the chain: the answer always names its source, its pool and its
 * time. The source allows few calls, so this route can answer "wait".
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/token/[mint]/price">) {
  const limited = guard(request, "price");
  if (limited) return limited;
  const { mint } = await ctx.params;
  if (!isSolanaAddress(mint)) return fail("INVALID_INPUT", "This is not a valid Solana address.");

  try {
    const history = await getPriceHistory(mint);
    const body: PriceResponse = { ...history, source: { ...MARKET_SOURCE } };
    // A shared cache takes the answer for fresh only as long as this server would: until it is five minutes old.
    const left = Math.ceil((history.fetchedAt + PRICE_FRESH_MS - Date.now()) / 1000);
    return ok(body, Math.max(STAND_IN_SECONDS, Math.min(left, PRICE_FRESH_MS / 1000)));
  } catch (err) {
    if (err instanceof PriceBusyError) return fail("PROVIDER_LIMIT", err.message, err.retryAfter);
    if (!(err instanceof MarketError)) console.error("[api] price", err);
    return fail("PROVIDER_ERROR", PRICE_FAILED, 30);
  }
}
