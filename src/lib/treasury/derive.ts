/**
 * What a project's published wallets did, worked out from their transactions.
 *
 * Everything here is arithmetic on transfers Agate has already read: integer base units in, integer
 * base units out, no prices and no estimates. The roles of the wallets are the project's own
 * statement. This module does not decide whether a split is right; it adds up what was sent where
 * and leaves the comparison with the stated policy to the reader.
 *
 * Terms:
 *   period  histories are read newest first, one page at a time, so each wallet is known back to a
 *           different point. Only the stretch that every wallet's loaded history covers is counted.
 *           Inside it nothing is missing, so the totals of two wallets can be set side by side.
 *   claim   a successful transaction in which the income wallet received SOL, native or wrapped,
 *           by a transfer instruction from an account that a program controls, and did not hand
 *           over a token in the same transaction (that would be a sale, not a claim).
 *   sent    lamports the income wallet moved onward in that same transaction.
 *   stayed  the claim minus everything sent in the same transaction. Network fees are not deducted.
 *   burn    a burn instruction on the project's token whose tokens belonged to a wallet that was read.
 *   paid    what a burn cost, derived: the lamports the wallet spent in the burn's transaction, in
 *           proportion to how much of what it bought there was burned. A wallet can buy more than it
 *           burns in one transaction, so the whole spend would overstate the burn.
 */

import type { ActivityTx } from "@/lib/solana/fetch";
import { SOL_ASSET, WSOL_MINT, type AccountKind, type Movement } from "@/lib/solana/types";

export interface TreasuryRoles {
  /** Token the project says it burns. */
  mint: string;
  /** Wallet the income arrives in. */
  income: string;
  /** The other wallets the project has published. */
  recipients: readonly string[];
}

export interface WalletHistory {
  /** Loaded transactions, in any order. Repeats are counted once. */
  txs: readonly ActivityTx[];
  /** True when there is nothing older to load for this wallet. */
  exhausted: boolean;
}

export interface ReadPeriod {
  /** False until every wallet has at least one loaded transaction or is known to have none. */
  ready: boolean;
  /** Only transactions in a later slot than this are counted. Null when every wallet's whole history is loaded. */
  afterSlot: number | null;
  /** Block time at that slot in Unix seconds, when the provider reported it. */
  after: number | null;
  /** Block time of the newest counted transaction. */
  until: number | null;
  /** The wallet whose loaded history reaches back the least: reading it further extends the period. */
  limitedBy: string | null;
}

export interface ClaimRow {
  sig: string;
  slot: number;
  blockTime: number | null;
  /** Lamports that arrived from program-controlled accounts, native and wrapped SOL together. */
  claimed: bigint;
  /** The part of `claimed` that arrived as wrapped SOL. */
  wrapped: bigint;
  /** The program-controlled accounts it came from. */
  sources: string[];
  /** Lamports sent on in the same transaction, per published wallet. Wallets that got nothing are absent. */
  sent: Record<string, bigint>;
  /** Lamports sent on in the same transaction to any other address. */
  sentElsewhere: bigint;
  /** `claimed` minus everything sent on. Negative when more went out than came in. */
  stayed: bigint;
}

export interface TransferRow {
  sig: string;
  ix: string;
  slot: number;
  blockTime: number | null;
  direction: "in" | "out";
  /** "SOL" or a mint address. */
  asset: string;
  decimals: number;
  amount: bigint;
  /** Null when the record does not establish the other side. */
  counterparty: string | null;
  kind: Movement["kind"];
}

export interface BurnRow {
  sig: string;
  slot: number;
  blockTime: number | null;
  /** The wallet whose tokens were burned. */
  by: string;
  /** Base units removed by burn instructions in this transaction. */
  burned: bigint;
  /** Base units of the same token that arrived in that wallet in the same transaction. */
  bought: bigint;
  /** Lamports, native and wrapped, that left that wallet by transfer in the same transaction. */
  spent: bigint;
  /**
   * Derived: `spent` in proportion to how much of `bought` was burned, rounded down. All of `spent` when
   * at least as much was burned as bought. Null when nothing was bought in the transaction.
   */
  paid: bigint | null;
  /**
   * Lamports that wallet received from the income wallet after its previous burn, up to this one.
   * Null for the oldest burn in the period, unless the whole history is loaded: what came before it is not known.
   */
  receivedSincePrevious: bigint | null;
}

export interface BurnerTotals {
  /** Lamports received from the income wallet in the period. */
  received: bigint;
  /** The part of `received` that arrived after the wallet's latest burn. */
  receivedAfterLatestBurn: bigint;
  burns: number;
  burned: bigint;
  bought: bigint;
  spent: bigint;
  /** Sum of `paid` over the burns that have one. */
  paid: bigint;
  /** Burns without a purchase in the same transaction: what they cost is not known. */
  unpriced: number;
  /**
   * The burns whose preceding receipts are known, taken together: what arrived from the income wallet
   * before them and what was paid for them. A single burn can lag behind a receipt by a few seconds,
   * so the comparison is only meaningful over several. Null when there is no such burn.
   */
  matched: { burns: number; received: bigint; paid: bigint } | null;
}

export interface TreasuryView {
  period: ReadPeriod;
  /** Per wallet read: transactions loaded, and the successful and failed ones inside the period. */
  wallets: Record<string, { loaded: number; counted: number; failed: number }>;
  /** Newest first. */
  claims: ClaimRow[];
  totals: {
    claims: number;
    claimed: bigint;
    wrapped: bigint;
    sent: Record<string, bigint>;
    /** In how many claims each published wallet was sent something. */
    sentIn: Record<string, number>;
    sentElsewhere: bigint;
    stayed: bigint;
    sources: string[];
  };
  /** Transfers of the income wallet outside claims, newest first. */
  other: TransferRow[];
  /** Newest first. */
  burns: BurnRow[];
  /** Per wallet read, other than the income wallet. */
  burners: Record<string, BurnerTotals>;
}

const ZERO = BigInt(0);
const isLamports = (asset: string) => asset === SOL_ASSET || asset === WSOL_MINT;
const newestFirst = <T extends { slot: number; sig: string }>(a: T, b: T) => b.slot - a.slot || (a.sig < b.sig ? -1 : a.sig > b.sig ? 1 : 0);

/** The stretch that every wallet's loaded history covers. */
export function readPeriod(histories: Readonly<Record<string, WalletHistory>>): ReadPeriod {
  const period: ReadPeriod = { ready: true, afterSlot: null, after: null, until: null, limitedBy: null };
  for (const [wallet, h] of Object.entries(histories)) {
    if (h.exhausted) continue;
    if (h.txs.length === 0) {
      period.ready = false;
      continue;
    }
    let oldest = h.txs[0];
    for (const tx of h.txs) if (tx.slot < oldest.slot) oldest = tx;
    if (period.afterSlot === null || oldest.slot > period.afterSlot) {
      period.afterSlot = oldest.slot;
      period.after = oldest.blockTime;
      period.limitedBy = wallet;
    }
  }
  return period;
}

export function deriveTreasury(
  roles: TreasuryRoles,
  /** Loaded history per wallet read. A transaction may appear in more than one. */
  histories: Readonly<Record<string, WalletHistory>>,
  kinds: Readonly<Record<string, AccountKind | undefined>>,
): TreasuryView {
  const { mint, income } = roles;
  const published = new Set<string>(roles.recipients);
  published.delete(income);
  const programControlled = (address: string) => kinds[address] === "pda" || kinds[address] === "program-account";

  const period = readPeriod(histories);
  const view: TreasuryView = {
    period,
    wallets: {},
    claims: [],
    totals: { claims: 0, claimed: ZERO, wrapped: ZERO, sent: {}, sentIn: {}, sentElsewhere: ZERO, stayed: ZERO, sources: [] },
    other: [],
    burns: [],
    burners: {},
  };
  const inPeriod = (tx: ActivityTx) => period.afterSlot === null || tx.slot > period.afterSlot;

  // Every transaction once, whichever history it came from.
  const all = new Map<string, ActivityTx>();
  for (const [wallet, h] of Object.entries(histories)) {
    const stats = { loaded: 0, counted: 0, failed: 0 };
    const seen = new Set<string>();
    for (const tx of h.txs) {
      if (seen.has(tx.sig)) continue;
      seen.add(tx.sig);
      stats.loaded += 1;
      if (!period.ready || !inPeriod(tx)) continue;
      if (tx.status === "success") stats.counted += 1;
      else stats.failed += 1;
      if (tx.status === "success" && !all.has(tx.sig)) all.set(tx.sig, tx);
    }
    view.wallets[wallet] = stats;
  }
  if (!period.ready) return view;

  for (const tx of all.values()) {
    if (tx.blockTime !== null && (period.until === null || tx.blockTime > period.until)) period.until = tx.blockTime;
  }

  // --- the income wallet: claims, and everything else it moved ---
  const incomeSigs = new Set((histories[income]?.txs ?? []).map((t) => t.sig));
  for (const tx of all.values()) {
    if (!incomeSigs.has(tx.sig)) continue;

    let claimed = ZERO;
    let wrapped = ZERO;
    let tokenLeft = false;
    const sources = new Set<string>();
    for (const m of tx.movements) {
      if (m.from === income && m.to !== income && !isLamports(m.asset)) tokenLeft = true;
      if (m.kind === "transfer" && m.to === income && m.from && m.from !== income && isLamports(m.asset) && programControlled(m.from)) {
        const amount = BigInt(m.amount);
        claimed += amount;
        if (m.asset === WSOL_MINT) wrapped += amount;
        sources.add(m.from);
      }
    }

    if (claimed > ZERO && !tokenLeft) {
      const sent: Record<string, bigint> = {};
      let sentElsewhere = ZERO;
      let out = ZERO;
      for (const m of tx.movements) {
        if (m.from !== income || m.to === income || !isLamports(m.asset)) continue;
        const amount = BigInt(m.amount);
        out += amount;
        if (m.to && published.has(m.to)) sent[m.to] = (sent[m.to] ?? ZERO) + amount;
        else sentElsewhere += amount;
      }
      view.claims.push({ sig: tx.sig, slot: tx.slot, blockTime: tx.blockTime, claimed, wrapped, sources: [...sources].sort(), sent, sentElsewhere, stayed: claimed - out });
      continue;
    }

    for (const m of tx.movements) {
      const incoming = m.to === income && m.from !== income;
      const outgoing = m.from === income && m.to !== income;
      if (!incoming && !outgoing) continue;
      view.other.push({
        sig: tx.sig,
        ix: m.ix,
        slot: tx.slot,
        blockTime: tx.blockTime,
        direction: incoming ? "in" : "out",
        asset: m.asset,
        decimals: m.decimals,
        amount: BigInt(m.amount),
        counterparty: incoming ? m.from : m.to,
        kind: m.kind,
      });
    }
  }
  view.claims.sort(newestFirst);
  view.other.sort(newestFirst);

  const totals = view.totals;
  const sources = new Set<string>();
  totals.claims = view.claims.length;
  for (const c of view.claims) {
    totals.claimed += c.claimed;
    totals.wrapped += c.wrapped;
    totals.sentElsewhere += c.sentElsewhere;
    totals.stayed += c.stayed;
    for (const s of c.sources) sources.add(s);
    for (const [wallet, amount] of Object.entries(c.sent)) {
      totals.sent[wallet] = (totals.sent[wallet] ?? ZERO) + amount;
      totals.sentIn[wallet] = (totals.sentIn[wallet] ?? 0) + 1;
    }
  }
  totals.sources = [...sources].sort();

  // --- the other wallets that were read: what they received from the income wallet, and what they burned ---
  for (const wallet of Object.keys(histories)) {
    if (wallet === income) continue;
    const receipts: { slot: number; amount: bigint }[] = [];
    const burns: BurnRow[] = [];
    for (const tx of all.values()) {
      let received = ZERO;
      let burned = ZERO;
      let bought = ZERO;
      let spent = ZERO;
      for (const m of tx.movements) {
        if (m.kind === "burn" && m.asset === mint && m.from === wallet) burned += BigInt(m.amount);
        if (m.kind !== "transfer") continue;
        if (isLamports(m.asset) && m.from === income && m.to === wallet) received += BigInt(m.amount);
        if (m.asset === mint && m.to === wallet && m.from !== wallet) bought += BigInt(m.amount);
        if (isLamports(m.asset) && m.from === wallet && m.to !== wallet) spent += BigInt(m.amount);
      }
      if (received > ZERO) receipts.push({ slot: tx.slot, amount: received });
      if (burned > ZERO) {
        const paid = bought > ZERO ? (burned >= bought ? spent : (spent * burned) / bought) : null;
        burns.push({ sig: tx.sig, slot: tx.slot, blockTime: tx.blockTime, by: wallet, burned, bought, spent, paid, receivedSincePrevious: null });
      }
    }

    burns.sort((a, b) => a.slot - b.slot || (a.sig < b.sig ? -1 : 1));
    const t: BurnerTotals = { received: ZERO, receivedAfterLatestBurn: ZERO, burns: burns.length, burned: ZERO, bought: ZERO, spent: ZERO, paid: ZERO, unpriced: 0, matched: null };
    for (const r of receipts) t.received += r.amount;
    burns.forEach((b, i) => {
      t.burned += b.burned;
      t.bought += b.bought;
      t.spent += b.spent;
      if (b.paid === null) t.unpriced += 1;
      else t.paid += b.paid;
      // What came before the oldest burn in the period is only known when nothing older is left to load.
      if (i === 0 && period.afterSlot !== null) return;
      const from = i === 0 ? -1 : burns[i - 1].slot;
      let sum = ZERO;
      for (const r of receipts) if (r.slot > from && r.slot <= b.slot) sum += r.amount;
      b.receivedSincePrevious = sum;
      t.matched ??= { burns: 0, received: ZERO, paid: ZERO };
      t.matched.burns += 1;
      t.matched.received += sum;
      t.matched.paid += b.paid ?? ZERO;
    });
    const latest = burns.length ? burns[burns.length - 1].slot : -1;
    for (const r of receipts) if (r.slot > latest) t.receivedAfterLatestBurn += r.amount;

    view.burners[wallet] = t;
    view.burns.push(...burns);
  }
  view.burns.sort(newestFirst);

  return view;
}
