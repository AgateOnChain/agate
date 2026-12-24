import type { ActivityTx } from "../solana/fetch";
import { shareText } from "../solana/format";
import type { AccountKind, Movement, TxCategory } from "../solana/types";
import type { TokenLayoutOptions } from "../token/layout";
import type { ListedOwner, TokenNode } from "../token/network";

/**
 * The token the home page draws to explain a token's network. It is an illustration and
 * says so on the page: the token does not exist, no id in it is an address, and the shares
 * next to the addresses are examples. They are there because what each address holds is the
 * first thing a real token's picture says, and the sentence above the picture calls them made up.
 *
 * It is written as transactions, not as a finished picture, so the same code that draws a
 * real token draws this one: what a pool, a buyer or a burn looks like here is what it
 * looks like on a real page.
 */

export interface TokenIllustration {
  /** Stands where a mint address would. Not an address. */
  mint: string;
  symbol: string;
  txs: ActivityTx[];
  kinds: Record<string, AccountKind | undefined>;
  /** The owners of the largest accounts, largest first. */
  holders: ListedOwner[];
  /** What the wallets that traded hold now, base units. */
  balances: Record<string, bigint | undefined>;
  supply: bigint;
  /** Shares of the supply in listed accounts: those a program controls, and the others. */
  split: { programHeld: number; wallets: number };
  /**
   * What each id is called: `title` and `sub` on the picture, `heading` and `note` beside it
   * when the reader selects it.
   */
  names: Record<string, { title: string; sub: string; heading: string; note: string }>;
  /** What each transaction was, in a sentence, by its signature. Read out while the transfers are replayed. */
  story: Record<string, string>;
}

/** Wallets drawn besides the pools and the largest holders. The small picture has room for fewer. */
export const TOKEN_FIGURE_CAP = { desktop: 9, compact: 6 };

/**
 * The stone of the figure is cut smaller than the explorer's, so the whole of it stands beside
 * its explanation with every label at reading size.
 */
export const TOKEN_FIGURE_LAYOUT: { desktop: TokenLayoutOptions; compact: TokenLayoutOptions } = {
  desktop: { core: 42, rings: { hub: 108, holder: 180, active: 250 }, spacing: 26 },
  compact: { core: 28, rings: { hub: 66, holder: 108, active: 150 }, spacing: 17 },
};

const MINT = "the-token";
const DECIMALS = 6;
const tokens = (millions: number): bigint => BigInt(Math.round(millions * 1000)) * BigInt(10 ** (DECIMALS + 3));

type Move = [from: string | null, to: string | null, millions: number];

/**
 * The transfers of the illustrated period, oldest first. Each entry is one transaction.
 * Every wallet trades with one pool only and the trading is split between the two, so the
 * picture has three calm parts: one around each pool, and one for the holders that did not trade.
 * The first pool trades a little more than the second, which puts it at the top of the stone
 * and the pool two large holders traded with at the side, where their labels have room.
 */
const STORY: { category: TxCategory; signer: string; moves: Move[]; says: string }[] = [
  { category: "swap", signer: "buyer-1", moves: [["pool", "buyer-1", 3.4]], says: "A wallet bought from the pool." },
  { category: "swap", signer: "buyer-2", moves: [["pool", "buyer-2", 8.2]], says: "A second wallet bought from the pool." },
  { category: "swap", signer: "holder-a", moves: [["holder-a", "second-pool", 5]], says: "A large holder sold part of its tokens into the second pool." },
  { category: "swap", signer: "buyer-4", moves: [["second-pool", "buyer-4", 3]], says: "A wallet bought from the second pool." },
  { category: "swap", signer: "buyer-3", moves: [["pool", "buyer-3", 1.1]], says: "Another wallet bought from the pool." },
  { category: "swap", signer: "seller-1", moves: [["seller-1", "pool", 4.1]], says: "A wallet sold everything it held into the pool." },
  { category: "swap", signer: "buyer-5", moves: [["second-pool", "buyer-5", 2.6]], says: "Another wallet bought from the second pool." },
  { category: "transfer", signer: "holder-c", moves: [["holder-c", "friend", 6]], says: "A large holder sent part of its tokens to another wallet. No pool was involved." },
  { category: "swap", signer: "seller-2", moves: [["seller-2", "second-pool", 2.2]], says: "A wallet sold part of its tokens into the second pool." },
  { category: "swap", signer: "holder-d", moves: [["second-pool", "holder-d", 1.8]], says: "A large holder bought more from the second pool." },
  { category: "burn", signer: "holder-b", moves: [["holder-b", null, 3]], says: "A large holder burned part of its tokens. They return to the core." },
  { category: "swap", signer: "buyer-3", moves: [["pool", "buyer-3", 0.8]], says: "A wallet bought from the pool a second time." },
  { category: "swap", signer: "seller-3", moves: [["seller-3", "second-pool", 1.4]], says: "A wallet sold everything it held into the second pool." },
];

const signatureOf = (i: number) => `illustration-${String(i + 1).padStart(2, "0")}`;

/** A made-up start, so the picture has an order in time. No date is shown. */
const START = 1_700_000_000;

function transactions(): ActivityTx[] {
  const txs = STORY.map((entry, i): ActivityTx => {
    const sig = signatureOf(i);
    const movements: Movement[] = entry.moves.map(([from, to, millions], ix) => ({
      sig,
      ix: String(ix),
      kind: to === null ? "burn" : from === null ? "mint" : "transfer",
      basis: "instruction",
      asset: MINT,
      decimals: DECIMALS,
      amount: tokens(millions).toString(),
      from,
      to,
      program: "illustration",
    }));
    return { sig, slot: 1000 + i, blockTime: START + i * 40, status: "success", fee: "0", feePayer: entry.signer, signers: [entry.signer], programs: [], category: entry.category, movements, net: {} };
  });
  // Activity is loaded newest first, and the network is built from it in that order.
  return txs.reverse();
}

const HELD: [id: string, millions: number, programHeld: boolean][] = [
  ["pool", 180, true],
  ["second-pool", 60, true],
  ["holder-a", 42, false],
  ["holder-b", 30, false],
  ["holder-c", 24, false],
  ["holder-d", 16, false],
];

/** What the wallets that traded hold after the story, in millions. A seller that emptied its account holds none. */
const HOLD_NOW: Record<string, number> = {
  "buyer-1": 3.4,
  "buyer-2": 8.2,
  "buyer-3": 1.9,
  "buyer-4": 3,
  "buyer-5": 2.6,
  friend: 6,
  "seller-1": 0,
  "seller-2": 0.6,
  "seller-3": 0,
};

const BOUGHT = "Its own swap left this wallet with more of the token. The filled dot says it holds some now.";
const SOLD = "Its own swap left this wallet with less of the token. The hollow dot says it holds none now.";
const HOLDER = "A large holder";
const BUYER = "A wallet that bought";
const SELLER = "A wallet that sold";

const NAMES: TokenIllustration["names"] = {
  [MINT]: {
    title: "Token",
    sub: "",
    heading: "The token",
    note: "It stands in the middle, and its bands are the supply. On a real token, selecting it opens the list of who holds how much.",
  },
  pool: {
    title: "A liquidity pool",
    sub: "Controlled by a program",
    heading: "A liquidity pool",
    note: "An account only a program can move tokens out of. Agate recognises it by the program that owns it, never by a guess.",
  },
  "second-pool": {
    title: "A second pool",
    sub: "Controlled by a program",
    heading: "A second pool",
    note: "A token often trades in several pools. Each gets its own part of the stone, with the wallets that traded there.",
  },
  "holder-a": {
    title: HOLDER,
    sub: "Sold part of it",
    heading: "A large holder that sold",
    note: "One of the largest accounts, drawn as large as its share of the supply. Its line runs to the pool it sold into.",
  },
  "holder-b": {
    title: HOLDER,
    sub: "Burned part of it",
    heading: "A large holder that burned",
    note: "A burn instruction destroyed these tokens. The red line returns them to the core, and they leave the supply for good.",
  },
  "holder-c": {
    title: HOLDER,
    sub: "Sent some on",
    heading: "A large holder that sent tokens on",
    note: "It sent part of what it holds to another wallet, with no pool in between. Agate draws the transfer and leaves it at that.",
  },
  "holder-d": {
    title: HOLDER,
    sub: "Bought more",
    heading: "A large holder that bought",
    note: "Already among the largest accounts, and its own swap added to what it holds.",
  },
  // A wallet that traded is labelled by what it did. On a real token its address stands there.
  "buyer-1": { title: "Bought", sub: "", heading: BUYER, note: BOUGHT },
  "buyer-2": { title: "Bought", sub: "", heading: BUYER, note: BOUGHT },
  "buyer-3": { title: "Bought twice", sub: "", heading: BUYER, note: "Two purchases from the same pool share one line, which is drawn wider for it." },
  "buyer-4": { title: "Bought", sub: "", heading: BUYER, note: BOUGHT },
  "buyer-5": { title: "Bought", sub: "", heading: BUYER, note: BOUGHT },
  "seller-1": { title: "Sold", sub: "", heading: SELLER, note: SOLD },
  "seller-2": { title: "Sold part", sub: "", heading: SELLER, note: "Its own swap left this wallet with less of the token. The filled dot says it still holds some." },
  "seller-3": { title: "Sold", sub: "", heading: SELLER, note: SOLD },
  friend: {
    title: "Received",
    sub: "",
    heading: "A wallet that received a transfer",
    note: "Tokens sent to it by a large holder, without a swap. The line says that value moved. It does not say that both addresses belong to one person.",
  },
};

export function tokenIllustration(): TokenIllustration {
  const supply = tokens(1000);
  const holders: ListedOwner[] = HELD.map(([id, millions, programHeld]) => ({ owner: id, accounts: [`${id}-account`], amount: tokens(millions), programHeld }));
  const share = (v: bigint) => Number((v * BigInt(1_000_000)) / supply) / 1_000_000;
  const zero = BigInt(0);
  const held = holders.filter((h) => h.programHeld).reduce((s, h) => s + h.amount, zero);
  const listed = holders.reduce((s, h) => s + h.amount, zero);
  return {
    mint: MINT,
    symbol: NAMES[MINT].title,
    txs: transactions(),
    kinds: { pool: "program-account", "second-pool": "program-account" },
    holders,
    balances: Object.fromEntries(Object.entries(HOLD_NOW).map(([id, millions]) => [id, tokens(millions)])),
    supply,
    split: { programHeld: share(held), wallets: share(listed - held) },
    names: NAMES,
    story: Object.fromEntries(STORY.map((entry, i) => [signatureOf(i), entry.says])),
  };
}

/** The example share an address of the illustration holds, as text. Null for the token itself. */
export function exampleShare(ill: TokenIllustration, node: Pick<TokenNode, "id" | "balance">): string | null {
  return node.id === ill.mint || node.balance === null ? null : shareText(node.balance, ill.supply);
}

/**
 * What stands next to an address on the picture: what it holds, and under it what it is or did, as on a
 * real token. An address that holds nothing is named by what it did. A small picture shows the first line only.
 */
export function tokenLabel(ill: TokenIllustration, node: Pick<TokenNode, "id" | "tier" | "balance">): { title: string; sub: string; named?: boolean } {
  const name = ill.names[node.id];
  if (!name) return { title: "", sub: "" };
  const share = exampleShare(ill, node);
  if (share === null) return { title: name.title, sub: "" };
  if (node.balance === BigInt(0)) return { title: name.title, sub: "Holds none" };
  return { title: share, sub: node.tier === "holder" ? name.sub : name.title, named: true };
}

/**
 * The narrowest picture, in pixels, that still draws the large set of addresses with second
 * lines under their names. Narrower than this the canvas would scale it down until every large
 * holder reads the same, so the small set is drawn instead. A test holds it to the camera's rule.
 */
export const TOKEN_FIGURE_WIDE_FROM = 690;

/**
 * Which of the two pictures to draw. Where the details stand under the picture it is as wide
 * as a phone or capped in height, so the small one. Beside the details it depends on how much
 * width the details leave, which is only known once the picture has been measured.
 */
export function tokenFigureSize(view: { stacked: boolean; width: number | null }): "desktop" | "compact" {
  if (view.stacked) return "compact";
  return view.width !== null && view.width < TOKEN_FIGURE_WIDE_FROM ? "compact" : "desktop";
}
