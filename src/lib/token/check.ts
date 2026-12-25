import type { Origin } from "@/lib/solana/origin";
import type { LaunchBlock } from "./launch";

/**
 * The holder check: how much of what a token's largest wallets hold sits with wallets that show no warning sign.
 *
 * It is a sum and not an opinion. Every wallet either shows one of five signs or shows none, each sign is
 * something the chain says, and the percentage is what is left after the marked wallets are taken away.
 * Nothing is weighted, so anyone can add it up again. It says nothing about the price, and a wallet with a
 * sign can be harmless.
 */

export type SignId = "creator" | "bundle" | "linked" | "bot" | "fresh";
/** In the order they are shown. */
export const SIGNS: SignId[] = ["creator", "bundle", "linked", "bot", "fresh"];

/** How many of the largest wallets are looked at. */
export const CHECK_WALLETS = 20;
/** Fewer than this say nothing about a token. */
export const CHECK_LEAST = 5;
/** A wallet counts as new for this long after its first transaction, and before it. */
export const FRESH_DAYS = 10;
/** Wallets one question may name. Five fit into the smallest envelope. */
export const ORIGINS_MAX = 5;

export interface Holding {
  address: string;
  amount: bigint;
}
export interface CheckedWallet extends Holding {
  signs: SignId[];
}
export interface HolderCheck {
  /** Whole percent, cut and not rounded. Null when too few wallets could be read. */
  clean: number | null;
  /** The wallets that were read, largest first. */
  wallets: CheckedWallet[];
  /** What they hold together, and the part of it that sits with wallets showing a sign. */
  held: bigint;
  marked: bigint;
  /** Per sign, the wallets that show it. A wallet can show several, so these can add up to more than `marked`. */
  signs: { id: SignId; amount: bigint; wallets: number }[];
  /** Wallets that belong to the check and could not be read. */
  unread: number;
  /** Whether the block the token was created in is part of the check. Without it the first two signs cannot be seen. */
  creation: boolean;
}

const ZERO = BigInt(0);
const DAY = 86_400;

export function checkHolders(holders: Holding[], origins: Record<string, Origin>, block: Pick<LaunchBlock, "signers" | "buyers"> | null, now: number): HolderCheck {
  const asked = holders.slice(0, CHECK_WALLETS);
  const read = asked.filter((h) => origins[h.address]);
  const creators = new Set(block?.signers);
  const early = new Set(block?.buyers.map((b) => b.address));

  // Two wallets are linked when the same address paid for the start of both, or when one paid for the other.
  // An address with a long history of its own pays for strangers, so it links nobody.
  const startedBy = new Map<string, string[]>();
  for (const { address } of read) {
    const { funder } = origins[address];
    if (funder && !funder.busy) startedBy.set(funder.address, [...(startedBy.get(funder.address) ?? []), address]);
  }
  const linked = new Set<string>();
  for (const [funder, started] of startedBy) {
    const group = read.some((h) => h.address === funder) ? [funder, ...started] : started;
    if (group.length > 1) for (const address of group) linked.add(address);
  }

  const wallets = read.map((h): CheckedWallet => {
    const { status, firstSeen, bot, funder } = origins[h.address];
    const shows: Record<SignId, boolean> = {
      creator: creators.has(h.address) || (!!funder && creators.has(funder.address)),
      bundle: early.has(h.address) && !creators.has(h.address),
      linked: linked.has(h.address),
      bot,
      fresh: status === "none" || (firstSeen !== null && now - firstSeen < FRESH_DAYS * DAY),
    };
    return { ...h, signs: SIGNS.filter((id) => shows[id]) };
  });
  const sum = (list: Holding[]) => list.reduce((s, w) => s + w.amount, ZERO);
  const held = sum(wallets);
  const marked = sum(wallets.filter((w) => w.signs.length > 0));
  return {
    clean: wallets.length < CHECK_LEAST || held === ZERO ? null : Number(((held - marked) * BigInt(100)) / held),
    wallets,
    held,
    marked,
    signs: SIGNS.map((id) => {
      const showing = wallets.filter((w) => w.signs.includes(id));
      return { id, amount: sum(showing), wallets: showing.length };
    }),
    unread: asked.length - read.length,
    creation: block !== null,
  };
}
