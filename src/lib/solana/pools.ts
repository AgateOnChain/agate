import "server-only";
import { address as toAddress, getAddressDecoder, getAddressEncoder, getProgramDerivedAddress } from "@solana/kit";
import { getRawAccounts, getTokenInfo, NotFoundError, type RawBytes } from "./fetch";
import { PROGRAMS } from "./labels";
import { WSOL_MINT } from "./types";
import { BOND_PROGRAM, LAUNCHLAB_AUTHORITY, LAUNCHLAB_PROGRAM, launchCandidates, PUMP_PROGRAM, readBondLaunch } from "./venues";

/**
 * The pool a token trades in, found from the mint alone.
 *
 * The programs below derive the address of a pool from the mint and keep one rule for its price: the two sides
 * multiplied with each other stay the same. Pools that spread their liquidity over price ranges keep other rules
 * and are not read. Each layout was compared with sales on mainnet: what they paid is what these numbers give,
 * less the fee.
 */

export const PUMPSWAP_PROGRAM = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA";
export const CPMM_PROGRAM = "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C";
/** Signs for the tokens of every Raydium CPMM pool. */
export const CPMM_AUTHORITY = "GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/** Raydium numbers its fee settings from zero, and a pool's address depends on the one it uses. 26 exist, a few more are allowed for. */
const CPMM_CONFIGS = 32;

export interface PoolReading {
  mint: string;
  /** "none": no pool of this token was found that Agate can calculate with. */
  status: "found" | "none";
  pool: {
    address: string;
    venue: string;
    /** Who holds the pool's tokens. Several pools of one program can share it. */
    holder: string;
    /** The token is still sold from its launch curve. */
    curve: boolean;
    /** Base units. `quote` is what the pool counts with, `payable` what it can pay out. */
    base: string;
    quote: string;
    payable: string;
    quoteMint: string;
    quoteSymbol: string | null;
    quoteDecimals: number;
  } | null;
}

/** What a reading asks a node for. Injected, so it can be tested against recorded accounts. */
export interface PoolSource {
  accounts(addresses: string[]): Promise<Record<string, RawBytes | null>>;
  token(mint: string): Promise<{ symbol: string | null; decimals: number | null }>;
}

const encoder = getAddressEncoder();
const decoder = getAddressDecoder();
const ZERO = BigInt(0);
const NO_QUOTE = PROGRAMS.system;

const bytes = (address: string): Uint8Array => new Uint8Array(encoder.encode(toAddress(address)));
const at = (d: Uint8Array, offset: number): string => decoder.decode(d.subarray(offset, offset + 32));
const u64 = (d: Uint8Array, offset: number): bigint => new DataView(d.buffer, d.byteOffset, d.byteLength).getBigUint64(offset, true);

async function derive(program: string, ...seeds: (string | Uint8Array)[]): Promise<string> {
  const [found] = await getProgramDerivedAddress({ programAddress: toAddress(program), seeds });
  return found;
}

/** A pool before the balances of its two accounts are known, or with them where the pool keeps count itself. */
interface Found {
  address: string;
  venue: string;
  holder: string;
  curve: boolean;
  quoteMint: string;
  sides: { base: bigint; quote: bigint; payable: bigint } | { baseVault: string; quoteVault: string; baseOwed: bigint; quoteOwed: bigint; extra: bigint };
}

/** pump.fun's curve. Null once the token has moved on to a pool. */
export function readPumpCurve(address: string, d: Uint8Array): { open: Found | null; quoteMint: string } | null {
  if (d.length < 49) return null;
  const named = d.length >= 115 ? at(d, 83) : NO_QUOTE;
  const quoteMint = named === NO_QUOTE ? WSOL_MINT : named;
  const [base, quote, payable] = [u64(d, 8), u64(d, 16), u64(d, 32)];
  const open = d[48] === 0 && base > ZERO ? { address, venue: "pump.fun", holder: address, curve: true, quoteMint, sides: { base, quote, payable } } : null;
  return { open, quoteMint };
}

/** A curve of Raydium LaunchLab. Its account counts what was sold and raised so far beside the two sides it started with. */
export function readLaunchLab(address: string, d: Uint8Array, mint: string): { open: Found | null; quoteMint: string } | null {
  if (d.length < 365 || at(d, 205) !== mint) return null;
  const quoteMint = at(d, 237);
  const payable = u64(d, 61);
  const base = u64(d, 37) - u64(d, 53);
  const open = d[17] === 0 && base > ZERO ? { address, venue: "Raydium LaunchLab", holder: LAUNCHLAB_AUTHORITY, curve: true, quoteMint, sides: { base, quote: u64(d, 45) + payable, payable } } : null;
  return { open, quoteMint };
}

/** A PumpSwap pool. Since 2026 it can count with more or less than it holds: a signed number beside the real balance. */
export function readPumpSwap(address: string, d: Uint8Array, mint: string): Found | null {
  if (d.length < 203 || at(d, 43) !== mint) return null;
  const extra = d.length >= 261 ? BigInt.asIntN(128, u64(d, 245) | (u64(d, 253) << BigInt(64))) : ZERO;
  return { address, venue: "PumpSwap", holder: address, curve: false, quoteMint: at(d, 75), sides: { baseVault: at(d, 139), quoteVault: at(d, 171), baseOwed: ZERO, quoteOwed: ZERO, extra } };
}

/** A Raydium CPMM pool. Fees that wait to be collected lie in its accounts and do not belong to the pool. */
export function readCpmm(address: string, d: Uint8Array, mint: string): Found | null {
  if (d.length < 413) return null;
  const [m0, m1] = [at(d, 168), at(d, 200)];
  if (m0 !== mint && m1 !== mint) return null;
  const side = (i: 0 | 1) => ({ vault: at(d, 72 + 32 * i), owed: u64(d, 341 + 8 * i) + u64(d, 357 + 8 * i) + u64(d, 397 + 8 * i) });
  const [base, quote] = m0 === mint ? [side(0), side(1)] : [side(1), side(0)];
  return { address, venue: "Raydium CPMM", holder: CPMM_AUTHORITY, curve: false, quoteMint: m0 === mint ? m1 : m0, sides: { baseVault: base.vault, quoteVault: quote.vault, baseOwed: base.owed, quoteOwed: quote.owed, extra: ZERO } };
}

/** The pool pump.fun opens when a curve is sold out. */
export async function pumpSwapAddress(mint: string, quoteMint: string): Promise<string> {
  const creator = await derive(PUMP_PROGRAM, "pool-authority", bytes(mint));
  return derive(PUMPSWAP_PROGRAM, "pool", new Uint8Array([0, 0]), bytes(creator), bytes(mint), bytes(quoteMint));
}

let configs: Promise<string[]> | null = null;
/** The pools Raydium CPMM could keep for this pair, one for each fee setting. */
export async function cpmmAddresses(mint: string, quoteMint: string): Promise<string[]> {
  configs ??= Promise.all(Array.from({ length: CPMM_CONFIGS }, (_, i) => derive(CPMM_PROGRAM, "amm_config", new Uint8Array([i >> 8, i & 255]))));
  const [a, b] = [bytes(mint), bytes(quoteMint)];
  const first = a.findIndex((v, i) => v !== b[i]);
  const pair = first >= 0 && a[first] < b[first] ? [a, b] : [b, a];
  return Promise.all((await configs).map((config) => derive(CPMM_PROGRAM, "pool", bytes(config), ...pair)));
}

const isMint = (a: RawBytes | null | undefined): a is RawBytes => !!a && (a.owner === PROGRAMS.token || a.owner === PROGRAMS.token2022) && (a.data.length === 82 || a.data[165] === 1);
/** What a token account holds, or null when it is not one for this mint. */
const held = (a: RawBytes | null | undefined, mint: string): bigint | null => (a && a.data.length >= 72 && at(a.data, 0) === mint ? u64(a.data, 64) : null);

export async function readPool(mint: string, source: PoolSource): Promise<PoolReading> {
  const where = await launchCandidates(mint);
  if (!where) throw new NotFoundError("This is not a valid Solana address.");
  const first = await source.accounts([mint, where.pump, where.bond, ...where.launchLab]);
  if (!isMint(first[mint])) throw new NotFoundError("This address is not a token mint.");

  const owned = (accounts: Record<string, RawBytes | null>, address: string, program: string) => (accounts[address]?.owner === program ? accounts[address].data : null);
  const pumpData = owned(first, where.pump, PUMP_PROGRAM);
  const pump = pumpData && readPumpCurve(where.pump, pumpData);
  // bond.rip can pair a token with anything, so only its own account says where the curve is.
  const bondData = owned(first, where.bond, BOND_PROGRAM);
  const bond = bondData && readBondLaunch(bondData);
  const named = bond?.mint === mint && !(bond.pool in first) ? await source.accounts([bond.pool]) : {};
  const curves = { ...first, ...named };
  const lab = [...where.launchLab, ...Object.keys(named)]
    .map((address) => {
      const d = owned(curves, address, LAUNCHLAB_PROGRAM);
      return d && readLaunchLab(address, d, mint);
    })
    .filter((c) => c !== null);

  let found = [pump?.open, ...lab.map((c) => c.open)].filter((p): p is Found => !!p);
  if (found.length === 0) {
    const quotes = lab.length > 0 ? lab.map((c) => c.quoteMint) : [WSOL_MINT, USDC_MINT];
    const [swap, ...cpmm] = await Promise.all([pumpSwapAddress(mint, pump?.quoteMint ?? WSOL_MINT), ...quotes.filter((q) => q !== mint).map((q) => cpmmAddresses(mint, q))]);
    const pools = await source.accounts([swap, ...cpmm.flat()]);
    const swapData = owned(pools, swap, PUMPSWAP_PROGRAM);
    found = [
      swapData && readPumpSwap(swap, swapData, mint),
      ...cpmm.flat().map((address) => {
        const d = owned(pools, address, CPMM_PROGRAM);
        return d && readCpmm(address, d, mint);
      }),
    ].filter((p): p is Found => !!p);
  }

  const vaults = found.flatMap((p) => ("base" in p.sides ? [] : [p.sides.baseVault, p.sides.quoteVault]));
  const balances = vaults.length > 0 ? await source.accounts(vaults) : {};
  const ready = found.flatMap((p) => {
    if ("base" in p.sides) return [{ ...p, sides: p.sides }];
    const base = held(balances[p.sides.baseVault], mint);
    const quote = held(balances[p.sides.quoteVault], p.quoteMint);
    if (base === null || quote === null) return [];
    const payable = quote - p.sides.quoteOwed;
    return [{ ...p, sides: { base: base - p.sides.baseOwed, quote: payable + p.sides.extra, payable } }];
  });
  // The pool with the most of the token in it is where a sale does the least. Sides that are not above zero have no price.
  const deepest = ready.filter((p) => p.sides.base > ZERO && p.sides.quote > ZERO && p.sides.payable >= ZERO).sort((a, b) => (a.sides.base > b.sides.base ? -1 : a.sides.base < b.sides.base ? 1 : 0))[0];
  if (!deepest) return { mint, status: "none", pool: null };

  const { sides, quoteMint, ...rest } = deepest;
  const paidIn = quoteMint === WSOL_MINT ? { symbol: "SOL", decimals: 9 } : await source.token(quoteMint);
  if (paidIn.decimals === null) return { mint, status: "none", pool: null };
  return {
    mint,
    status: "found",
    pool: { ...rest, base: String(sides.base), quote: String(sides.quote), payable: String(sides.payable), quoteMint, quoteSymbol: paidIn.symbol, quoteDecimals: paidIn.decimals },
  };
}

/** The pool of a mint, read through the configured providers. */
export function getPool(mint: string, opts: { signal?: AbortSignal } = {}): Promise<PoolReading> {
  return readPool(mint, {
    accounts: (addresses) => getRawAccounts(addresses, opts),
    token: async (quote) => (await getTokenInfo([quote], opts))[quote],
  });
}
