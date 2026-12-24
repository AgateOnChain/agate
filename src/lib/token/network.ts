import type { GEdge, NodeKind } from "../graph/model";
import type { ActivityTx } from "../solana/fetch";
import type { AccountKind, MovementKind } from "../solana/types";

/**
 * The network of one token: who moved it in the loaded transactions, and who
 * holds the largest accounts.
 *
 * The token itself is the core. Around it stand the addresses that hold or
 * moved it. A line exists because at least one finalized transfer of this
 * token went from one owner to the other. Tokens that were burned return to
 * the core, tokens that were minted leave it. Like every network on Agate it
 * says what moved, never who controls an address.
 */

/**
 * Where a node stands:
 * "core" is the token, "hub" an account a program controls (a pool, a vault, a curve),
 * "holder" an owner among the largest accounts, "active" an address that only appears
 * in the loaded transactions.
 */
export type Tier = "core" | "hub" | "holder" | "active";

export interface TokenNode {
  id: string;
  /** The address this node stands for. */
  address: string | null;
  kind: NodeKind;
  tier: Tier;
  /** Position among the owners of the largest accounts, 1 is the largest. Null when not listed. */
  rank: number | null;
  /** Tokens held, base units: from the largest accounts, or a balance read for this address. Null when not read. */
  balance: bigint | null;
  /** Tokens received and sent in the loaded transactions, base units. For the core: burned and minted. */
  received: bigint;
  sent: bigint;
  /** Loaded transactions in which it received or sent the token. */
  txCount: number;
  /** Block time of the latest of them. */
  last: number | null;
  /** True when, in every one of those transactions, it sent on exactly what it received. */
  passThrough: boolean;
  /**
   * What swaps this address signed itself left it with, base units: more of the token (bought) or less (sold).
   * Counted per transaction. A purchase made through a relayer that signs for the buyer is not in here.
   */
  bought: bigint;
  sold: bigint;
  /** Block time of the latest such swap. */
  lastSwap: number | null;
  /** The hub it exchanged the most tokens with. Null for hubs and for addresses that never touched one. */
  hub: string | null;
}

export interface TokenNetwork {
  mint: string;
  nodes: Map<string, TokenNode>;
  /** Keyed `${from}>${to}`. Every edge carries one asset: the token. */
  edges: Map<string, GEdge>;
  /** Addresses that moved the token but are not drawn, because the picture holds `cap` of them. */
  hidden: number;
  /** Destroyed and created in the loaded transactions, base units. */
  burned: bigint;
  minted: bigint;
  stats: {
    /** Loaded transactions, failed ones included. */
    transactions: number;
    /** Successful ones that moved the token between two owners, burned or minted it. */
    withMovement: number;
    failed: number;
    movements: number;
  };
  span: { first: number | null; last: number | null };
  /** Position of each transaction in the list it was loaded from. Activity is loaded newest first. */
  sequence: Map<string, number>;
  /**
   * Addresses whose own swaps left them with more of the token (buyers) or with less (sellers), the latest first.
   * An address that did both stands on the side that outweighs. Addresses the picture has no room for are listed too.
   * `trades` are the same swaps one by one, in the order they were loaded: the newest first.
   */
  swaps: { buyers: SwapSide[]; sellers: SwapSide[]; trades: SingleTrade[] };
}

/** One side of the swaps in the loaded period. */
export interface SwapSide {
  id: string;
  /** What its own swaps left the address with, on balance. Base units, always positive. */
  amount: bigint;
  last: number | null;
}

/** What one swap left the address that signed it with. */
export interface SingleTrade {
  id: string;
  side: Trade;
  /** Base units, always positive. */
  amount: bigint;
  at: number | null;
  sig: string;
}

/** One owner among the largest accounts, as `concentration` groups them. */
export interface ListedOwner {
  owner: string | null;
  accounts: string[];
  amount: bigint;
  programHeld: boolean;
}

export interface TokenNetworkInput {
  mint: string;
  txs: ActivityTx[];
  kinds: Record<string, AccountKind | undefined>;
  /** Owners of the largest accounts, largest first. Null when the list was not read. */
  holders: ListedOwner[] | null;
  /** Balances read for other addresses, base units. */
  balances: Record<string, bigint | undefined>;
  /** Most addresses drawn besides hubs and listed owners. The rest is counted. */
  cap: number;
}

const ZERO = BigInt(0);
const PROGRAM_HELD = new Set<NodeKind>(["pda", "program-account", "program", "token-account", "mint"]);

const edgeId = (from: string, to: string) => `${from}>${to}`;

export function buildTokenNetwork(input: TokenNetworkInput): TokenNetwork {
  const { mint, txs, kinds, holders, balances, cap } = input;
  const nodes = new Map<string, TokenNode>();
  const edges = new Map<string, GEdge>();
  /** Per address and transaction: what came in and what went out. */
  const perTx = new Map<string, Map<string, { in: bigint; out: bigint }>>();
  /** Per address and hub: tokens exchanged. */
  const withHub = new Map<string, Map<string, bigint>>();
  const seen = new Map<string, number>();
  /** Swaps among the loaded transactions: who signed, and when. */
  const swaps = new Map<string, { signers: Set<string>; blockTime: number | null }>();
  let first: number | null = null;
  let last: number | null = null;
  let failed = 0;
  let withMovement = 0;
  let movements = 0;
  let burned = ZERO;
  let minted = ZERO;

  const node = (id: string, tier: Tier, kind: NodeKind): TokenNode => {
    let n = nodes.get(id);
    if (!n) {
      n = { id, address: id, kind, tier, rank: null, balance: null, received: ZERO, sent: ZERO, txCount: 0, last: null, passThrough: false, bought: ZERO, sold: ZERO, lastSwap: null, hub: null };
      nodes.set(id, n);
    }
    return n;
  };
  const party = (address: string): TokenNode => {
    const kind: NodeKind = kinds[address] ?? "unknown";
    return node(address, PROGRAM_HELD.has(kind) ? "hub" : "active", kind);
  };

  node(mint, "core", "mint");

  // The largest accounts first, so an owner that also traded keeps its place among them.
  holders?.forEach((h, i) => {
    const id = h.owner ?? h.accounts[0];
    if (!id || id === mint) return;
    const kind: NodeKind = kinds[id] ?? "unknown";
    const n = node(id, h.programHeld || PROGRAM_HELD.has(kind) ? "hub" : "holder", kind);
    n.rank = i + 1;
    n.balance = h.amount;
  });

  for (const tx of txs) {
    if (seen.has(tx.sig)) continue;
    seen.set(tx.sig, seen.size);
    if (tx.blockTime !== null) {
      first = first === null ? tx.blockTime : Math.min(first, tx.blockTime);
      last = last === null ? tx.blockTime : Math.max(last, tx.blockTime);
    }
    if (tx.status !== "success") {
      failed += 1;
      continue;
    }
    if (tx.category === "swap") swaps.set(tx.sig, { signers: new Set(tx.signers), blockTime: tx.blockTime });
    let moved = false;
    for (const m of tx.movements) {
      if (m.asset !== mint) continue;
      // A burn has no receiver and a mint no sender: both ends of the supply are the core.
      const from = m.from ?? (m.kind === "mint" ? mint : null);
      const to = m.to ?? (m.kind === "burn" ? mint : null);
      if (!from || !to || from === to) continue;
      const amount = BigInt(m.amount);
      moved = true;
      movements += 1;
      if (to === mint) burned += amount;
      if (from === mint) minted += amount;

      const a = from === mint ? nodes.get(mint)! : party(from);
      const b = to === mint ? nodes.get(mint)! : party(to);
      a.sent += amount;
      b.received += amount;
      for (const [n, dir] of [
        [a, "out"],
        [b, "in"],
      ] as const) {
        let byTx = perTx.get(n.id);
        if (!byTx) perTx.set(n.id, (byTx = new Map()));
        const t = byTx.get(tx.sig) ?? { in: ZERO, out: ZERO };
        t[dir] += amount;
        byTx.set(tx.sig, t);
        if (tx.blockTime !== null) n.last = n.last === null ? tx.blockTime : Math.max(n.last, tx.blockTime);
      }
      for (const [n, other] of [
        [a, b],
        [b, a],
      ] as const) {
        if (other.tier !== "hub" || n.tier === "hub" || n.tier === "core") continue;
        let hubs = withHub.get(n.id);
        if (!hubs) withHub.set(n.id, (hubs = new Map()));
        hubs.set(other.id, (hubs.get(other.id) ?? ZERO) + amount);
      }

      const id = edgeId(from, to);
      let edge = edges.get(id);
      if (!edge) {
        edge = { id, from, to, assets: new Map(), movements: [], txs: new Set(), first: null, last: null };
        edges.set(id, edge);
      }
      const total = edge.assets.get(mint) ?? { amount: ZERO, count: 0, decimals: m.decimals };
      total.amount += amount;
      total.count += 1;
      edge.assets.set(mint, total);
      edge.txs.add(tx.sig);
      if (tx.blockTime !== null) {
        edge.first = edge.first === null ? tx.blockTime : Math.min(edge.first, tx.blockTime);
        edge.last = edge.last === null ? tx.blockTime : Math.max(edge.last, tx.blockTime);
      }
      edge.movements.push({
        sig: m.sig,
        ix: m.ix,
        kind: m.kind,
        basis: m.basis,
        asset: m.asset,
        decimals: m.decimals,
        amount: m.amount,
        from: m.from,
        to: m.to,
        program: m.program,
        blockTime: tx.blockTime,
        slot: tx.slot,
        category: tx.category,
      });
    }
    if (moved) withMovement += 1;
  }

  const trades: SingleTrade[] = [];
  for (const n of nodes.values()) {
    const byTx = perTx.get(n.id);
    n.txCount = byTx?.size ?? 0;
    if (n.tier !== "core" && n.tier !== "hub" && byTx && byTx.size > 0) {
      n.passThrough = [...byTx.values()].every((t) => t.in === t.out);
    }
    if ((n.tier === "holder" || n.tier === "active") && byTx) {
      for (const [sig, t] of byTx) {
        const swap = swaps.get(sig);
        if (!swap || !swap.signers.has(n.id) || t.in === t.out) continue;
        if (t.in > t.out) n.bought += t.in - t.out;
        else n.sold += t.out - t.in;
        const got = t.in > t.out;
        trades.push({ id: n.id, side: got ? "buy" : "sell", amount: got ? t.in - t.out : t.out - t.in, at: swap.blockTime, sig });
        if (swap.blockTime !== null) n.lastSwap = n.lastSwap === null ? swap.blockTime : Math.max(n.lastSwap, swap.blockTime);
      }
    }
    const hubs = withHub.get(n.id);
    if (hubs) {
      let best: string | null = null;
      let most = ZERO;
      for (const [hub, amount] of hubs) {
        if (amount > most || (amount === most && best !== null && hub < best)) {
          best = hub;
          most = amount;
        }
      }
      n.hub = best;
    }
    if (n.balance === null && n.tier !== "core") {
      const read = balances[n.id];
      if (read !== undefined) n.balance = read;
    }
  }

  const buyers: SwapSide[] = [];
  const sellers: SwapSide[] = [];
  for (const n of nodes.values()) {
    if (n.bought === n.sold) continue;
    if (n.bought > n.sold) buyers.push({ id: n.id, amount: n.bought - n.sold, last: n.lastSwap });
    else sellers.push({ id: n.id, amount: n.sold - n.bought, last: n.lastSwap });
  }
  const latest = (a: SwapSide, b: SwapSide) => (b.last ?? 0) - (a.last ?? 0) || (a.amount === b.amount ? 0 : a.amount > b.amount ? -1 : 1) || (a.id < b.id ? -1 : 1);
  buyers.sort(latest);
  sellers.sort(latest);
  trades.sort((a, b) => seen.get(a.sig)! - seen.get(b.sig)! || (a.id < b.id ? -1 : 1));

  // Only so many addresses read as a picture. The ones that moved the most stay, the latest first among equals.
  const active = [...nodes.values()].filter((n) => n.tier === "active");
  let hidden = 0;
  if (active.length > cap) {
    active.sort((x, y) => {
      const vx = x.received + x.sent;
      const vy = y.received + y.sent;
      if (vx !== vy) return vx > vy ? -1 : 1;
      if ((x.last ?? 0) !== (y.last ?? 0)) return (y.last ?? 0) - (x.last ?? 0);
      return x.id < y.id ? -1 : 1;
    });
    const dropped = new Set(active.slice(Math.max(0, cap)).map((n) => n.id));
    hidden = dropped.size;
    for (const id of dropped) nodes.delete(id);
    for (const [id, e] of edges) if (dropped.has(e.from) || dropped.has(e.to)) edges.delete(id);
  }

  return {
    mint,
    nodes,
    edges,
    hidden,
    burned,
    minted,
    stats: { transactions: seen.size, withMovement, failed, movements },
    span: { first, last },
    sequence: seen,
    swaps: { buyers, sellers, trades },
  };
}

/** Whether tokens were bought or sold. */
export type Trade = "buy" | "sell";

/** The side an address was on in its own swaps, on balance. Null for the token, for program accounts and for everyone who did not swap. */
export function tradeOf(n: TokenNode): Trade | null {
  if (n.tier === "core" || n.tier === "hub" || n.bought === n.sold) return null;
  return n.bought > n.sold ? "buy" : "sell";
}

/**
 * What a line stands for when it is part of a trade: tokens that left a program's account for a wallet
 * in a swap, or went from a wallet into one. Null for burns, mints, plain transfers and the steps
 * between two programs.
 */
export function edgeTrade(net: TokenNetwork, e: GEdge): Trade | null {
  const from = net.nodes.get(e.from)?.tier;
  const to = net.nodes.get(e.to)?.tier;
  const buys = from === "hub" && (to === "active" || to === "holder");
  const sells = to === "hub" && (from === "active" || from === "holder");
  if ((!buys && !sells) || !e.movements.some((m) => m.category === "swap")) return null;
  return buys ? "buy" : "sell";
}

/** One drawn transfer, for replaying the loaded period. */
export interface Step {
  /** Id of the line it travels along. */
  edge: string;
  from: string;
  to: string;
  amount: bigint;
  decimals: number;
  kind: MovementKind;
  sig: string;
  ix: string;
  slot: number;
  blockTime: number | null;
}

/** Where an instruction stands in its transaction: "3" before "3.1" before "4". Balance changes come last. */
function instructionOrder(ix: string): [number, number] {
  const [outer, inner] = ix.split(".");
  const a = Number(outer);
  if (!Number.isFinite(a)) return [Number.MAX_SAFE_INTEGER, 0];
  return [a, inner === undefined ? -1 : Number(inner) || 0];
}

/**
 * Every drawn transfer, oldest first. Transactions of one slot keep the order the node listed them in,
 * and the transfers of one transaction the order of its instructions.
 */
export function transferSteps(net: TokenNetwork): Step[] {
  const steps: Step[] = [];
  for (const edge of net.edges.values()) {
    for (const m of edge.movements) {
      steps.push({ edge: edge.id, from: edge.from, to: edge.to, amount: BigInt(m.amount), decimals: m.decimals, kind: m.kind, sig: m.sig, ix: m.ix, slot: m.slot, blockTime: m.blockTime });
    }
  }
  const place = (sig: string) => net.sequence.get(sig) ?? 0;
  return steps.sort((a, b) => {
    if (a.slot !== b.slot) return a.slot - b.slot;
    // Loaded newest first, so the later place in the list is the earlier transaction.
    if (a.sig !== b.sig) return place(b.sig) - place(a.sig);
    const x = instructionOrder(a.ix);
    const y = instructionOrder(b.ix);
    return x[0] - y[0] || x[1] - y[1];
  });
}
