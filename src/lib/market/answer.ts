import { isSolanaAddress } from "../solana/validate";

/**
 * Reading the market source's answers field by field. Nothing in an answer is
 * trusted: a value of the wrong kind reads as missing, and text that anyone
 * can set, such as the name of a pair, is cleaned before it is shown.
 */

/**
 * Whose figures these are. Shown directly under everything that is drawn from them as
 * "Source: GeckoTerminal", linked to this address: that is one of the forms the source's
 * attribution guide accepts, and the reader should know whose figures they are.
 */
export const MARKET_SOURCE = { name: "GeckoTerminal", url: "https://www.geckoterminal.com" } as const;

export type Json = Record<string, unknown>;
export const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
export const field = (v: unknown, key: string): unknown => (isObject(v) ? v[key] : undefined);

/** Control characters, zero-width characters and the overrides that reverse the direction of text. */
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

export function text(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return v.slice(0, 400).replace(/[\t\n\r]/g, " ").replace(UNSAFE, "").replace(/\s+/g, " ").trim().slice(0, max);
}

/** A number the source reported as text or as a number. Null unless it is finite and not below `min`. */
export function figure(v: unknown, min = 0): number | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  if (typeof v === "string" && v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= min ? n : null;
}

export function count(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null;
}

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

/** The mint on one side of a pool, or null when the answer does not name one on Solana. */
export function sideOf(pool: unknown, side: "base_token" | "quote_token"): string | null {
  const id = field(field(field(field(pool, "relationships"), side), "data"), "id");
  return typeof id === "string" && id.startsWith("solana_") ? id.slice("solana_".length) : null;
}

export function dexName(pool: unknown): string {
  const id = field(field(field(field(pool, "relationships"), "dex"), "data"), "id");
  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)) return "an exchange";
  return DEX_NAMES[id] ?? id;
}

/** A pool as Agate names it: where it is, what trades in it, on which exchange and since when. */
export interface MarketPool {
  address: string;
  /** The pair as the source writes it, such as "AMBR / SOL". */
  pair: string;
  dex: string;
  /** When the pool opened, in seconds. Null when the source gave no usable time. */
  createdAt: number | null;
}

/** Reads one pool of an answer. Null when it has no address that could be an account on Solana. */
export function poolOf(pool: unknown): MarketPool | null {
  const attrs = field(pool, "attributes");
  const address = field(attrs, "address");
  if (typeof address !== "string" || !isSolanaAddress(address)) return null;
  const openedText = field(attrs, "pool_created_at");
  const opened = typeof openedText === "string" ? Date.parse(openedText) : NaN;
  return { address, pair: text(field(attrs, "name"), 40), dex: dexName(pool), createdAt: Number.isFinite(opened) ? Math.floor(opened / 1000) : null };
}
