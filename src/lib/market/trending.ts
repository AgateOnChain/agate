import { isSolanaAddress } from "../solana/validate";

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
  pool: { address: string; pair: string; dex: string; createdAt: number | null };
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

/**
 * Where the list is from. Shown directly under every list as "Source: GeckoTerminal", linked to
 * this address: that is one of the forms the source's attribution guide accepts, and the reader
 * should know whose figures these are.
 */
export const TRENDING_SOURCE = { name: "GeckoTerminal", url: "https://www.geckoterminal.com" } as const;

/** What tokens are priced in. A pool is listed under its other side, never under these. */
const QUOTE_ASSETS = new Set([
  "So11111111111111111111111111111111111111112", // wrapped SOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

const DEX_NAMES: Record<string, string> = {
  pumpswap: "PumpSwap",
  "pump-fun": "pump.fun",
  raydium: "Raydium",
  "raydium-clmm": "Raydium CLMM",
  "raydium-launchlab": "Raydium LaunchLab",
  orca: "Orca",
  meteora: "Meteora",
  "meteora-damm-v2": "Meteora DAMM v2",
  "meteora-dbc": "Meteora DBC",
  humidifi: "HumidiFi",
  zerofi: "ZeroFi",
  "pancakeswap-v3-solana": "PancakeSwap",
};

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const field = (v: unknown, key: string): unknown => (isObject(v) ? v[key] : undefined);

/** Control characters, zero-width characters and the overrides that reverse the direction of text. */
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

function text(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return v.slice(0, 400).replace(/[\t\n\r]/g, " ").replace(UNSAFE, "").replace(/\s+/g, " ").trim().slice(0, max);
}

/** A number the source reported as text or as a number. Null unless it is finite and not below `min`. */
function figure(v: unknown, min = 0): number | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  if (typeof v === "string" && v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= min ? n : null;
}

function count(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null;
}

function tokenId(pool: unknown): string | null {
  const id = field(field(field(field(pool, "relationships"), "base_token"), "data"), "id");
  return typeof id === "string" && id.startsWith("solana_") ? id.slice("solana_".length) : null;
}

function dexName(pool: unknown): string {
  const id = field(field(field(field(pool, "relationships"), "dex"), "data"), "id");
  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)) return "an exchange";
  return DEX_NAMES[id] ?? id;
}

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
      const mint = tokenId(pool);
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
      const address = field(attrs, "address");
      const symbol = text(token?.symbol, 16);
      const name = text(token?.name, 40) || symbol;
      if (!token || !name || QUOTE_ASSETS.has(mint) || !isSolanaAddress(mint) || typeof address !== "string" || !isSolanaAddress(address)) {
        // Remember only what can never be listed. A token missing from one page may be complete on the next.
        if (QUOTE_ASSETS.has(mint) || !isSolanaAddress(mint)) skipped.add(mint);
        continue;
      }

      const hour = field(field(attrs, "transactions"), "h1");
      const opened = typeof field(attrs, "pool_created_at") === "string" ? Date.parse(field(attrs, "pool_created_at") as string) : NaN;
      const row: TrendingToken = {
        rank: out.length + 1,
        mint,
        name,
        symbol: symbol || name.slice(0, 16),
        pool: { address, pair: text(field(attrs, "name"), 40), dex: dexName(pool), createdAt: Number.isFinite(opened) ? Math.floor(opened / 1000) : null },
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
