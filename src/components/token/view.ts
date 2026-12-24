import { formatCompact, percentOf } from "@/lib/solana/format";
import type { TokenNetwork, TokenNode } from "@/lib/token/network";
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

/** What an address did in the loaded transactions, in a few words: its own swaps where it has any, plain transfers otherwise. */
export function movedText(n: TokenNode, decimals: number): string {
  const amount = (v: bigint) => formatCompact(v, decimals);
  if (n.bought > n.sold) return `Bought ${amount(n.bought - n.sold)}`;
  if (n.sold > n.bought) return `Sold ${amount(n.sold - n.bought)}`;
  if (n.bought > ZERO) return `Bought and sold ${amount(n.bought)}`;
  if (n.passThrough) return `Passed on ${amount(n.received)}`;
  return n.received >= n.sent ? `Received ${amount(n.received)}` : `Sent ${amount(n.sent)}`;
}

export function titleOf(id: string, view: TokenView): string {
  return id === view.mint ? view.symbol : nameOf(id, view.meta).title;
}
