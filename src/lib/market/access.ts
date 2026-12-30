import { MARKET_CALLS_PER_MINUTE } from "./budget";

/**
 * How the market source is asked: without a key, or with a CoinGecko key that only the server holds.
 * `ways.ts` decides which of the two a question takes.
 *
 * GeckoTerminal's keyless interface is shared by everyone who sends from the same address and is not
 * meant for a launched product. CoinGecko serves the same data, in the same shape, under `/onchain`
 * to a key, with a limit that belongs to that key alone.
 */
export interface MarketAccess {
  /** Where the questions about Solana go, without a slash at the end. */
  base: string;
  /** Sent with every question. Holds the key when there is one, so it never goes into an address or a log. */
  headers: Record<string, string>;
  keyed: boolean;
  /** Calls this server lets out in any minute, for the trending list and all price histories together. */
  callsPerMinute: number;
  /** How many of them price histories may take. The list keeps two, enough for its first pages. */
  priceCallsPerMinute: number;
}

/** What a free key of CoinGecko allowed when this was written. A plan that allows more is named with COINGECKO_CALLS_PER_MINUTE. */
export const KEYED_CALLS_PER_MINUTE = 30;
/** No setting raises the count past this. */
const MOST_CALLS_PER_MINUTE = 500;
/** The calls a minute that stay with the trending list. */
const LIST_SHARE = 2;

type Env = Record<string, string | undefined>;

const share = (callsPerMinute: number) => ({ callsPerMinute, priceCallsPerMinute: Math.max(1, callsPerMinute - LIST_SHARE) });

export function marketAccess(env: Env = process.env): MarketAccess {
  const key = env.COINGECKO_API_KEY?.trim();
  if (!key) {
    return { base: "https://api.geckoterminal.com/api/v2/networks/solana", headers: {}, keyed: false, ...share(MARKET_CALLS_PER_MINUTE) };
  }
  const paid = env.COINGECKO_API_PLAN?.trim().toLowerCase() === "pro";
  const asked = Number(env.COINGECKO_CALLS_PER_MINUTE?.trim() || NaN);
  const calls = Number.isInteger(asked) && asked >= 1 ? Math.min(asked, MOST_CALLS_PER_MINUTE) : KEYED_CALLS_PER_MINUTE;
  return {
    base: `https://${paid ? "pro-api" : "api"}.coingecko.com/api/v3/onchain/networks/solana`,
    headers: { [paid ? "x-cg-pro-api-key" : "x-cg-demo-api-key"]: key },
    keyed: true,
    ...share(calls),
  };
}

/**
 * The ways to ask, in the order they are tried. A free key allows so many calls in a month that a list read
 * all day would use them up, so the open interface goes first and the key helps out. A paid key is asked alone.
 */
export function marketWays(env: Env = process.env): MarketAccess[] {
  const access = marketAccess(env);
  const paid = access.keyed && env.COINGECKO_API_PLAN?.trim().toLowerCase() === "pro";
  return access.keyed && !paid ? [marketAccess({}), access] : [access];
}
