import type { RootEdge, RootFigureData, RootNode } from "./recorded";

/**
 * The drawing the home page uses to explain a reading while Agate has no wallets
 * of its own to show. It is an illustration and says so on the page: there are no
 * addresses, no amounts and no signatures in it. `transfers` only sets how wide
 * a root is drawn.
 */

const node = (n: Omit<RootNode, "level" | "parent" | "side"> & Partial<Pick<RootNode, "level" | "parent" | "side">>): RootNode => ({ level: 1, parent: "start", side: 1, ...n });

const NODES: RootNode[] = [
  node({
    id: "start",
    kind: "core",
    title: "The wallet you paste",
    sub: "Your starting point",
    note: "A wallet, a token mint or a transaction signature can be the start.",
    level: 0,
    parent: null,
  }),
  node({
    id: "vault",
    kind: "program",
    title: "A program vault",
    sub: "Pays this wallet",
    note: "An address only a program can move funds from. Agate names it when anyone can repeat the derivation.",
    side: -1,
  }),
  node({
    id: "stranger",
    kind: "wallet",
    title: "An unknown wallet",
    sub: "One small transfer",
    note: "Agate shows it and does not guess who it belongs to.",
    side: -1,
  }),
  node({
    id: "often",
    kind: "wallet",
    title: "A wallet it pays often",
    sub: "Followed one step further",
    note: "Following loads this wallet's own transfers. What is already on screen stays where it is.",
    followed: true,
  }),
  node({
    id: "second",
    kind: "wallet",
    title: "A second recipient",
    sub: "Paid now and then",
    note: "A name appears only when a project has published the wallet, and the page says so.",
  }),
  node({
    id: "pool",
    kind: "program",
    title: "An exchange pool",
    sub: "Value in both directions",
    note: "An account owned by an exchange program, recognised by its owner and not by a guess.",
    level: 2,
    parent: "often",
  }),
  node({
    id: "fees",
    kind: "program",
    title: "A fee vault",
    sub: "Small, regular amounts",
    note: "Another address that only a program controls.",
    level: 2,
    parent: "often",
  }),
  node({
    id: "burned",
    kind: "burned",
    title: "Burned tokens",
    sub: "Removed from the supply",
    note: "Not an address. A burn instruction destroyed these tokens.",
    level: 2,
    parent: "often",
  }),
  node({
    id: "many",
    kind: "group",
    title: "16 program accounts",
    sub: "Drawn as one bundle",
    note: "Accounts that one program owns share a root until you open them.",
    level: 2,
    parent: "often",
    members: 16,
  }),
];

const edge = (from: string, to: string, level: 1 | 2, transfers: number, explain: string, burn = false): RootEdge => ({
  id: `${from}>${to}`,
  from,
  to,
  level,
  transfers,
  moved: [],
  latest: null,
  burn,
  explain,
});

const EDGES: RootEdge[] = [
  edge("vault", "start", 1, 27, "Every payment from the vault to the wallet, added up for each asset."),
  edge("start", "often", 1, 27, "The busiest connection of this wallet. A root is as wide as the number of its transfers."),
  edge("start", "second", 1, 12, "Fewer transfers, so a thinner root."),
  edge("stranger", "start", 1, 1, "A single transfer. It is shown like any other, without a reason attached."),
  edge("often", "pool", 2, 37, "What the followed wallet sent into the pool."),
  edge("pool", "often", 2, 37, "What came back from the pool. The two roots side by side are a swap."),
  edge("often", "fees", 2, 30, "Many small payments to one address."),
  edge("often", "burned", 2, 9, "Tokens the followed wallet destroyed. Red, because they left the supply.", true),
  edge("often", "many", 2, 70, "Small payments to many accounts of one program, drawn together."),
];

export const ROOTS_ILLUSTRATION: RootFigureData = {
  illustration: true,
  nodes: NODES,
  edges: EDGES,
  addresses: 0,
  transfers: 0,
  burns: 0,
};
