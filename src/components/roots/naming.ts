import { distinctShort } from "@/lib/graph/lookalike";
import { kindLabel, type GEdge, type GNode } from "@/lib/graph/model";
import { documentedWallet, projectByMint } from "@/lib/registry/projects";
import { formatCompact, shortAddress } from "@/lib/solana/format";
import { SOL_ASSET } from "@/lib/solana/types";
import type { Meta } from "./useRoots";

/** Ticker or short mint for an asset id. */
export function assetSymbol(asset: string, meta: Meta): string {
  if (asset === SOL_ASSET) return "SOL";
  const project = projectByMint(asset);
  if (project) return project.symbol;
  const t = meta.tokens[asset];
  if (t?.symbol) return t.symbol;
  return shortAddress(asset, 4, 4);
}

export function assetName(asset: string, meta: Meta): string {
  if (asset === SOL_ASSET) return "Solana";
  const project = projectByMint(asset);
  if (project) return project.name;
  return meta.tokens[asset]?.name ?? "Unnamed token";
}

export interface Naming {
  /** Main line: a known name or the shortened address. */
  title: string;
  /** Where the name comes from, when there is one. */
  source?: string;
  /** True when the title is a name rather than an address. */
  named: boolean;
}

/** What Agate calls an address, and on whose word. */
export function nameOf(address: string, meta: Meta): Naming {
  const label = meta.labels[address];
  if (label) return { title: label.name, source: label.source, named: true };
  const doc = documentedWallet(address);
  if (doc) return { title: `${doc.project.name} ${doc.wallet.role.toLowerCase()}`, source: `Role stated by the project (${doc.wallet.provenance.source})`, named: true };
  const project = projectByMint(address);
  if (project) return { title: `${project.name} mint`, source: "Agate project registry", named: true };
  const owner = meta.ownerPrograms[address];
  const kind = meta.kinds[address];
  if (kind === "program-account" && owner && meta.labels[owner]) {
    return { title: `${meta.labels[owner].name} account`, source: `Owned by the ${meta.labels[owner].name} program`, named: true };
  }
  // Two addresses in view can share both ends. Each then shows enough characters to be told apart.
  const alike = meta.twins?.get(address);
  return { title: alike ? distinctShort(address, alike) : shortAddress(address, 4, 4), named: false };
}

export interface Resemblance {
  /** Addresses in the loaded data whose first and last characters are the same. */
  others: string[];
  /** One of them that carries a name, when there is one. */
  namedOther: { address: string; title: string } | null;
  /** True when this address has no name of its own: it is the one that can be mistaken for the other. */
  flagged: boolean;
}

/** Whether an address shares both ends with another one in the loaded data. A fact about characters, nothing more. */
export function resemblanceOf(address: string | null | undefined, meta: Meta): Resemblance | null {
  const others = address ? meta.twins?.get(address) : undefined;
  if (!address || !others?.length) return null;
  let namedOther: Resemblance["namedOther"] = null;
  for (const other of others) {
    const n = nameOf(other, meta);
    if (n.named) {
      namedOther = { address: other, title: n.title };
      break;
    }
  }
  return { others: [...others], namedOther, flagged: !nameOf(address, meta).named };
}

export function nodeTitle(node: GNode, meta: Meta): string {
  if (node.kind === "more") return `${node.hidden?.length ?? 0} more`;
  if (node.kind === "burned") return `Burned ${assetSymbol(node.mint ?? "", meta)}`;
  if (node.kind === "minted") return `Minted ${assetSymbol(node.mint ?? "", meta)}`;
  if (node.kind === "unattributed") return "Settled by a program";
  return node.address ? nameOf(node.address, meta).title : "Unknown";
}

/** Total of one asset on an edge, written out. */
export function edgeAmount(edge: GEdge, asset: string, meta: Meta): string | null {
  const t = edge.assets.get(asset);
  if (!t) return null;
  return `${formatCompact(t.amount, t.decimals)} ${assetSymbol(asset, meta)}`;
}

export function edgeSummary(edge: GEdge, meta: Meta): string {
  const n = edge.movements.length;
  const transfers = `${n} ${n === 1 ? "transfer" : "transfers"}`;
  if (edge.assets.size === 1) {
    const [asset] = edge.assets.keys();
    return `${transfers}, ${edgeAmount(edge, asset, meta)}`;
  }
  return `${transfers}, ${edge.assets.size} assets`;
}

/**
 * Second line next to a node.
 * `fromNode` is the edge from this node to the one it hangs on, `toNode` the edge the other way.
 */
export function nodeSub(node: GNode, meta: Meta, fromNode: GEdge | undefined, toNode: GEdge | undefined, asset: string): string {
  if (node.depth === 0) return kindLabel(node.kind);
  const tx = `${node.txCount} tx`;
  if (node.kind === "more") return tx;
  if (asset !== "all") {
    const received = fromNode ? edgeAmount(fromNode, asset, meta) : null;
    const sent = toNode ? edgeAmount(toNode, asset, meta) : null;
    if (received && sent) return `in ${received}, out ${sent}`;
    const one = received ?? sent;
    return one ? `${one}, ${tx}` : tx;
  }
  const alike = resemblanceOf(node.address, meta);
  if (alike?.flagged) return `${alike.namedOther ? `Resembles ${alike.namedOther.title}` : "Look-alike address"}, ${tx}`;
  if (node.kind === "pda") return `Program address, ${tx}`;
  if (node.kind === "program-account") return `Program account, ${tx}`;
  return tx;
}

export const solscanAccount = (address: string) => `https://solscan.io/account/${address}`;
export const solscanTx = (sig: string) => `https://solscan.io/tx/${sig}`;
export const orbAccount = (address: string) => `https://orb.helius.dev/address/${address}`;
export const orbTx = (sig: string) => `https://orb.helius.dev/tx/${sig}`;
