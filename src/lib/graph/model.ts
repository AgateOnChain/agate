import type { ActivityTx } from "../solana/fetch";
import { SOL_ASSET, type AccountKind, type Movement, type MovementKind } from "../solana/types";

/**
 * Turns loaded transactions into the network the Roots explorer draws.
 *
 * The graph only contains what was observed: an edge exists because at least
 * one finalized transfer went from one owner to the other. It says nothing
 * about who controls either side.
 */

export type NodeKind =
  | AccountKind
  /** Tokens destroyed by a burn instruction. Not an account. */
  | "burned"
  /** Tokens created by a mint instruction. Not an account. */
  | "minted"
  /** SOL settled by a program without a transfer instruction; the other side is not established. */
  | "unattributed"
  /** Counterparties beyond the display cap, grouped. */
  | "more"
  | "unknown";

export interface AssetTotal {
  /** Base units. */
  amount: bigint;
  count: number;
  decimals: number;
}

export interface MovementRef {
  sig: string;
  ix: string;
  kind: MovementKind;
  basis: Movement["basis"];
  asset: string;
  decimals: number;
  amount: string;
  from: string | null;
  to: string | null;
  program: string;
  blockTime: number | null;
  slot: number;
  category: ActivityTx["category"];
}

export interface GEdge {
  id: string;
  from: string;
  to: string;
  assets: Map<string, AssetTotal>;
  movements: MovementRef[];
  txs: Set<string>;
  first: number | null;
  last: number | null;
}

export interface GNode {
  id: string;
  kind: NodeKind;
  /** The address this node stands for. Null for synthetic nodes. */
  address: string | null;
  /** 0 for the focus, 1 for its counterparties, and so on. */
  depth: number;
  /** The expanded node through which this one was reached. */
  parent: string | null;
  expanded: boolean;
  /** Transactions shared with its parent. */
  txCount: number;
  /** Movements from the parent to this node, and from this node to the parent. */
  outOfParent: number;
  intoParent: number;
  /** Mint, for burned and minted nodes. */
  mint?: string;
  /** For "more" nodes: the nodes folded into it. */
  hidden?: GNode[];
  /** Which side of the parent it grows on: -1 sources (left), 1 destinations (right). */
  side: -1 | 1;
  /** Sort weight among siblings. */
  weight: number;
}

export interface Graph {
  nodes: Map<string, GNode>;
  edges: Map<string, GEdge>;
  /** Root address. */
  focus: string;
  /** Assets seen across all loaded movements, most used first. */
  assets: { asset: string; decimals: number; count: number }[];
  /** Time span of the loaded transactions. */
  span: { first: number | null; last: number | null };
  stats: { transactions: number; movements: number; failed: number };
}

export type Direction = "all" | "in" | "out";

export interface GraphFilters {
  /** "all", "SOL" or a mint. */
  asset: string;
  direction: Direction;
  /** Earliest block time to include, unix seconds. */
  since: number | null;
  until: number | null;
  /** Minimum amount in base units. Only applied when one asset is selected. */
  minAmount: bigint | null;
  /** Hide program-owned accounts, program-derived addresses and synthetic nodes: wallet to wallet only. */
  walletsOnly: boolean;
  /** Only plain transfers: leaves out transactions that touched an exchange program. */
  transfersOnly: boolean;
}

export const DEFAULT_FILTERS: GraphFilters = {
  asset: "all",
  direction: "all",
  since: null,
  until: null,
  minAmount: null,
  walletsOnly: false,
  transfersOnly: false,
};

export interface Expansion {
  address: string;
  /** Which of its transfers to add: everything, or one direction. */
  direction: Direction;
  txs: ActivityTx[];
}

export interface BuildInput {
  focus: string;
  /** Expanded addresses in the order they were opened. The first one is the focus. */
  expansions: Expansion[];
  kinds: Record<string, AccountKind | undefined>;
  filters: GraphFilters;
  /** Most counterparties drawn per expanded node and side. The rest fold into one "more" node. */
  cap: { root: number; branch: number };
}

const edgeId = (from: string, to: string) => `${from}>${to}`;

function syntheticId(kind: "burned" | "minted" | "unattributed", owner: string, mint: string): string {
  return `${kind}:${owner}:${mint}`;
}

function passes(m: Movement, tx: ActivityTx, f: GraphFilters): boolean {
  if (f.asset !== "all" && m.asset !== f.asset) return false;
  if (f.since !== null && (tx.blockTime === null || tx.blockTime < f.since)) return false;
  if (f.until !== null && (tx.blockTime === null || tx.blockTime > f.until)) return false;
  if (f.minAmount !== null && f.asset !== "all" && BigInt(m.amount) < f.minAmount) return false;
  if (f.transfersOnly && tx.category !== "transfer") return false;
  return true;
}

export function buildGraph(input: BuildInput): Graph {
  const { focus, expansions, kinds, filters, cap } = input;
  const nodes = new Map<string, GNode>();
  const edges = new Map<string, GEdge>();
  const counted = new Set<string>(); // a movement is counted once, however many expanded addresses share its transaction
  const assetUse = new Map<string, { decimals: number; count: number }>();
  const txSeen = new Set<string>();
  let first: number | null = null;
  let last: number | null = null;
  let failed = 0;
  let movementCount = 0;

  nodes.set(focus, {
    id: focus,
    kind: kinds[focus] ?? "wallet",
    address: focus,
    depth: 0,
    parent: null,
    expanded: true,
    txCount: 0,
    outOfParent: 0,
    intoParent: 0,
    side: 1,
    weight: 0,
  });

  const walletLike = (k: NodeKind) => k === "wallet" || k === "unfunded" || k === "unknown";

  for (const exp of expansions) {
    const self = nodes.get(exp.address);
    if (!self) continue; // expanded address is no longer in the graph (filtered away upstream)
    self.expanded = true;
    const perChildTx = new Map<string, Set<string>>();

    for (const tx of exp.txs) {
      if (!txSeen.has(tx.sig)) {
        txSeen.add(tx.sig);
        if (tx.status === "failed") failed += 1;
        if (tx.blockTime !== null) {
          first = first === null ? tx.blockTime : Math.min(first, tx.blockTime);
          last = last === null ? tx.blockTime : Math.max(last, tx.blockTime);
        }
      }
      if (tx.status !== "success") continue;

      for (const m of tx.movements) {
        const isOut = m.from === exp.address;
        const isIn = m.to === exp.address;
        if (isOut === isIn) continue; // not about this address, or a self-transfer
        if (exp.direction === "in" && !isIn) continue;
        if (exp.direction === "out" && !isOut) continue;
        // The direction filter is about the focus, whichever expanded address the movement was loaded through.
        if (filters.direction === "in" && m.from === focus) continue;
        if (filters.direction === "out" && m.to === focus) continue;

        // Assets are listed before the asset filter applies, so the filter always offers every choice.
        const key = `${m.sig}|${m.ix}|${m.from}|${m.to}|${m.asset}|${m.amount}`;
        if (!counted.has(key)) {
          const use = assetUse.get(m.asset) ?? { decimals: m.decimals, count: 0 };
          use.count += 1;
          assetUse.set(m.asset, use);
        }
        if (!passes(m, tx, filters)) continue;

        // Who is on the other side?
        let otherId: string;
        let otherKind: NodeKind;
        const other = isOut ? m.to : m.from;
        if (other) {
          otherId = other;
          otherKind = kinds[other] ?? "unknown";
        } else if (m.kind === "burn") {
          otherId = syntheticId("burned", exp.address, m.asset);
          otherKind = "burned";
        } else if (m.kind === "mint") {
          otherId = syntheticId("minted", exp.address, m.asset);
          otherKind = "minted";
        } else {
          otherId = syntheticId("unattributed", exp.address, m.asset);
          otherKind = "unattributed";
        }
        if (filters.walletsOnly && !walletLike(otherKind)) continue;

        if (counted.has(key)) {
          // Already drawn from the other side. Make sure the node knows it is connected, nothing more.
          continue;
        }
        counted.add(key);
        movementCount += 1;

        let node = nodes.get(otherId);
        if (!node) {
          node = {
            id: otherId,
            kind: otherKind,
            address: other,
            depth: self.depth + 1,
            parent: exp.address,
            expanded: false,
            txCount: 0,
            outOfParent: 0,
            intoParent: 0,
            side: self.depth === 0 ? (isIn ? -1 : 1) : self.side,
            weight: 0,
            ...(other ? {} : { mint: m.asset }),
          };
          nodes.set(otherId, node);
        }
        if (node.parent === exp.address) {
          if (isOut) node.outOfParent += 1;
          else node.intoParent += 1;
          let set = perChildTx.get(otherId);
          if (!set) perChildTx.set(otherId, (set = new Set()));
          set.add(tx.sig);
        }

        const from = isOut ? exp.address : otherId;
        const to = isOut ? otherId : exp.address;
        const id = edgeId(from, to);
        let edge = edges.get(id);
        if (!edge) {
          edge = { id, from, to, assets: new Map(), movements: [], txs: new Set(), first: null, last: null };
          edges.set(id, edge);
        }
        const total = edge.assets.get(m.asset) ?? { amount: BigInt(0), count: 0, decimals: m.decimals };
        total.amount += BigInt(m.amount);
        total.count += 1;
        edge.assets.set(m.asset, total);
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
    }

    for (const [childId, set] of perChildTx) {
      const child = nodes.get(childId);
      if (child) child.txCount += set.size;
    }
  }

  // Side of a direct counterparty: where most of its movements point.
  for (const node of nodes.values()) {
    if (node.depth === 1) node.side = node.intoParent > node.outOfParent ? -1 : 1;
    node.weight = node.txCount * 1000 + node.intoParent + node.outOfParent;
  }

  foldOverflow(nodes, edges, cap);

  const assets = [...assetUse.entries()]
    .map(([asset, v]) => ({ asset, decimals: v.decimals, count: v.count }))
    .sort((a, b) => Number(b.asset === SOL_ASSET) - Number(a.asset === SOL_ASSET) || b.count - a.count);

  return {
    nodes,
    edges,
    focus,
    assets,
    span: { first, last },
    stats: { transactions: txSeen.size, movements: movementCount, failed },
  };
}

/**
 * Keeps the drawing readable: per expanded node and side, only the heaviest
 * counterparties are drawn. The others stay in the data, folded into one node
 * the interface can open as a list.
 */
function foldOverflow(nodes: Map<string, GNode>, edges: Map<string, GEdge>, cap: { root: number; branch: number }) {
  const groups = new Map<string, GNode[]>();
  for (const node of nodes.values()) {
    if (!node.parent) continue;
    const key = `${node.parent}|${node.side}`;
    let list = groups.get(key);
    if (!list) groups.set(key, (list = []));
    list.push(node);
  }
  for (const [key, list] of groups) {
    const parent = nodes.get(list[0].parent!)!;
    const limit = parent.depth === 0 ? cap.root : cap.branch;
    if (list.length <= limit) continue;
    // Expanded nodes always stay visible, then the heaviest.
    list.sort((a, b) => Number(b.expanded) - Number(a.expanded) || b.weight - a.weight || (a.id < b.id ? -1 : 1));
    const hidden = list.slice(limit - 1);
    const moreId = `more:${key}`;
    const more: GNode = {
      id: moreId,
      kind: "more",
      address: null,
      depth: parent.depth + 1,
      parent: parent.id,
      expanded: false,
      txCount: hidden.reduce((n, h) => n + h.txCount, 0),
      outOfParent: hidden.reduce((n, h) => n + h.outOfParent, 0),
      intoParent: hidden.reduce((n, h) => n + h.intoParent, 0),
      hidden,
      side: list[0].side,
      weight: -1,
    };
    const hiddenIds = new Set(hidden.map((h) => h.id));
    for (const id of hiddenIds) nodes.delete(id);
    nodes.set(moreId, more);
    // Edges of folded nodes are redirected to the group, so totals are still drawn.
    for (const edge of [...edges.values()]) {
      const fromHidden = hiddenIds.has(edge.from);
      const toHidden = hiddenIds.has(edge.to);
      if (!fromHidden && !toHidden) continue;
      edges.delete(edge.id);
      const from = fromHidden ? moreId : edge.from;
      const to = toHidden ? moreId : edge.to;
      if (from === to) continue;
      // Only the links to the parent are drawn for a folded group.
      if (from !== parent.id && to !== parent.id) continue;
      const id = edgeId(from, to);
      let agg = edges.get(id);
      if (!agg) {
        agg = { id, from, to, assets: new Map(), movements: [], txs: new Set(), first: null, last: null };
        edges.set(id, agg);
      }
      for (const [asset, t] of edge.assets) {
        const cur = agg.assets.get(asset) ?? { amount: BigInt(0), count: 0, decimals: t.decimals };
        cur.amount += t.amount;
        cur.count += t.count;
        agg.assets.set(asset, cur);
      }
      for (const s of edge.txs) agg.txs.add(s);
      agg.movements.push(...edge.movements);
      agg.first = agg.first === null ? edge.first : edge.first === null ? agg.first : Math.min(agg.first, edge.first);
      agg.last = agg.last === null ? edge.last : edge.last === null ? agg.last : Math.max(agg.last, edge.last);
    }
  }
}

/** Edges that touch a node, split by direction relative to it. */
export function edgesOf(graph: Graph, nodeId: string): { incoming: GEdge[]; outgoing: GEdge[] } {
  const incoming: GEdge[] = [];
  const outgoing: GEdge[] = [];
  for (const e of graph.edges.values()) {
    if (e.to === nodeId) incoming.push(e);
    else if (e.from === nodeId) outgoing.push(e);
  }
  return { incoming, outgoing };
}

/** Readable name for a node kind. Deliberately describes the account, never its holder. */
export function kindLabel(kind: NodeKind): string {
  switch (kind) {
    case "wallet":
      return "Wallet";
    case "pda":
      return "Program-derived address";
    case "program-account":
      return "Program-owned account";
    case "program":
      return "Program";
    case "token-account":
      return "Token account";
    case "mint":
      return "Token mint";
    case "unfunded":
      return "Address without an on-chain account";
    case "burned":
      return "Burned";
    case "minted":
      return "Newly minted";
    case "unattributed":
      return "Settled by a program";
    case "more":
      return "More counterparties";
    default:
      return "Address";
  }
}
