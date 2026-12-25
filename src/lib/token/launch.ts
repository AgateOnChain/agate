import type { ParsedTx } from "../solana/types";
import type { BalanceRow } from "./balances";

/**
 * Who bought a token in the block it was created in.
 *
 * A token launched on a bonding curve is minted to the curve's account, and
 * every early purchase is a transfer out of that account. Whoever is left with
 * tokens by the block of the creation itself had the purchase prepared before
 * the token existed: in the creation transaction, or in transactions sent
 * together with it. Launch tools call the share bought that way the bundle.
 *
 * That is a fact about one block. It does not say who controls an address, and
 * it does not connect the buyers with each other.
 */

export interface LaunchBuyer {
  address: string;
  /** What the block left this address with, base units. Always above zero. */
  bought: string;
  /** The token accounts of this address the block touched: where its balance can be read now. */
  accounts: string[];
  /** Whether this address signed the transaction that created the token. */
  signedCreation: boolean;
}

export interface LaunchBlock {
  mint: string;
  slot: number;
  blockTime: number | null;
  /** Signature of the transaction that minted the supply. */
  creation: string;
  /** Who signed the creation. The new mint signs its own creation and is left out. */
  signers: string[];
  /** Base units minted in the creation transaction. */
  minted: string;
  /** Largest first. */
  buyers: LaunchBuyer[];
  /** Sum over the buyers, base units. */
  bought: string;
  /** Transactions of the block among those given, and how many of them failed. */
  txs: number;
  failed: number;
}

const ZERO = BigInt(0);

/** The rows of the oldest block in a list given oldest first. */
export function firstBlock<T extends { slot: number }>(oldestFirst: T[]): T[] {
  const first = oldestFirst[0];
  if (!first) return [];
  const end = oldestFirst.findIndex((r) => r.slot !== first.slot);
  return end === -1 ? oldestFirst.slice() : oldestFirst.slice(0, end);
}

/**
 * Reads the block in which `mint` was created out of the oldest transactions
 * of its bonding-curve account. Returns null when none of them minted it.
 *
 * Amounts are the change of an owner's balance over the block, so a purchase
 * split over several transactions counts once, and an address that bought and
 * sold again within the block counts with what it kept.
 */
export function readLaunchBlock(txs: ParsedTx[], mint: string, curve: string): LaunchBlock | null {
  const creation = txs.find((tx) => tx.status === "success" && tx.movements.some((m) => m.kind === "mint" && m.asset === mint));
  if (!creation) return null;

  let minted = ZERO;
  for (const m of creation.movements) if (m.kind === "mint" && m.asset === mint) minted += BigInt(m.amount);

  const inBlock = txs.filter((tx) => tx.slot === creation.slot);
  const suffix = ":" + mint;
  const change = new Map<string, bigint>();
  const accounts = new Map<string, Set<string>>();
  for (const tx of inBlock) {
    if (tx.status !== "success") continue;
    for (const [key, value] of Object.entries(tx.tokenChanges)) {
      if (!key.endsWith(suffix)) continue;
      const owner = key.slice(0, -suffix.length);
      change.set(owner, (change.get(owner) ?? ZERO) + BigInt(value));
    }
    for (const [account, a] of Object.entries(tx.tokenAccounts)) {
      if (a.mint !== mint || !a.owner) continue;
      let set = accounts.get(a.owner);
      if (!set) accounts.set(a.owner, (set = new Set()));
      set.add(account);
    }
  }

  const signers = creation.signers.filter((s) => s !== mint);
  const buyers: (LaunchBuyer & { amount: bigint })[] = [];
  for (const [address, amount] of change) {
    if (amount <= ZERO || address === curve || address === mint) continue;
    buyers.push({ address, amount, bought: amount.toString(), accounts: [...(accounts.get(address) ?? [])].sort(), signedCreation: signers.includes(address) });
  }
  buyers.sort((a, b) => (a.amount !== b.amount ? (a.amount > b.amount ? -1 : 1) : a.address < b.address ? -1 : 1));

  return {
    mint,
    slot: creation.slot,
    blockTime: creation.blockTime,
    creation: creation.sig,
    signers,
    minted: minted.toString(),
    buyers: buyers.map(({ amount: _amount, ...b }) => (void _amount, b)),
    bought: buyers.reduce((sum, b) => sum + b.amount, ZERO).toString(),
    txs: inBlock.length,
    failed: inBlock.filter((tx) => tx.status !== "success").length,
  };
}

/**
 * The block without the receivers a program controls. A purchase large enough to fill the curve moves the rest
 * of the supply into a trading pool in the same block, and a pool is not a buyer.
 */
export function withoutPools(block: LaunchBlock, programHeld: (address: string) => boolean): LaunchBlock {
  const buyers = block.buyers.filter((b) => !programHeld(b.address));
  return { ...block, buyers, bought: buyers.reduce((sum, b) => sum + BigInt(b.bought), ZERO).toString() };
}

/**
 * What the buyers of the launch block hold now, from the token accounts they
 * received into. A buyer none of whose accounts was answered is left out: its
 * balance is not known, which is not the same as holding nothing.
 */
export function heldNow(block: LaunchBlock, answer: Record<string, BalanceRow>): { byBuyer: Record<string, bigint>; total: bigint | null; read: number } {
  const byBuyer: Record<string, bigint> = {};
  let total = ZERO;
  let read = 0;
  for (const buyer of block.buyers) {
    let sum = ZERO;
    let known = false;
    for (const account of buyer.accounts) {
      const row = answer[account];
      if (!row) continue;
      known = true;
      // An account can be handed to another owner. What it holds then is no longer this buyer's.
      if (row.state === "open" && row.owner === buyer.address) sum += BigInt(row.amount);
    }
    if (!known) continue;
    byBuyer[buyer.address] = sum;
    total += sum;
    read += 1;
  }
  return { byBuyer, total: read > 0 ? total : null, read };
}
