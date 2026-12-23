import type { Candle } from "@/lib/market/candles";

/**
 * Answers of the market source, written by hand in the shape it documents.
 * Nothing here is recorded, and no address but wrapped SOL's belongs to a real token:
 * the source's terms do not allow keeping copies of its data.
 */
export const MINT = "6eGWXAd1R5BcFkmwnLrMYX4Cg9nLFYheqwts3Hf4bqQE";
export const OTHER = "BCemL8A98TcNxjvG8ToKwPK1t78JJHCZ9wpoE2RCkMgo";
export const WSOL = "So11111111111111111111111111111111111111112";
export const POOL_A = "7pkbvQujXd9jHQ3ahutoHAyemCKfUyB2pUY8z7agCtaF";
export const POOL_B = "BHGZMJmzzyqegQjhWwm3iax7vrtNuiZaLhrg2rxUCLCu";
export const POOL_C = "FVeC346DpqD6GRcTJfHX2E8hqfAxTpAmMZjEW78pGvKz";

export const HOUR = 3600;
/** The moment the tests take for "now", in seconds. */
export const NOW = Date.UTC(2026, 11, 23, 12, 0, 0) / 1000;

export interface PoolSpec {
  address: string;
  base: string;
  quote: string;
  name?: unknown;
  dex?: unknown;
  opened?: unknown;
}

export const pool = (p: PoolSpec) => ({
  id: `solana_${p.address}`,
  type: "pool",
  attributes: { address: p.address, name: p.name ?? "AMBR / SOL", pool_created_at: p.opened ?? "2026-03-14T09:26:53Z", reserve_in_usd: "910000.25" },
  relationships: {
    base_token: { data: { id: `solana_${p.base}`, type: "token" } },
    quote_token: { data: { id: `solana_${p.quote}`, type: "token" } },
    dex: { data: { id: p.dex ?? "orca", type: "dex" } },
  },
});
export type PoolItem = ReturnType<typeof pool>;

/** The source's answer for one token with its pools, the pools listed in `order`. */
export const tokenAnswer = (pools: PoolItem[], order: string[] = pools.map((p) => p.id), mint = MINT) => ({
  data: { id: `solana_${mint}`, type: "token", attributes: { address: mint, name: "Amber Test", symbol: "AMBR" }, relationships: { top_pools: { data: order.map((id) => ({ id, type: "pool" })) } } },
  included: pools,
});

/** The source's answer for candles: rows as it sends them, newest first. `base` is the token the prices are for. */
export const candleAnswer = (rows: unknown[], base: unknown = MINT) => ({
  data: { id: "made-up", type: "ohlcv_request_response", attributes: { ohlcv_list: rows } },
  meta: { base: { address: base, name: "Amber Test", symbol: "AMBR" }, quote: { address: WSOL, name: "Wrapped SOL", symbol: "SOL" } },
});

/** `count` candles of `step` seconds ending just before `end`, newest first as the source sends them: a slow climb from one dollar. */
export const climb = (count: number, step = HOUR, end = NOW): Candle[] =>
  Array.from({ length: count }, (_, i) => {
    const n = count - 1 - i;
    const open = 1 + n * 0.01;
    return [end - (i + 1) * step, open, open + 0.02, open - 0.005, open + 0.01, 100 + n] as Candle;
  });
