import "server-only";
import { address as toAddress, getAddressEncoder, getProgramDerivedAddress, isOffCurveAddress } from "@solana/kit";
import type { PageCoverage } from "./coverage";
import { derivedLabels } from "./derived";
import { TtlCache } from "../cache";
import { labelFor, PROGRAMS } from "./labels";
import { parseTransaction, type RawTransaction } from "./parse";
import { mintRules } from "./rules";
import { hasKeyedProvider, largestTokenAccounts, mapLimit, rpc, RpcError, TTL } from "./rpc";
import {
  WSOL_MINT,
  type AccountKind,
  type AccountSummary,
  type KnownLabel,
  type MintInfo,
  type ParsedTx,
  type TokenHolding,
  type TokenMetadata,
} from "./types";
import { BOND_PROGRAM, readBondLaunch } from "./venues";

/**
 * Reads from Solana mainnet through standard JSON-RPC methods only, so the
 * same code runs against any provider. Everything here is read-only.
 */

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

interface Opts {
  signal?: AbortSignal;
}

// --- accounts -----------------------------------------------------------------

interface RawAccount {
  lamports: number;
  owner: string;
  executable: boolean;
  space?: number;
  data: [string, string] | { program: string; parsed: { type: string; info: Record<string, unknown> }; space: number };
}

function clean(text: unknown, max: number): string | null {
  if (typeof text !== "string") return null;
  // On-chain strings are written by anyone. Keep printable characters only.
  const out = text.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
  return out ? out.slice(0, max) : null;
}

function mintFromParsed(address: string, raw: RawAccount): { info: MintInfo; meta: TokenMetadata | null } | null {
  if (Array.isArray(raw.data) || raw.data.parsed?.type !== "mint") return null;
  const info = raw.data.parsed.info;
  const extensions = Array.isArray(info.extensions) ? (info.extensions as { extension: string; state?: Record<string, unknown> }[]) : [];
  const md = extensions.find((e) => e.extension === "tokenMetadata")?.state;
  return {
    info: {
      address,
      program: raw.owner === PROGRAMS.token2022 ? "token-2022" : "spl-token",
      decimals: Number(info.decimals ?? 0),
      supply: String(info.supply ?? "0"),
      mintAuthority: (info.mintAuthority as string | null) ?? null,
      freezeAuthority: (info.freezeAuthority as string | null) ?? null,
      extensions: extensions.map((e) => e.extension),
      rules: mintRules({
        decimals: Number(info.decimals ?? 0),
        mintAuthority: (info.mintAuthority as string | null) ?? null,
        freezeAuthority: (info.freezeAuthority as string | null) ?? null,
        extensions,
      }),
    },
    meta: md
      ? {
          mint: address,
          name: clean(md.name, 64),
          symbol: clean(md.symbol, 16),
          uri: clean(md.uri, 300),
          image: null,
          source: "token-2022-extension",
        }
      : null,
  };
}

function offCurve(address: string): boolean {
  try {
    return isOffCurveAddress(toAddress(address));
  } catch {
    return false;
  }
}

function summarise(address: string, raw: RawAccount | null): AccountSummary {
  const label = labelFor(address);
  if (!raw) {
    const kind = offCurve(address) ? "pda" : "unfunded";
    return { address, kind, ownerProgram: null, lamports: "0", executable: false, ...(label ? { label } : {}) };
  }
  const base = {
    address,
    ownerProgram: raw.owner,
    lamports: String(raw.lamports),
    executable: raw.executable,
    ...(label ? { label } : {}),
  };
  if (raw.executable) return { ...base, kind: "program" };
  if (!Array.isArray(raw.data) && raw.data.parsed) {
    const { type, info } = raw.data.parsed;
    const isToken = raw.owner === PROGRAMS.token || raw.owner === PROGRAMS.token2022;
    if (isToken && type === "account") {
      const ta = info.tokenAmount as { amount: string; decimals: number };
      return {
        ...base,
        kind: "token-account",
        tokenAccount: { mint: String(info.mint), owner: String(info.owner), amount: ta.amount, decimals: ta.decimals },
      };
    }
    if (isToken && type === "mint") {
      const m = mintFromParsed(address, raw);
      if (m) return { ...base, kind: "mint", mint: m.info };
    }
  }
  if (raw.owner === PROGRAMS.system) return { ...base, kind: offCurve(address) ? "pda" : "wallet" };
  const bond = raw.owner === BOND_PROGRAM && Array.isArray(raw.data) ? readBondLaunch(Uint8Array.from(atob(raw.data[0]), (c) => c.charCodeAt(0))) : null;
  return { ...base, kind: "program-account", ...(bond ? { bond } : {}) };
}

export async function getAccount(address: string, opts: Opts = {}): Promise<AccountSummary> {
  const res = await rpc<{ value: RawAccount | null }>(
    "getAccountInfo",
    [address, { encoding: "jsonParsed", commitment: "finalized" }],
    { ttl: TTL.account, signal: opts.signal },
  );
  return summarise(address, res.value);
}

/** One request for up to 100 addresses. Used to tell wallets from program-owned accounts. `fresh` asks a node even when an answer is cached. */
export async function getAccounts(addresses: string[], opts: Opts & { fresh?: boolean } = {}): Promise<Record<string, AccountSummary>> {
  const out: Record<string, AccountSummary> = {};
  const unique = [...new Set(addresses)];
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100);
    const res = await rpc<{ value: (RawAccount | null)[] }>(
      "getMultipleAccounts",
      [chunk, { encoding: "jsonParsed", commitment: "finalized" }],
      { ttl: opts.fresh ? 0 : TTL.account, signal: opts.signal },
    );
    chunk.forEach((a, j) => (out[a] = summarise(a, res.value[j] ?? null)));
  }
  return out;
}

/** An account as it lies on chain: its program and its bytes. */
export interface RawBytes {
  owner: string;
  data: Uint8Array;
}

/** The bytes of up to a few hundred accounts, for the few programs whose accounts Agate reads itself. Null for an account that does not exist. */
export async function getRawAccounts(addresses: string[], opts: Opts = {}): Promise<Record<string, RawBytes | null>> {
  const out: Record<string, RawBytes | null> = {};
  const unique = [...new Set(addresses)];
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100);
    const res = await rpc<{ value: ({ owner: string; data: [string, string] } | null)[] }>(
      "getMultipleAccounts",
      [chunk, { encoding: "base64", commitment: "finalized" }],
      { ttl: TTL.pool, signal: opts.signal },
    );
    chunk.forEach((a, j) => {
      const raw = res.value[j];
      out[a] = raw ? { owner: raw.owner, data: Uint8Array.from(atob(raw.data[0]), (c) => c.charCodeAt(0)) } : null;
    });
  }
  return out;
}

/** How much one search over the accounts of a program may send. About 5,000 pools, more than any token needs that is not money itself. */
const SEARCH_BYTES = 2_000_000;

/** The accounts of a program that name an address at this place, with only a part of their bytes. Throws `TooLargeError` where there are too many. */
export async function findAccounts(program: string, size: number | null, offset: number, address: string, slice: { offset: number; length: number }, opts: Opts = {}): Promise<{ address: string; data: Uint8Array }[]> {
  const rows = await rpc<{ pubkey: string; account: { data: [string, string] } }[]>(
    "getProgramAccounts",
    [program, { encoding: "base64", commitment: "finalized", dataSlice: slice, filters: [...(size === null ? [] : [{ dataSize: size }]), { memcmp: { offset, bytes: address } }] }],
    { signal: opts.signal, search: true, maxBytes: SEARCH_BYTES },
  );
  return rows.map((r) => ({ address: r.pubkey, data: Uint8Array.from(atob(r.account.data[0]), (c) => c.charCodeAt(0)) }));
}

/** What many token accounts hold, and nothing else about them. An account that does not exist is left out. */
export async function getAmounts(accounts: string[], opts: Opts = {}): Promise<Record<string, bigint>> {
  const out: Record<string, bigint> = {};
  const chunks = Array.from({ length: Math.ceil(accounts.length / 100) }, (_, i) => accounts.slice(i * 100, i * 100 + 100));
  await mapLimit(chunks, 5, async (chunk) => {
    const res = await rpc<{ value: ({ data: [string, string] } | null)[] }>("getMultipleAccounts", [chunk, { encoding: "base64", commitment: "finalized", dataSlice: { offset: 64, length: 8 } }], { signal: opts.signal });
    chunk.forEach((a, i) => {
      const raw = res.value[i] ? Uint8Array.from(atob(res.value[i].data[0]), (c) => c.charCodeAt(0)) : null;
      if (raw?.length === 8) out[a] = new DataView(raw.buffer).getBigUint64(0, true);
    });
  });
  return out;
}

// --- token holdings -----------------------------------------------------------

interface RawTokenAccountRow {
  pubkey: string;
  account: { data: { parsed: { info: { mint: string; owner: string; tokenAmount: { amount: string; decimals: number } } } } };
}

export async function getHoldings(owner: string, opts: Opts = {}): Promise<TokenHolding[]> {
  const load = (programId: string) =>
    rpc<{ value: RawTokenAccountRow[] }>(
      "getTokenAccountsByOwner",
      [owner, { programId }, { encoding: "jsonParsed", commitment: "finalized" }],
      { ttl: TTL.account, signal: opts.signal },
    );
  const [classic, t22] = await Promise.all([load(PROGRAMS.token), load(PROGRAMS.token2022)]);
  const rows: TokenHolding[] = [];
  const push = (list: RawTokenAccountRow[], program: TokenHolding["program"]) => {
    for (const row of list) {
      const info = row.account.data.parsed.info;
      rows.push({
        mint: info.mint,
        account: row.pubkey,
        amount: info.tokenAmount.amount,
        decimals: info.tokenAmount.decimals,
        program,
      });
    }
  };
  push(classic.value, "spl-token");
  push(t22.value, "token-2022");
  return rows;
}

// --- token metadata -----------------------------------------------------------

const metaCache = new TtlCache<TokenMetadata & { decimals: number | null }>(5000);

async function metaplexAddress(mint: string): Promise<string> {
  const enc = getAddressEncoder();
  const [pda] = await getProgramDerivedAddress({
    programAddress: toAddress(PROGRAMS.metaplexMetadata),
    seeds: ["metadata", enc.encode(toAddress(PROGRAMS.metaplexMetadata)), enc.encode(toAddress(mint))],
  });
  return pda;
}

/** Reads name, symbol and uri from a Metaplex metadata account. */
export function decodeMetaplex(base64: string): { name: string | null; symbol: string | null; uri: string | null } | null {
  const buf = Buffer.from(base64, "base64");
  let o = 1 + 32 + 32; // key, update authority, mint
  const read = (max: number): string | null => {
    if (o + 4 > buf.length) return null;
    const len = buf.readUInt32LE(o);
    o += 4;
    if (len > max || o + len > buf.length) return null;
    const s = buf.subarray(o, o + len).toString("utf8");
    o += len;
    return s;
  };
  if (buf.length < o + 4) return null;
  const name = read(64);
  const symbol = read(32);
  const uri = read(400);
  if (name === null) return null;
  return { name: clean(name, 64), symbol: clean(symbol, 16), uri: clean(uri, 300) };
}

export type TokenInfo = TokenMetadata & { decimals: number | null };

/**
 * Name, symbol and decimals for a set of mints, in two batched requests:
 * the mint accounts (Token-2022 metadata lives there) and, for the rest,
 * their Metaplex metadata accounts.
 */
export async function getTokenInfo(mints: string[], opts: Opts = {}): Promise<Record<string, TokenInfo>> {
  const out: Record<string, TokenInfo> = {};
  const todo: string[] = [];
  for (const mint of new Set(mints)) {
    const hit = metaCache.get(mint);
    if (hit) out[mint] = hit.value;
    else todo.push(mint);
  }
  if (todo.length === 0) return out;

  const none = (mint: string, decimals: number | null): TokenInfo => ({
    mint,
    name: null,
    symbol: null,
    uri: null,
    image: null,
    source: "none",
    decimals,
  });

  const needMetaplex: string[] = [];
  for (let i = 0; i < todo.length; i += 100) {
    const chunk = todo.slice(i, i + 100);
    const res = await rpc<{ value: (RawAccount | null)[] }>(
      "getMultipleAccounts",
      [chunk, { encoding: "jsonParsed", commitment: "finalized" }],
      { ttl: TTL.metadata, signal: opts.signal },
    );
    chunk.forEach((mint, j) => {
      const raw = res.value[j];
      const parsed = raw ? mintFromParsed(mint, raw) : null;
      if (parsed?.meta) out[mint] = { ...parsed.meta, decimals: parsed.info.decimals };
      else {
        out[mint] = none(mint, parsed?.info.decimals ?? null);
        if (parsed) needMetaplex.push(mint);
      }
    });
  }

  if (needMetaplex.length > 0) {
    const pdas = await Promise.all(needMetaplex.map(metaplexAddress));
    for (let i = 0; i < pdas.length; i += 100) {
      const chunk = pdas.slice(i, i + 100);
      try {
        const res = await rpc<{ value: ({ data: [string, string] } | null)[] }>(
          "getMultipleAccounts",
          [chunk, { encoding: "base64", commitment: "finalized" }],
          { ttl: TTL.metadata, signal: opts.signal },
        );
        chunk.forEach((_, j) => {
          const mint = needMetaplex[i + j];
          const acc = res.value[j];
          const md = acc ? decodeMetaplex(acc.data[0]) : null;
          if (md) out[mint] = { ...out[mint], ...md, source: "metaplex" };
        });
      } catch (err) {
        // Names are a convenience. A provider hiccup here must not fail the page.
        if (!(err instanceof RpcError)) throw err;
      }
    }
  }

  if (out[WSOL_MINT]) out[WSOL_MINT] = { ...out[WSOL_MINT], name: "Wrapped SOL", symbol: "wSOL" };
  for (const mint of todo) metaCache.set(mint, out[mint], TTL.metadata);
  return out;
}

// --- transactions -------------------------------------------------------------

export interface SignatureRow {
  signature: string;
  slot: number;
  blockTime: number | null;
  failed: boolean;
}

export async function getSignatures(
  address: string,
  limit: number,
  before: string | undefined,
  opts: Opts = {},
): Promise<SignatureRow[]> {
  const res = await rpc<{ signature: string; slot: number; blockTime: number | null; err: unknown }[]>(
    "getSignaturesForAddress",
    [address, { limit, commitment: "finalized", ...(before ? { before } : {}) }],
    // A node that has dropped old blocks returns a shorter list and nothing says so.
    { ttl: TTL.signatures, signal: opts.signal, fullHistory: true },
  );
  return res.map((r) => ({ signature: r.signature, slot: r.slot, blockTime: r.blockTime ?? null, failed: r.err !== null }));
}

const txCache = new TtlCache<ParsedTx>(6000);

export async function getTx(sig: string, opts: Opts = {}): Promise<ParsedTx> {
  const hit = txCache.get(sig);
  if (hit) return hit.value;
  const raw = await rpc<RawTransaction | null>(
    "getTransaction",
    // Version 1 transactions exist on mainnet. Asking for 0 makes the node refuse them.
    [sig, { encoding: "jsonParsed", commitment: "finalized", maxSupportedTransactionVersion: 1 }],
    { signal: opts.signal, timeout: 25_000, retryNull: true },
  );
  if (!raw) throw new NotFoundError("No finalized transaction with this signature was found on Solana mainnet.");
  const parsed = parseTransaction(sig, raw);
  txCache.set(sig, parsed, TTL.transaction);
  return parsed;
}

// --- wallet activity ----------------------------------------------------------

/** A parsed transaction without the bulky lookup maps. */
export type ActivityTx = Omit<ParsedTx, "tokenAccounts" | "solChanges" | "tokenChanges" | "mintDecimals"> & {
  /** Net change for the address this page was requested for. Key is "SOL" or a mint. */
  net: Record<string, string>;
};

export interface ActivityPage {
  address: string;
  txs: ActivityTx[];
  /** Opaque cursor for the next older page, null when history is exhausted. */
  cursor: string | null;
  coverage: PageCoverage;
  accounts: Record<string, { kind: AccountKind; ownerProgram: string | null }>;
  labels: Record<string, KnownLabel>;
  tokens: Record<string, TokenInfo>;
  fetchedAt: number;
  keyedProvider: boolean;
}

type Cursor = Record<string, string | null>; // source address -> last signature used, null = exhausted

function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c)).toString("base64url");
}

function decodeCursor(s: string | undefined): Cursor | null {
  if (!s) return null;
  try {
    const parsed = JSON.parse(Buffer.from(s, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object") return null;
    const out: Cursor = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (k.length > 44 || !(v === null || (typeof v === "string" && v.length <= 90))) return null;
      out[k] = v as string | null;
    }
    return Object.keys(out).length <= 12 ? out : null;
  } catch {
    return null;
  }
}

const PRIORITY_MINTS = new Set([
  WSOL_MINT,
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
]);

export function limits() {
  const keyed = hasKeyedProvider();
  return {
    pageSize: keyed ? 40 : 20,
    maxPageSize: keyed ? 80 : 30,
    /** Token accounts whose own history is read in addition to the wallet's. */
    tokenAccountScan: keyed ? 8 : 3,
    txConcurrency: keyed ? 8 : 10,
  };
}

/**
 * Recent activity of an address.
 *
 * A token transfer to a wallet references the wallet's token account, not the
 * wallet itself, so the wallet's own signature list misses incoming token
 * transfers it did not sign. The histories of a limited number of its token
 * accounts are therefore merged in, and the response says how many were read.
 *
 * On the first page a token account the provider refuses is left out and not counted as read.
 * On an older page the same refusal fails the page: skipping the account there would end its
 * history early, inside a stretch the reader was told is loaded.
 */
export async function getActivity(
  address: string,
  params: { limit?: number; cursor?: string; kind?: AccountKind },
  opts: Opts = {},
): Promise<ActivityPage> {
  const lim = limits();
  const limit = Math.max(5, Math.min(params.limit ?? lim.pageSize, lim.maxPageSize));

  let cursor = decodeCursor(params.cursor);
  let tokenAccounts = 0;
  let tokenAccountsListed = true;
  let sources: string[];

  if (cursor) {
    sources = Object.keys(cursor);
    if (!sources.includes(address)) {
      cursor = null;
      sources = [address];
    }
  } else {
    sources = [address];
  }

  if (!cursor && (params.kind ?? "wallet") === "wallet") {
    try {
      const holdings = await getHoldings(address, opts);
      tokenAccounts = holdings.length;
      const ranked = holdings
        .filter((h) => h.amount !== "0" || PRIORITY_MINTS.has(h.mint))
        .sort((a, b) => Number(PRIORITY_MINTS.has(b.mint)) - Number(PRIORITY_MINTS.has(a.mint)) || (BigInt(b.amount) > BigInt(a.amount) ? 1 : -1));
      sources = [address, ...ranked.slice(0, lim.tokenAccountScan).map((h) => h.account)];
    } catch (err) {
      if (!(err instanceof RpcError)) throw err;
      // Holdings are unavailable from this provider right now: read the wallet's own history only, and say so.
      tokenAccountsListed = false;
    }
  }

  // Newest signatures of every live source, then a k-way merge by slot.
  const refused = new Set<number>();
  const lists = await mapLimit(sources, 4, async (source, i) => {
    const before = cursor?.[source];
    if (before === null) return [] as SignatureRow[]; // exhausted on an earlier page
    try {
      return await getSignatures(source, limit, before || undefined, opts);
    } catch (err) {
      // The address itself has to answer, and so does every source once paging has begun.
      if (source === address || cursor || !(err instanceof RpcError)) throw err;
      refused.add(i);
      return [] as SignatureRow[];
    }
  });

  const merged: (SignatureRow & { source: number })[] = [];
  lists.forEach((list, i) => {
    for (const row of list) merged.push({ ...row, source: i });
  });
  merged.sort((a, b) => b.slot - a.slot || (a.signature < b.signature ? -1 : 1));

  const seen = new Set<string>();
  const page: SignatureRow[] = [];
  const consumed = sources.map(() => 0);
  const last: (string | null)[] = sources.map(() => null);
  for (const row of merged) {
    if (page.length >= limit) break;
    consumed[row.source] += 1;
    last[row.source] = row.signature;
    if (!seen.has(row.signature)) {
      seen.add(row.signature);
      page.push(row);
    }
    // This source may have more rows that are newer than what the other
    // sources still hold. Stop here so pages stay in order.
    if (consumed[row.source] === lists[row.source].length && lists[row.source].length === limit) break;
  }

  const next: Cursor = {};
  sources.forEach((s, i) => {
    const before = cursor?.[s];
    const list = lists[i];
    if (before === null || list.length === 0) next[s] = null;
    else if (consumed[i] === list.length && list.length < limit) next[s] = null;
    else if (consumed[i] > 0) next[s] = last[i];
    else next[s] = before ?? "";
  });
  const hasMore = Object.values(next).some((v) => v !== null);

  let unavailable = 0;
  const loaded = await mapLimit(page, lim.txConcurrency, async (row) => {
    try {
      return await getTx(row.signature, opts);
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      unavailable += 1;
      return null;
    }
  });
  const txs = loaded.filter((t): t is ParsedTx => t !== null);
  if (page.length > 0 && txs.length === 0) {
    throw new RpcError("PROVIDER_LIMIT", "The transaction history could not be loaded from the provider right now.", 5);
  }

  // Everything the interface needs to name what it shows.
  const parties = new Set<string>();
  const mints = new Set<string>();
  const programs = new Set<string>();
  for (const tx of txs) {
    for (const p of tx.programs) programs.add(p);
    for (const m of tx.movements) {
      if (m.from) parties.add(m.from);
      if (m.to) parties.add(m.to);
      if (m.asset !== "SOL") mints.add(m.asset);
    }
  }
  parties.delete(address);

  const [accountsFull, tokens] = await Promise.all([
    getAccounts([...parties].slice(0, 300), opts).catch((err) => {
      if (!(err instanceof RpcError)) throw err;
      return {} as Record<string, AccountSummary>;
    }),
    getTokenInfo([...mints].slice(0, 200), opts).catch((err) => {
      if (!(err instanceof RpcError)) throw err;
      return {} as Record<string, TokenInfo>;
    }),
  ]);

  const accounts: ActivityPage["accounts"] = {};
  const labels: Record<string, KnownLabel> = {};
  for (const [a, s] of Object.entries(accountsFull)) {
    accounts[a] = { kind: s.kind, ownerProgram: s.ownerProgram };
    if (s.ownerProgram) programs.add(s.ownerProgram);
  }
  for (const a of [address, ...parties, ...programs, ...mints]) {
    const l = labelFor(a);
    if (l) labels[a] = l;
  }
  // Accounts a known program derives for this address, for one of the wallets it dealt with, or for a published wallet.
  const signers = [address, ...Object.entries(accountsFull).filter(([, s]) => s.kind === "wallet").map(([a]) => a)];
  const derived = await derivedLabels(signers, [address, ...parties]);
  for (const [a, l] of Object.entries(derived)) labels[a] ??= l;

  return {
    address,
    txs: txs.map((tx) => toActivityTx(tx, address)),
    cursor: hasMore ? encodeCursor(next) : null,
    coverage: {
      scanned: sources.length - refused.size,
      tokenAccounts,
      tokenAccountsScanned: Math.max(0, sources.length - 1 - refused.size),
      tokenAccountsListed,
      unavailable,
    },
    accounts,
    labels,
    tokens,
    fetchedAt: Date.now(),
    keyedProvider: hasKeyedProvider(),
  };
}

export function toActivityTx(tx: ParsedTx, address: string): ActivityTx {
  const net: Record<string, string> = {};
  if (tx.solChanges[address]) net.SOL = tx.solChanges[address];
  const prefix = address + ":";
  for (const [k, v] of Object.entries(tx.tokenChanges)) {
    if (k.startsWith(prefix)) net[k.slice(prefix.length)] = v;
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { tokenAccounts, solChanges, tokenChanges, mintDecimals, ...rest } = tx;
  return { ...rest, net };
}

// --- token supply and holders ---------------------------------------------------

export interface HolderRow {
  account: string;
  owner: string | null;
  amount: string;
}

/** The largest token accounts of a mint, with their owners. `program` is the token program the mint belongs to. */
export async function getLargestHolders(mint: string, program: string, opts: Opts = {}): Promise<{ rows: HolderRow[]; holding: number | null }> {
  const { rows, holding } = await largestTokenAccounts(mint, program, opts);
  const accounts = await getAccounts(
    rows.map((r) => r.address),
    opts,
  );
  return {
    holding,
    rows: rows.map((r) => ({
      account: r.address,
      owner: accounts[r.address]?.tokenAccount?.owner ?? null,
      amount: r.amount,
    })),
  };
}
