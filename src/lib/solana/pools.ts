import "server-only";
import { TtlCache } from "@/lib/cache";
import { reserve, stepsOf, thinned, type Steps } from "@/lib/token/pressure";
import { TooLargeError } from "./rpc";
import { AMM_V4_AUTHORITY, AMM_V4_PROGRAM, CLMM_PROGRAM, CPMM_AUTHORITY, CPMM_PROGRAM, DAMM_AUTHORITY, DAMM_PROGRAM, DLMM_PROGRAM, POOLS, PUMPSWAP_PROGRAM, WHIRLPOOL_PROGRAM } from "./exchanges";
import { findAccounts, getAmounts, getRawAccounts, getTokenInfo, NotFoundError, type RawBytes } from "./fetch";
import { PROGRAMS } from "./labels";
import { at, heldIn, i128, product, readAmmV4, readClmm, readDamm, readDbc, readDlmm, readWhirlpool, u128, u64, vaultPool, type Shape } from "./ranges";
import { WSOL_MINT } from "./types";
import { BOND_PROGRAM, DBC_AUTHORITY, DBC_PROGRAM, LAUNCHLAB_AUTHORITY, LAUNCHLAB_PROGRAM, launchCandidates, PUMP_PROGRAM, readBondLaunch } from "./venues";

/**
 * The pools a token trades in.
 *
 * While a token is sold from its launch curve, that curve is the only one. Its address follows from the mint, or is
 * found by it. After that every exchange Agate can calculate with is asked for all pools that name the mint. A widely
 * held token has hundreds, nearly all of them with next to nothing inside. So first only what lies in them is read,
 * and then the largest ones in full. What is left out is counted and said.
 */

const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDT_MINT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
/** What other tokens are paid in. Nearly every pool names one of them, so no exchange is asked for theirs. */
const MONEY = new Set([WSOL_MINT, USDC_MINT, USDT_MINT]);
/** Orca's pool for SOL and USDC, where the price of SOL is read when a token has pools in both. */
const SOL_PRICE_POOL = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
/** How many pools of a token are read in full. */
const READ = 8;
/** With more pools than this, looking into each of them takes too many questions to a node. */
const AT_MOST = 5_000;
/** A pool with less than this part of the largest one is not worth a reading. */
const TOO_SMALL = BigInt(1000);
/** New pools are rare, so the list of a token's pools is kept for a while. What is in them is read every time. */
const KEPT_MS = 10 * 60_000;

export interface PoolSides {
  address: string;
  venue: string;
  /** Who holds the pool's tokens. Several pools of one program can share it. */
  holder: string;
  /** The token is still sold from its launch curve. */
  curve: boolean;
  /** How much of the token is in the pool, in base units. */
  held: string;
  /** What the pool can pay out, in base units of the quote. */
  payable: string;
  quoteMint: string;
  quoteSymbol: string | null;
  quoteDecimals: number;
  /** What it pays at which price: liquidity, upper and lower root of the price. */
  steps: Steps;
  /** The pool goes on below the last step. */
  cut: boolean;
}

/** What the reading knows of but did not read. */
export interface LeftOut {
  /** Pools in the same unit with less inside. */
  pools: number;
  /** Their part of what lies in all pools of that unit, in millionths. */
  part: number;
  /** How much of the token lies in pools that pay in something else, in base units. */
  elsewhere: string;
}

export interface PoolReading {
  mint: string;
  /** Pools Agate can calculate with, the one with the most of the token first. */
  pools: PoolSides[];
  left: LeftOut;
  /** The token has too many pools to look through them all, so none was read. */
  tooMany: boolean;
  /** The root of what one base unit of SOL costs in base units of USDC, with 64 binary places. Only where pools pay in both. */
  solRoot: string | null;
}

/** What a reading asks a node for. Injected, so it can be tested against recorded accounts. */
export interface PoolSource {
  accounts(addresses: string[]): Promise<Record<string, RawBytes | null>>;
  /** The accounts of a program that name an address at a place, cut to a slice. */
  search(program: string, size: number | null, offset: number, address: string, slice: { offset: number; length: number }): Promise<{ address: string; data: Uint8Array }[]>;
  /** What token accounts hold. */
  amounts(accounts: string[]): Promise<Record<string, bigint>>;
  token(mint: string): Promise<{ symbol: string | null; decimals: number | null }>;
}

const ZERO = BigInt(0);
const NO_QUOTE = PROGRAMS.system;
/** A pool with more steps is thinned out to this many, which changes a result by less than a hundredth. */
const STEPS_SENT = 400;

/** pump.fun's curve. Null once the token has moved on to a pool. */
export function readPumpCurve(address: string, d: Uint8Array): Shape | null {
  if (d.length < 49 || d[48] !== 0) return null;
  const named = d.length >= 115 ? at(d, 83) : NO_QUOTE;
  return curvePool(address, "pump.fun", address, named === NO_QUOTE ? WSOL_MINT : named, u64(d, 8), u64(d, 16), u64(d, 32));
}

/** A curve of Raydium LaunchLab. Its account counts what was sold and raised so far beside the two sides it started with. */
export function readLaunchLab(address: string, d: Uint8Array, mint: string): Shape | null {
  if (d.length < 365 || at(d, 205) !== mint || d[17] !== 0) return null;
  const raised = u64(d, 61);
  return curvePool(address, "Raydium LaunchLab", LAUNCHLAB_AUTHORITY, at(d, 237), u64(d, 37) - u64(d, 53), u64(d, 45) + raised, raised);
}

/** A curve that keeps count of its two sides itself. */
function curvePool(address: string, venue: string, holder: string, quoteMint: string, base: bigint, quote: bigint, payable: bigint): Shape {
  return { address, venue, holder, curve: true, quoteMint, held: base, needs: [], ladder: () => ({ ladder: product(base, quote, payable), cut: false }) };
}

/** A PumpSwap pool. Since 2026 it can count with more or less than it holds: a signed number beside the real balance. */
export function readPumpSwap(address: string, d: Uint8Array, mint: string): Shape | null {
  if (d.length < 203 || at(d, 43) !== mint) return null;
  return vaultPool({ address, venue: "PumpSwap", holder: address, quoteMint: at(d, 75), mint, baseVault: at(d, 139), quoteVault: at(d, 171), baseOwed: ZERO, quoteOwed: ZERO, extra: d.length >= 261 ? i128(d, 245) : ZERO });
}

/** A Raydium CPMM pool. Fees that wait to be collected lie in its accounts and do not belong to the pool. */
export function readCpmm(address: string, d: Uint8Array, mint: string): Shape | null {
  if (d.length < 413) return null;
  const [m0, m1] = [at(d, 168), at(d, 200)];
  if (m0 !== mint && m1 !== mint) return null;
  const side = (i: 0 | 1) => ({ vault: at(d, 72 + 32 * i), owed: u64(d, 341 + 8 * i) + u64(d, 357 + 8 * i) + u64(d, 397 + 8 * i) });
  const [base, quote] = m0 === mint ? [side(0), side(1)] : [side(1), side(0)];
  return vaultPool({ address, venue: "Raydium CPMM", holder: CPMM_AUTHORITY, quoteMint: m0 === mint ? m1 : m0, mint, baseVault: base.vault, quoteVault: quote.vault, baseOwed: base.owed, quoteOwed: quote.owed, extra: ZERO });
}

/** Reads the account of a pool by the program it belongs to. Null for a program Agate cannot calculate with, and for a curve that is over. */
export async function readShape(address: string, account: RawBytes | null | undefined, mint: string): Promise<Shape | null> {
  if (!account) return null;
  const d = account.data;
  switch (account.owner) {
    case PUMP_PROGRAM:
      return readPumpCurve(address, d);
    case PUMPSWAP_PROGRAM:
      return readPumpSwap(address, d, mint);
    case CPMM_PROGRAM:
      return readCpmm(address, d, mint);
    case AMM_V4_PROGRAM:
      return readAmmV4(address, d, mint, AMM_V4_AUTHORITY);
    case DAMM_PROGRAM:
      return readDamm(address, d, mint, DAMM_AUTHORITY);
    case LAUNCHLAB_PROGRAM:
      return readLaunchLab(address, d, mint);
    case DBC_PROGRAM:
      return readDbc(address, d, mint, DBC_AUTHORITY);
    case WHIRLPOOL_PROGRAM:
      return readWhirlpool(address, d, mint);
    case CLMM_PROGRAM:
      return readClmm(address, d, mint);
    case DLMM_PROGRAM:
      return readDlmm(address, d, mint);
    default:
      return null;
  }
}

const isMint = (a: RawBytes | null | undefined): a is RawBytes => !!a && (a.owner === PROGRAMS.token || a.owner === PROGRAMS.token2022) && (a.data.length === 82 || a.data[165] === 1);

interface PoolList {
  /** A launch curve at Meteora, which has no address of its own to work out. */
  curves: string[];
  pools: string[];
  left: LeftOut;
  tooMany: boolean;
}

const NOTHING_LEFT: LeftOut = { pools: 0, part: 0, elsewhere: "0" };
const TOO_MANY: PoolList = { curves: [], pools: [], left: NOTHING_LEFT, tooMany: true };
const sum = (list: bigint[]): bigint => list.reduce((s, n) => s + n, ZERO);

/** Every pool of the exchanges that names the mint, and which of them are worth reading. */
export async function listPools(mint: string, source: PoolSource): Promise<PoolList> {
  try {
    return await searchPools(mint, source);
  } catch (err) {
    if (err instanceof TooLargeError) return TOO_MANY;
    throw err;
  }
}

async function searchPools(mint: string, source: PoolSource): Promise<PoolList> {
  const sides = POOLS.flatMap((p) => ([0, 1] as const).map((side) => ({ ...p, side })));
  const [curves, price, ...found] = await Promise.all([
    source.search(DBC_PROGRAM, 424, 136, mint, { offset: 0, length: 0 }),
    source.accounts([SOL_PRICE_POOL]),
    ...sides.map(async ({ program, size, mints, vaults, side }) => {
      const from = Math.min(...mints, ...vaults);
      const rows = await source.search(program, size, mints[side], mint, { offset: from, length: Math.max(...mints, ...vaults) + 32 - from });
      return rows.map((r) => ({ address: r.address, quoteMint: at(r.data, mints[1 - side] - from), base: at(r.data, vaults[side] - from), quote: at(r.data, vaults[1 - side] - from) }));
    }),
  ]);
  const all = found.flat();
  if (all.length > AT_MOST) return TOO_MANY;
  const root = solRootOf(price[SOL_PRICE_POOL]);
  // SOL and USDC are compared by what a pool can pay. Nothing is known about the worth of other units, so there it is what the pool holds of the token.
  const isCash = (quote: string) => quote === WSOL_MINT || (quote === USDC_MINT && root !== null);
  const amounts = await source.amounts(all.map((p) => (isCash(p.quoteMint) ? p.quote : p.base)));
  const sized = all.map((p) => {
    const raw = amounts[isCash(p.quoteMint) ? p.quote : p.base] ?? ZERO;
    return { ...p, size: p.quoteMint === USDC_MINT && root !== null ? (raw << BigInt(128)) / (root * root) : raw };
  });
  const units = new Map<string, typeof sized>();
  for (const p of sized) {
    const unit = isCash(p.quoteMint) ? "cash" : p.quoteMint;
    units.set(unit, [...(units.get(unit) ?? []), p]);
  }
  const picked = [...units].map(([unit, pools]) => {
    pools.sort((a, b) => (a.size > b.size ? -1 : a.size < b.size ? 1 : 0));
    const read = pools.slice(0, READ).filter((p) => p.size > ZERO && p.size * TOO_SMALL >= pools[0].size);
    return { unit, pools, read };
  });
  // The unit with the most of the token in its pools is the one it trades in.
  const cash = picked.find((u) => u.unit === "cash");
  const inCash = cash ? await source.amounts(cash.read.map((p) => p.base)) : {};
  const held = new Map(picked.map((u) => [u, u.unit === "cash" ? sum(Object.values(inCash)) : sum(u.pools.map((p) => p.size))]));
  const main = [...picked].filter((u) => u.read.length > 0).sort((a, b) => (held.get(a)! > held.get(b)! ? -1 : held.get(a)! < held.get(b)! ? 1 : 0))[0];
  if (!main) return { curves: curves.map((c) => c.address), pools: [], left: NOTHING_LEFT, tooMany: false };
  const total = sum(main.pools.map((p) => p.size));
  return {
    curves: curves.map((c) => c.address),
    pools: main.read.map((p) => p.address),
    left: {
      pools: main.pools.filter((p) => p.size > ZERO).length - main.read.length,
      part: Number(((total - sum(main.read.map((p) => p.size))) * BigInt(1_000_000)) / total),
      elsewhere: String(sum(picked.filter((u) => u !== main).map((u) => held.get(u)!))),
    },
    tooMany: false,
  };
}

const solRootOf = (a: RawBytes | null | undefined): bigint | null => (a?.owner === WHIRLPOOL_PROGRAM && a.data.length >= 653 ? u128(a.data, 65) : null);

/** `lists` keeps which pools a token has. Without it they are looked up each time. */
export async function readPools(mint: string, source: PoolSource, lists?: TtlCache<PoolList>): Promise<PoolReading> {
  if (MONEY.has(mint)) return { mint, left: NOTHING_LEFT, tooMany: true, solRoot: null, pools: [] };
  const where = await launchCandidates(mint);
  if (!where) throw new NotFoundError("This is not a valid Solana address.");
  const known = lists?.get(mint)?.value;
  const first = await source.accounts([mint, where.pump, where.bond, ...where.launchLab, ...(known?.curves ?? []), ...(known?.pools ?? [])]);
  if (!isMint(first[mint])) throw new NotFoundError("This address is not a token mint.");

  const shapes = async (addresses: string[], accounts: Record<string, RawBytes | null>) => (await Promise.all(addresses.map((a) => readShape(a, accounts[a], mint)))).filter((s) => s !== null);
  // bond.rip can pair a token with anything, so only its own account says where the curve is.
  const bondData = first[where.bond]?.owner === BOND_PROGRAM ? first[where.bond]!.data : null;
  const bond = bondData && readBondLaunch(bondData);
  const named = bond?.mint === mint && !(bond.pool in first) ? [bond.pool] : [];
  const second = named.length > 0 ? await source.accounts(named) : {};
  let open = (await shapes([where.pump, ...where.launchLab, ...named, ...(known?.curves ?? [])], { ...first, ...second })).slice(0, 1);
  let left = NOTHING_LEFT;
  let tooMany = false;
  if (open.length === 0) {
    const list = known ?? (await listPools(mint, source));
    if (!known) lists?.set(mint, list, KEPT_MS);
    const accounts = known ? first : await source.accounts([...list.curves, ...list.pools]);
    open = (await shapes(list.curves, accounts)).slice(0, 1);
    if (open.length === 0) {
      open = await shapes(list.pools, accounts);
      ({ left, tooMany } = list);
    }
  }

  const needs = [...new Set(open.flatMap((s) => [...(typeof s.held === "string" ? [s.held] : []), ...s.needs]))];
  const both = [WSOL_MINT, USDC_MINT].every((q) => open.some((s) => s.quoteMint === q));
  const accounts = needs.length > 0 ? await source.accounts(both ? [...needs, SOL_PRICE_POOL] : needs) : {};
  const priced = both ? accounts[SOL_PRICE_POOL] : null;
  const ready = open.flatMap((s) => {
    const held = typeof s.held === "string" ? heldIn(accounts[s.held], mint) : s.held;
    const quoteMint = s.paidIn ? s.paidIn(accounts) : s.quoteMint;
    const read = held !== null && quoteMint ? s.ladder(accounts) : null;
    // A pool without buyers stays in the list: it pays nothing, and what it holds is known.
    return read && held !== null && quoteMint ? [{ ...s, held, quoteMint, ...read }] : [];
  });
  ready.sort((a, b) => (a.held === b.held ? 0 : a.held > b.held ? -1 : 1));

  const units = new Map<string, { symbol: string | null; decimals: number | null }>([[WSOL_MINT, { symbol: "SOL", decimals: 9 }]]);
  await Promise.all([...new Set(ready.map((p) => p.quoteMint))].filter((q) => !units.has(q)).map(async (q) => units.set(q, await source.token(q))));
  return {
    mint,
    left,
    tooMany,
    solRoot: solRootOf(priced)?.toString() ?? null,
    pools: ready.flatMap((p) => {
      const unit = units.get(p.quoteMint)!;
      if (unit.decimals === null) return [];
      const { address, venue, holder, curve, quoteMint, cut } = p;
      return [{ address, venue, holder, curve, held: String(p.held), payable: String(reserve(p.ladder)), quoteMint, quoteSymbol: unit.symbol, quoteDecimals: unit.decimals, steps: stepsOf(thinned(p.ladder, STEPS_SENT)), cut }];
    }),
  };
}

const lists = new TtlCache<PoolList>(300);

/** The pools of a mint, read through the configured providers. */
export function getPools(mint: string, opts: { signal?: AbortSignal } = {}): Promise<PoolReading> {
  return readPools(
    mint,
    {
      accounts: (addresses) => getRawAccounts(addresses, opts),
      search: (program, size, offset, address, slice) => findAccounts(program, size, offset, address, slice, opts),
      amounts: (accounts) => getAmounts(accounts, opts),
      token: async (quote) => (await getTokenInfo([quote], opts))[quote],
    },
    lists,
  );
}
