import { percentOf } from "@/lib/solana/format";
import type { AccountKind } from "@/lib/solana/types";

/**
 * The largest accounts of a token, grouped by who owns them.
 *
 * A node reports the 20 largest token accounts, not the 20 largest holders:
 * one owner can have several accounts, and many of the largest belong to
 * programs (pools, vaults, bonding curves) that hold tokens for many users.
 * So accounts are merged per owner, program-held owners are marked, and every
 * share is a share of the total supply.
 */

export interface LargestAccount {
  account: string;
  owner: string | null;
  amount: string;
}

export interface HolderGroup {
  /** The owner, or null when the node did not report one. */
  owner: string | null;
  accounts: string[];
  amount: bigint;
  /** Share of the total supply, null when the supply is zero. */
  share: string | null;
  /** True when the owner is an address only a program can sign for. */
  programHeld: boolean;
}

export interface Concentration {
  groups: HolderGroup[];
  /** Tokens in all listed accounts together. */
  listed: bigint;
  /** Shares of the total supply held by the largest owners among the listed accounts. */
  top1: string | null;
  top5: string | null;
  top10: string | null;
  all: string | null;
  /** Share of the total supply in listed accounts whose owner is program-held. */
  programHeld: string | null;
}

const ZERO = BigInt(0);
/** Accounts only a program can move tokens out of. */
export const PROGRAM_KINDS = new Set<AccountKind>(["pda", "program-account", "program"]);

export function concentration(rows: LargestAccount[], supply: bigint, owners: Record<string, { kind: AccountKind }>, digits = 2): Concentration {
  const byOwner = new Map<string, HolderGroup>();
  for (const row of rows) {
    const amount = BigInt(row.amount);
    const key = row.owner ?? `account:${row.account}`;
    const hit = byOwner.get(key);
    if (hit) {
      hit.accounts.push(row.account);
      hit.amount += amount;
    } else {
      byOwner.set(key, { owner: row.owner, accounts: [row.account], amount, share: null, programHeld: !!row.owner && PROGRAM_KINDS.has(owners[row.owner]?.kind) });
    }
  }
  const groups = [...byOwner.values()].sort((a, b) => (a.amount === b.amount ? 0 : a.amount > b.amount ? -1 : 1));
  for (const g of groups) g.share = percentOf(g.amount, supply, digits);
  const sum = (list: HolderGroup[]) => list.reduce((s, g) => s + g.amount, ZERO);
  const listed = sum(groups);
  return {
    groups,
    listed,
    top1: percentOf(sum(groups.slice(0, 1)), supply, digits),
    top5: percentOf(sum(groups.slice(0, 5)), supply, digits),
    top10: percentOf(sum(groups.slice(0, 10)), supply, digits),
    all: percentOf(listed, supply, digits),
    programHeld: percentOf(sum(groups.filter((g) => g.programHeld)), supply, digits),
  };
}

/**
 * How many of the largest owners a picture draws. Each of them carries its share, so there are fewer where
 * many other addresses are in the picture too. The number changes in steps: a single new trade rarely moves
 * an owner in or out. The list beside the picture has all that were read.
 */
export function ownersDrawn(others: number, compact: boolean): number {
  const { most, least, free, step } = compact ? { most: 8, least: 5, free: 8, step: 1 } : { most: 40, least: 20, free: 16, step: 4 };
  return Math.max(least, most - Math.ceil(Math.max(0, others - free) / 8) * step);
}
