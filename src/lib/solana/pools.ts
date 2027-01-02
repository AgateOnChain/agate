import "server-only";
import { reserve, stepsOf, thinned, type Steps } from "@/lib/token/pressure";
import { findAccounts, getRawAccounts, getTokenInfo, NotFoundError, type RawBytes } from "./fetch";
import { PROGRAMS } from "./labels";
import { AMM_V4_PROGRAM, at, bytes, CLMM_PROGRAM, DAMM_PROGRAM, derive, DLMM_PROGRAM, heldIn, i128, product, readAmmV4, readClmm, readDamm, readDbc, readDlmm, readWhirlpool, u128, u64, vaultPool, WHIRLPOOL_PROGRAM, type Shape } from "./ranges";
import { WSOL_MINT } from "./types";
import { BOND_PROGRAM, DBC_AUTHORITY, DBC_PROGRAM, LAUNCHLAB_AUTHORITY, LAUNCHLAB_PROGRAM, launchCandidates, PUMP_PROGRAM, readBondLaunch } from "./venues";

/**
 * The pools a token trades in.
 *
 * They are found in two ways. A launch curve and the pool that follows it have addresses that can be worked out from
 * the mint alone. And where an exchange is among the token's largest accounts, that account leads to its pool: it
 * belongs to the pool itself, or to one address that signs for all pools of a program, and then the program's pool
 * that names the account is looked up. Nothing is taken on trust: every pool has to belong to its program and name
 * the mint.
 */

export const PUMPSWAP_PROGRAM = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA";
export const CPMM_PROGRAM = "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C";
/** Signs for the tokens of every Raydium CPMM pool. */
export const CPMM_AUTHORITY = "GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL";
/** The same for Raydium AMM v4 and Meteora DAMM v2. */
export const AMM_V4_AUTHORITY = "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1";
export const DAMM_AUTHORITY = "HLnpSz9h2S4hiLQ43rnSD9XkcUThA7B8hQMKmDaiTLcC";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/** Raydium numbers its fee settings from zero, and a pool's address depends on the one it uses. 26 exist, a few more are allowed for. */
const CPMM_CONFIGS = 32;
/** Orca's pool for SOL and USDC, where the price of SOL is read when a token has pools in both. */
const SOL_PRICE_POOL = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
/** How many accounts of exchanges one question can name. */
export const AT_MOST = 6;

/** Addresses that sign for all pools of a program, and where a pool of it names its two accounts. */
const SHARED: Record<string, { program: string; size: number; vaults: number[] }> = {
  [AMM_V4_AUTHORITY]: { program: AMM_V4_PROGRAM, size: 752, vaults: [336, 368] },
  [CPMM_AUTHORITY]: { program: CPMM_PROGRAM, size: 637, vaults: [72, 104] },
  [DAMM_AUTHORITY]: { program: DAMM_PROGRAM, size: 1112, vaults: [232, 264] },
  [DBC_AUTHORITY]: { program: DBC_PROGRAM, size: 424, vaults: [168] },
};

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

export interface PoolReading {
  mint: string;
  /** Pools Agate can calculate with, the one with the most of the token first. */
  pools: PoolSides[];
  /** The root of what one base unit of SOL costs in base units of USDC, with 64 binary places. Only where pools pay in both. */
  solRoot: string | null;
}

/** What a reading asks a node for. Injected, so it can be tested against recorded accounts. */
export interface PoolSource {
  accounts(addresses: string[]): Promise<Record<string, RawBytes | null>>;
  /** The accounts of a program of this size that name an address at this place. */
  search(program: string, size: number, offset: number, address: string): Promise<Record<string, RawBytes>>;
  token(mint: string): Promise<{ symbol: string | null; decimals: number | null }>;
}

const ZERO = BigInt(0);
const NO_QUOTE = PROGRAMS.system;
/** A pool with more steps is thinned out to this many, which changes a result by less than a hundredth. */
const STEPS_SENT = 400;

/** pump.fun's curve. Null once the token has moved on to a pool. */
export function readPumpCurve(address: string, d: Uint8Array): { open: Shape | null; quoteMint: string } | null {
  if (d.length < 49) return null;
  const named = d.length >= 115 ? at(d, 83) : NO_QUOTE;
  const quoteMint = named === NO_QUOTE ? WSOL_MINT : named;
  return { open: d[48] === 0 ? curvePool(address, "pump.fun", address, quoteMint, u64(d, 8), u64(d, 16), u64(d, 32)) : null, quoteMint };
}

/** A curve of Raydium LaunchLab. Its account counts what was sold and raised so far beside the two sides it started with. */
export function readLaunchLab(address: string, d: Uint8Array, mint: string): { open: Shape | null; quoteMint: string } | null {
  if (d.length < 365 || at(d, 205) !== mint) return null;
  const quoteMint = at(d, 237);
  const raised = u64(d, 61);
  return { open: d[17] === 0 ? curvePool(address, "Raydium LaunchLab", LAUNCHLAB_AUTHORITY, quoteMint, u64(d, 37) - u64(d, 53), u64(d, 45) + raised, raised) : null, quoteMint };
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
    case PUMPSWAP_PROGRAM:
      return readPumpSwap(address, d, mint);
    case CPMM_PROGRAM:
      return readCpmm(address, d, mint);
    case AMM_V4_PROGRAM:
      return readAmmV4(address, d, mint, AMM_V4_AUTHORITY);
    case DAMM_PROGRAM:
      return readDamm(address, d, mint, DAMM_AUTHORITY);
    case LAUNCHLAB_PROGRAM:
      return readLaunchLab(address, d, mint)?.open ?? null;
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

/** `exchanges` are token accounts of this mint that belong to exchanges, as far as the asker knows them. */
export async function readPools(mint: string, source: PoolSource, exchanges: string[] = []): Promise<PoolReading> {
  const where = await launchCandidates(mint);
  if (!where) throw new NotFoundError("This is not a valid Solana address.");
  const first = await source.accounts([mint, where.pump, where.bond, ...where.launchLab, ...exchanges]);
  if (!isMint(first[mint])) throw new NotFoundError("This address is not a token mint.");

  const pumpData = first[where.pump]?.owner === PUMP_PROGRAM ? first[where.pump]!.data : null;
  const pump = pumpData && readPumpCurve(where.pump, pumpData);
  // bond.rip can pair a token with anything, so only its own account says where the curve is.
  const bondData = first[where.bond]?.owner === BOND_PROGRAM ? first[where.bond]!.data : null;
  const bond = bondData && readBondLaunch(bondData);
  const named = bond?.mint === mint ? [bond.pool] : [];

  // The owner of an exchange's account is its pool, or signs for all pools of a program.
  const owners = exchanges.filter((a) => heldIn(first[a], mint) !== null).map((account) => ({ account, owner: at(first[account]!.data, 32) }));
  const direct = owners.filter((o) => !SHARED[o.owner]).map((o) => o.owner);
  const searched = owners.flatMap(({ account, owner }) => {
    const of = SHARED[owner];
    return of ? of.vaults.map((offset) => source.search(of.program, of.size, offset, account)) : [];
  });
  const wanted = [...new Set([...named, ...direct])].filter((a) => !(a in first));
  const [second, ...hits] = await Promise.all([wanted.length > 0 ? source.accounts(wanted) : {}, ...searched]);
  const seen: Record<string, RawBytes | null> = Object.assign({}, first, second, ...hits);
  const labs = [...where.launchLab, ...named].flatMap((a) => (seen[a]?.owner === LAUNCHLAB_PROGRAM ? (readLaunchLab(a, seen[a]!.data, mint) ?? []) : []));

  const shapes = new Map<string, Shape>();
  const keep = (s: Shape | null) => s && shapes.set(s.address, s);
  keep(pump?.open ?? null);
  for (const a of new Set([...where.launchLab, ...wanted, ...hits.flatMap((h) => Object.keys(h))])) keep(await readShape(a, seen[a], mint));

  if (![...shapes.values()].some((s) => s.curve)) {
    const quotes = labs.length > 0 ? labs.map((c) => c.quoteMint) : [WSOL_MINT, USDC_MINT];
    const derived = (await Promise.all([pumpSwapAddress(mint, pump?.quoteMint ?? WSOL_MINT).then((a) => [a]), ...quotes.filter((q) => q !== mint).map((q) => cpmmAddresses(mint, q))])).flat().filter((a) => !shapes.has(a));
    const found = await source.accounts(derived);
    for (const a of derived) keep(await readShape(a, found[a], mint));
  }

  const open = [...shapes.values()];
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
    solRoot: priced?.owner === WHIRLPOOL_PROGRAM && priced.data.length >= 653 ? String(u128(priced.data, 65)) : null,
    pools: ready.flatMap((p) => {
      const unit = units.get(p.quoteMint)!;
      if (unit.decimals === null) return [];
      const { address, venue, holder, curve, quoteMint, cut } = p;
      return [{ address, venue, holder, curve, held: String(p.held), payable: String(reserve(p.ladder)), quoteMint, quoteSymbol: unit.symbol, quoteDecimals: unit.decimals, steps: stepsOf(thinned(p.ladder, STEPS_SENT)), cut }];
    }),
  };
}

/** The pools of a mint, read through the configured providers. */
export function getPools(mint: string, exchanges: string[] = [], opts: { signal?: AbortSignal } = {}): Promise<PoolReading> {
  return readPools(
    mint,
    {
      accounts: (addresses) => getRawAccounts(addresses, opts),
      search: (program, size, offset, address) => findAccounts(program, size, offset, address, opts),
      token: async (quote) => (await getTokenInfo([quote], opts))[quote],
    },
    exchanges,
  );
}
