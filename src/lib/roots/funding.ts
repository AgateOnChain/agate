import { SOL_ASSET, type AccountKind, type Basis, type KnownLabel, type ParsedTx } from "@/lib/solana/types";

/**
 * Where an address got its first SOL.
 *
 * Every address needs SOL before it can do anything, so the oldest transaction
 * in which SOL arrives names whoever paid for its start. That is a fact about
 * one transfer. It says nothing about who controls either address: exchanges,
 * launch apps and friends fund wallets they do not own.
 */

export interface FundingSource {
  address: string;
  lamports: string;
  /** How the sender was established: a transfer instruction, or balances before and after. */
  basis: Basis;
  /** The program that moved the SOL. The System Program for a plain transfer. */
  program: string;
}

export interface FirstFunding {
  sig: string;
  slot: number;
  blockTime: number | null;
  /** Senders named by the transaction, largest first. */
  sources: FundingSource[];
  /** Lamports that arrived from the named senders. */
  received: string;
  /** Lamports that arrived without the transaction naming a sender. */
  unattributed: string;
}

/** What one step of a trace found. */
export interface FundingHop {
  address: string;
  status: "found" | "no-history" | "no-incoming" | "too-much-history";
  /** How many signatures of this address were read to find its oldest transactions. */
  signaturesRead: number;
  /** The oldest transaction that names this address, when its whole history was read. */
  firstSeen: { sig: string; blockTime: number | null } | null;
  funding: FirstFunding | null;
  accounts: Record<string, { kind: AccountKind; ownerProgram: string | null }>;
  labels: Record<string, KnownLabel>;
}

const ZERO = BigInt(0);

/**
 * The first transaction, in the order given, in which SOL arrives in the
 * account of `address` itself from somewhere else. Pass transactions oldest
 * first. Failed transactions move nothing and are skipped.
 *
 * Rent that someone pays into a token account of the address does not count:
 * a stranger sending a token pays that, and the address cannot spend it.
 */
export function firstFunding(txs: ParsedTx[], address: string): FirstFunding | null {
  for (const tx of txs) {
    if (tx.status !== "success") continue;
    const ownChange = BigInt(tx.solChanges[address] ?? "0");
    const bySender = new Map<string, FundingSource & { sum: bigint }>();
    let unattributed = ZERO;
    for (const m of tx.movements) {
      if (m.asset !== SOL_ASSET || m.to !== address || m.from === address) continue;
      // Paid into another account that belongs to the address.
      if (m.toAccount && m.toAccount !== address) continue;
      // A balance-derived row is summed per owner. It only counts when the address's own balance went up.
      if (m.basis === "balance-change" && ownChange <= ZERO) continue;
      const amount = BigInt(m.amount);
      if (amount <= ZERO) continue;
      if (!m.from) {
        unattributed += amount;
        continue;
      }
      const hit = bySender.get(m.from);
      if (hit) hit.sum += amount;
      else bySender.set(m.from, { address: m.from, lamports: "0", basis: m.basis, program: m.program, sum: amount });
    }
    if (bySender.size === 0 && unattributed === ZERO) continue;
    const sources = [...bySender.values()].sort((a, b) => (a.sum === b.sum ? 0 : a.sum > b.sum ? -1 : 1));
    const received = sources.reduce((s, x) => s + x.sum, ZERO);
    return {
      sig: tx.sig,
      slot: tx.slot,
      blockTime: tx.blockTime,
      sources: sources.map(({ sum, ...rest }) => ({ ...rest, lamports: sum.toString() })),
      received: received.toString(),
      unattributed: unattributed.toString(),
    };
  }
  return null;
}

/** Why a trace ends where it does. */
export type TraceEnd =
  | { reason: "depth" }
  | { reason: "no-history" }
  | { reason: "no-incoming" }
  | { reason: "too-much-history"; read: number }
  | { reason: "no-sender" }
  | { reason: "program-held"; program: string | null }
  | { reason: "loop" };

export const MAX_TRACE_STEPS = 6;
const PROGRAM_KINDS = new Set<AccountKind>(["pda", "program-account", "program", "token-account", "mint"]);

/**
 * Decides whether a trace goes one step further after `hop`, and where.
 * `seen` holds every address already in the trace.
 */
export function nextStep(hop: FundingHop, seen: ReadonlySet<string>, steps: number): { next: string } | { end: TraceEnd } {
  if (hop.status === "no-history") return { end: { reason: "no-history" } };
  if (hop.status === "too-much-history") return { end: { reason: "too-much-history", read: hop.signaturesRead } };
  if (hop.status === "no-incoming" || !hop.funding) return { end: { reason: "no-incoming" } };
  const source = hop.funding.sources[0];
  if (!source) return { end: { reason: "no-sender" } };
  if (seen.has(source.address)) return { end: { reason: "loop" } };
  const account = hop.accounts[source.address];
  // SOL paid out of an account only a program can move: what funded that account says nothing about this wallet.
  if (account && PROGRAM_KINDS.has(account.kind)) return { end: { reason: "program-held", program: account.ownerProgram } };
  if (steps >= MAX_TRACE_STEPS) return { end: { reason: "depth" } };
  return { next: source.address };
}
