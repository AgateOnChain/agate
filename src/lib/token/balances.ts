import type { ActivityTx } from "../solana/fetch";
import type { AccountSummary } from "../solana/types";
import { isSolanaAddress } from "../solana/validate";
import type { TokenNetwork } from "./network";

/**
 * What the addresses in a token's picture hold right now.
 *
 * A wallet keeps a token in a token account. The loaded transfers name those
 * accounts, so their balances can be read in one request without asking for
 * every account of every wallet. A wallet may keep the same token in further
 * accounts that took no part in the loaded transfers. Those are not read, and
 * the interface says so.
 */

/** Token accounts one request may ask for: what a node answers in a single call. */
export const BALANCE_ACCOUNTS_MAX = 100;

/** Seconds a set of balances may be served from the shared cache. */
export const BALANCES_MAX_AGE = 20;

export interface AccountRef {
  /** The token account. */
  account: string;
  /** Its owner according to the transfer it appeared in. */
  owner: string;
  /** Slot of the latest loaded transfer that touched it. */
  moved: number;
}

export interface BalanceRow {
  /** Owner as the chain reports it now. Null when the account no longer exists. */
  owner: string | null;
  /** Base units. */
  amount: string;
  state: "open" | "closed";
}

/** The token accounts of the addresses drawn in the network, the ones that moved the most first. */
export function accountsToRead(net: TokenNetwork, txs: ActivityTx[], limit: number): AccountRef[] {
  const seen = new Map<string, AccountRef>();
  const add = (account: string | undefined, owner: string | null, slot: number) => {
    if (!account || !owner || owner === net.mint || !net.nodes.has(owner)) return;
    const known = seen.get(account);
    if (known) known.moved = Math.max(known.moved, slot);
    else seen.set(account, { account, owner, moved: slot });
  };
  for (const tx of txs) {
    if (tx.status !== "success") continue;
    for (const m of tx.movements) {
      if (m.asset !== net.mint) continue;
      add(m.fromAccount, m.from, tx.slot);
      add(m.toAccount, m.to, tx.slot);
    }
  }
  const moved = (owner: string) => {
    const n = net.nodes.get(owner)!;
    return n.received + n.sent;
  };
  const list = [...seen.values()].sort((a, b) => {
    const x = moved(a.owner);
    const y = moved(b.owner);
    if (x !== y) return x > y ? -1 : 1;
    return a.account < b.account ? -1 : a.account > b.account ? 1 : 0;
  });
  return list.slice(0, Math.max(0, limit));
}

/** Accounts whose balance is not known any more: never read, or read before the latest transfer that touched them. `read` holds that transfer's slot at the time. */
export function accountsDue(wanted: AccountRef[], read: ReadonlyMap<string, number>): string[] {
  return wanted.filter((w) => (read.get(w.account) ?? -1) < w.moved).map((w) => w.account);
}

/** What the node said about the accounts that were asked for. Anything that is not an account of this token is left out. */
export function readBalances(mint: string, summaries: Record<string, AccountSummary>): Record<string, BalanceRow> {
  const out: Record<string, BalanceRow> = {};
  for (const [address, a] of Object.entries(summaries)) {
    // Nothing exists at the address. For an associated token account, whose address no key can sign for,
    // the summary of nothing is a derived address without an owning program, not an unfunded wallet.
    if (a.kind === "unfunded" || (a.ownerProgram === null && a.lamports === "0")) out[address] = { owner: null, amount: "0", state: "closed" };
    else if (a.tokenAccount && a.tokenAccount.mint === mint) out[address] = { owner: a.tokenAccount.owner, amount: a.tokenAccount.amount, state: "open" };
  }
  return out;
}

/** Balance per owner, in base units. An owner none of whose accounts was answered is left out: its balance is not known. */
export function balancesByOwner(wanted: Pick<AccountRef, "account" | "owner">[], answer: Record<string, BalanceRow>): Record<string, bigint> {
  const out: Record<string, bigint> = {};
  for (const { account, owner } of wanted) {
    const row = answer[account];
    if (!row) continue;
    // The owner the chain reports now wins over the one a past transfer showed.
    const who = row.owner ?? owner;
    out[who] = (out[who] ?? BigInt(0)) + BigInt(row.amount);
  }
  return out;
}

/** Reads the `accounts` query parameter: addresses separated by commas. */
export function parseAccountList(raw: string | null): { accounts: string[] } | { error: string } {
  const accounts = [...new Set((raw ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
  if (accounts.length === 0) return { error: "Name at least one token account." };
  if (accounts.length > BALANCE_ACCOUNTS_MAX) return { error: `At most ${BALANCE_ACCOUNTS_MAX} token accounts can be read at once.` };
  if (!accounts.every(isSolanaAddress)) return { error: "One of the accounts is not a valid Solana address." };
  return { accounts };
}
