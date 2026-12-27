import "server-only";
import { TtlCache } from "@/lib/cache";
import { BALANCE_ACCOUNTS_MAX, readBalances } from "@/lib/token/balances";
import { PROGRAM_KINDS } from "@/lib/token/holders";
import { firstBlock, heldNow, readLaunchBlock, withoutPools, type LaunchBlock } from "@/lib/token/launch";
import { getAccounts, getSignatures, getTx, NotFoundError, type SignatureRow } from "./fetch";
import { DEX_PROGRAMS } from "./labels";
import { hasKeyedProvider, mapLimit, RpcError } from "./rpc";
import type { AccountSummary, ParsedTx } from "./types";
import { curveAt, LAUNCHLAB_PROGRAM, launchCandidates, PUMP_PROGRAM, type Candidates, type Curve } from "./venues";

/**
 * The block a token was created in, read from chain.
 *
 * Works for tokens launched on a bonding curve Agate knows: pump.fun, Raydium
 * LaunchLab, and whatever curve bond.rip used. The supply is minted into the curve,
 * so the oldest transactions of the curve's account are the creation and the first
 * purchases. A node lists an account's transactions newest first, which means
 * reading the list to its end. That is bounded.
 */

export interface LaunchReading {
  mint: string;
  /**
   * "found": the creation block was read.
   * "no-curve": none of the launch programs Agate knows has an account for this mint.
   * "too-much-history": the curve's list of transactions is longer than the budget.
   * "no-creation": the oldest block of the curve does not mint this token.
   */
  status: "found" | "no-curve" | "too-much-history" | "no-creation";
  /** Where the token was launched, such as "bond.rip". Null when no curve was found. */
  venue: string | null;
  /** The account of the bonding curve. Null when none was found. */
  curve: string | null;
  /** Signatures of the curve account that were read to reach its oldest block. */
  signaturesRead: number;
  block: LaunchBlock | null;
  /** The first block named the curve in more successful transactions than were read. */
  capped: boolean;
  /** Per buyer, what the accounts it received into hold now, base units. A buyer whose accounts were not answered is missing. */
  held: Record<string, string>;
  /** Sum over the buyers whose balance was read. Null when none was. */
  heldTotal: string | null;
  heldRead: number;
  /** Total supply now, base units. */
  supply: string;
  decimals: number;
}

/** The three things a reading asks a node for. Injected, so the reading can be tested against recorded data. */
export interface LaunchSource {
  accounts(addresses: string[]): Promise<Record<string, AccountSummary>>;
  signatures(address: string, limit: number, before: string | undefined): Promise<SignatureRow[]>;
  tx(sig: string): Promise<ParsedTx>;
}

export interface LaunchLimits {
  /** Signatures per request. */
  pageSize: number;
  /** Requests for signatures before the history counts as too long. */
  pages: number;
  /** Successful transactions read from the first block. */
  txs: number;
}

export type FoundBlock = Pick<LaunchReading, "status" | "signaturesRead" | "block" | "capped">;

/** Remembers creation blocks. A finalized creation never changes, so one reading serves every later request. */
export interface LaunchMemo {
  get(mint: string): FoundBlock | undefined;
  set(mint: string, found: FoundBlock): void;
}

async function findBlock(mint: string, curve: Curve, source: LaunchSource, limits: LaunchLimits): Promise<FoundBlock> {
  const rows: SignatureRow[] = [];
  let before: string | undefined;
  let complete = false;
  for (let page = 0; page < limits.pages; page += 1) {
    const got = await source.signatures(curve.account, limits.pageSize, before);
    rows.push(...got);
    if (got.length < limits.pageSize) {
      complete = true;
      break;
    }
    before = got[got.length - 1].signature;
  }
  const none = { signaturesRead: rows.length, block: null, capped: false };
  if (!complete) return { ...none, status: "too-much-history" };

  const block = firstBlock(rows.reverse());
  const succeeded = block.filter((r) => !r.failed);
  const wanted = succeeded.slice(0, limits.txs);
  const txs = await mapLimit(wanted, 6, (r) => source.tx(r.signature));
  const read = readLaunchBlock(txs, mint, curve.holder);
  if (!read) return { ...none, status: "no-creation" };
  // Only a block that also touched an exchange can have filled a pool, so only then is it worth asking who the receivers are.
  const pooled = txs.some((tx) => tx.programs.some((p) => p !== curve.program && DEX_PROGRAMS.has(p)));
  const receivers = pooled ? await source.accounts(read.buyers.map((b) => b.address)) : {};
  const bought = withoutPools(read, (address) => PROGRAM_KINDS.has(receivers[address]?.kind));
  return {
    status: "found",
    signaturesRead: rows.length,
    // Failed transactions are not fetched: they moved nothing. The list of signatures already says how many there were.
    block: { ...bought, txs: block.length, failed: block.length - succeeded.length },
    capped: succeeded.length > wanted.length,
  };
}

/** Which of the accounts a launch could have is there and belongs to the program it was derived from. */
async function findCurve(mint: string, at: Candidates, accounts: Record<string, AccountSummary>, source: LaunchSource): Promise<Curve | null> {
  const bond = accounts[at.bond]?.bond;
  if (bond?.mint === mint) {
    // bond.rip names the account of the curve. For most tokens it is the pool that was asked for already.
    const pool = accounts[bond.pool] ?? (await source.accounts([bond.pool]))[bond.pool];
    return curveAt(bond.pool, pool?.ownerProgram, "bond.rip");
  }
  // Anyone can send SOL to a derived address. Only an account the program itself owns is a bonding curve.
  for (const [program, account] of [[PUMP_PROGRAM, at.pump], ...at.launchLab.map((pool) => [LAUNCHLAB_PROGRAM, pool])]) {
    if (accounts[account]?.ownerProgram === program) return curveAt(account, program);
  }
  return null;
}

export async function readLaunch(mint: string, source: LaunchSource, limits: LaunchLimits, memo?: LaunchMemo): Promise<LaunchReading> {
  const at = await launchCandidates(mint);
  if (!at) throw new NotFoundError("This is not a valid Solana address.");
  const first = await source.accounts([mint, at.pump, at.bond, ...at.launchLab]);
  const info = first[mint]?.kind === "mint" ? first[mint].mint : undefined;
  if (!info) throw new NotFoundError("This address is not a token mint.");

  const curve = await findCurve(mint, at, first, source);
  const base = { mint, venue: curve?.venue ?? null, curve: curve?.account ?? null, supply: info.supply, decimals: info.decimals, held: {}, heldTotal: null, heldRead: 0 };
  if (!curve) return { ...base, status: "no-curve", signaturesRead: 0, block: null, capped: false };

  let found = memo?.get(mint);
  if (!found) {
    found = await findBlock(mint, curve, source, limits);
    if (found.status === "found") memo?.set(mint, found);
  }
  if (!found.block) return { ...base, ...found };

  const accounts = found.block.buyers.flatMap((b) => b.accounts).slice(0, BALANCE_ACCOUNTS_MAX);
  let now: ReturnType<typeof heldNow> = { byBuyer: {}, total: null, read: 0 };
  if (accounts.length > 0) {
    try {
      now = heldNow(found.block, readBalances(mint, await source.accounts(accounts)));
    } catch (err) {
      // The creation block is worth showing without today's balances. They stay unknown.
      if (!(err instanceof RpcError)) throw err;
    }
  }
  return {
    ...base,
    ...found,
    held: Object.fromEntries(Object.entries(now.byBuyer).map(([address, amount]) => [address, amount.toString()])),
    heldTotal: now.total === null ? null : now.total.toString(),
    heldRead: now.read,
  };
}

const blocks = new TtlCache<FoundBlock>(400);
const BLOCK_TTL = 12 * 60 * 60 * 1000;
const memo: LaunchMemo = {
  get: (mint) => blocks.get(mint)?.value,
  set: (mint, found) => blocks.set(mint, found, BLOCK_TTL),
};

/** The creation block of a mint, read through the configured providers. */
export function getLaunch(mint: string, opts: { signal?: AbortSignal } = {}): Promise<LaunchReading> {
  const source: LaunchSource = {
    accounts: (addresses) => getAccounts(addresses, opts),
    signatures: (address, limit, before) => getSignatures(address, limit, before, opts),
    tx: (sig) => getTx(sig, opts),
  };
  return readLaunch(mint, source, { pageSize: 1000, pages: hasKeyedProvider() ? 40 : 14, txs: 60 }, memo);
}
