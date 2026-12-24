import { formatCompact, shareText } from "@/lib/solana/format";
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

/** What an address did in the loaded transactions, in a few words: its own swaps where it has any, plain transfers otherwise. */
export function movedText(n: TokenNode, decimals: number): string {
  const amount = (v: bigint) => formatCompact(v, decimals);
  if (n.bought > n.sold) return `Bought ${amount(n.bought - n.sold)}`;
  if (n.sold > n.bought) return `Sold ${amount(n.sold - n.bought)}`;
  if (n.bought > ZERO) return `Bought and sold ${amount(n.bought)}`;
  if (n.passThrough) return `Passed on ${amount(n.received)}`;
  return n.received >= n.sent ? `Received ${amount(n.received)}` : `Sent ${amount(n.sent)}`;
}

/**
 * The label of an address in the picture. What it holds comes first, as a share of the supply, because one line
 * is all a crowded picture has room for. A balance that was not read is never replaced by a guess: then the name
 * leads, and the second line says what the address moved.
 */
export function labelOf(n: TokenNode, view: TokenView): { title: string; sub: string; named?: boolean; short?: string } {
  if (n.tier === "core") return { title: view.symbol, sub: "" };
  const { title: name, named } = nameOf(n.id, view.meta);
  if (n.balance === null) return { title: name, sub: n.txCount === 0 ? "" : n.tier === "hub" ? `Moved ${formatCompact(n.received + n.sent, view.decimals)}` : movedText(n, view.decimals) };
  if (n.balance === ZERO) return { title: name, sub: "Holds none" };
  const share = shareText(n.balance, view.supply);
  if (share !== null && !share.startsWith("under")) return { title: share, sub: name, named };
  const amount = formatCompact(n.balance, view.decimals);
  return { title: `${amount} ${view.symbol}`, short: amount, sub: name, named };
}

export function titleOf(id: string, view: TokenView): string {
  return id === view.mint ? view.symbol : nameOf(id, view.meta).title;
}
