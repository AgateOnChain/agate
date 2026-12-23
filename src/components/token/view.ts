import { percentOf } from "@/lib/solana/format";
import type { TokenNetwork } from "@/lib/token/network";
import { nameOf } from "../roots/naming";
import type { Meta } from "../roots/useRoots";

/** What every part of the token view needs to name and count things. */
export interface TokenView {
  mint: string;
  symbol: string;
  decimals: number;
  /** Total supply in base units. Null until the mint was read. */
  supply: bigint | null;
  net: TokenNetwork;
  meta: Meta;
}

const ZERO = BigInt(0);

/** A share of the supply as text, without trailing zeros. */
export function shareText(amount: bigint, supply: bigint | null): string | null {
  if (supply === null) return null;
  const p = percentOf(amount, supply, 2);
  if (p === null) return null;
  const short = p.replace(/\.?0+$/, "") || "0";
  // Something is not nothing: a balance too small for two decimals still shows.
  return short === "0" && amount > ZERO ? "under 0.01%" : `${short}%`;
}

export function titleOf(id: string, view: TokenView): string {
  return id === view.mint ? view.symbol : nameOf(id, view.meta).title;
}
