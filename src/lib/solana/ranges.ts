import "server-only";
import { address as toAddress, getAddressDecoder, getAddressEncoder, getProgramDerivedAddress } from "@solana/kit";
import { FINE, type Ladder, type Range } from "@/lib/token/pressure";
import type { RawBytes } from "./fetch";

/**
 * How the programs of the large exchanges keep the price of a pool, read into ranges.
 *
 * A pool either keeps one rule for all prices or spreads its liquidity over steps of the price. For the second
 * kind the steps lie in accounts of their own, whose addresses follow from the pool and a number. Each layout was
 * compared with sales on mainnet: what they paid is what these ranges give, less the fee.
 */

export const AMM_V4_PROGRAM = "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8";
export const CLMM_PROGRAM = "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK";
export const WHIRLPOOL_PROGRAM = "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc";
export const DLMM_PROGRAM = "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo";
export const DAMM_PROGRAM = "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG";

/** How many accounts with steps are read for one pool. They reach from today's price downwards. */
export const STEP_ACCOUNTS = 48;

const encoder = getAddressEncoder();
const decoder = getAddressDecoder();
const ZERO = BigInt(0);
const ONE = BigInt(1);
const Q64 = BigInt(64);

export const bytes = (address: string): Uint8Array => new Uint8Array(encoder.encode(toAddress(address)));
export const at = (d: Uint8Array, offset: number): string => decoder.decode(d.subarray(offset, offset + 32));
const view = (d: Uint8Array): DataView => new DataView(d.buffer, d.byteOffset, d.byteLength);
export const u64 = (d: Uint8Array, offset: number): bigint => view(d).getBigUint64(offset, true);
export const u128 = (d: Uint8Array, offset: number): bigint => u64(d, offset) | (u64(d, offset + 8) << Q64);
export const i128 = (d: Uint8Array, offset: number): bigint => BigInt.asIntN(128, u128(d, offset));
const i32 = (d: Uint8Array, offset: number): number => view(d).getInt32(offset, true);
const u16 = (d: Uint8Array, offset: number): number => view(d).getUint16(offset, true);

export async function derive(program: string, ...seeds: (string | Uint8Array)[]): Promise<string> {
  const [found] = await getProgramDerivedAddress({ programAddress: toAddress(program), seeds });
  return found;
}

/** The whole square root. */
export function root(n: bigint): bigint {
  if (n < BigInt(2)) return n;
  let x = ONE << BigInt((n.toString(2).length + 1) >> 1);
  for (;;) {
    const y = (x + n / x) >> ONE;
    if (y >= x) return x;
    x = y;
  }
}

/** A pool that keeps the product of its two sides, as one range. It ends where the pool has paid out what it holds. */
export function product(base: bigint, quote: bigint, payable: bigint): Ladder {
  if (base <= ZERO || quote <= ZERO || payable <= ZERO) return [];
  const from = root((quote << (Q64 + Q64)) / base);
  // A price never gets to zero, so a pool that can pay out everything ends where a 16-millionth of it is left.
  const end = payable >= quote ? from >> BigInt(24) : (from * (quote - payable)) / quote;
  const to = end > ZERO ? end : ONE;
  return from > to ? [{ liquidity: root((base * quote) << (FINE + FINE)), from, to }] : [];
}

/** The accounts of a pool that have to be read before its ranges are known. */
export interface Shape {
  address: string;
  venue: string;
  /** Who holds the pool's tokens. Several pools of one program can share it. */
  holder: string;
  /** The token is still sold from its launch curve. */
  curve: boolean;
  quoteMint: string;
  /** The account with the pool's side of the token, or how much there is of it. */
  held: string | bigint;
  /** Accounts to read next, and the ranges they give. `cut`: the pool goes on below what was read. */
  needs: string[];
  ladder(accounts: Record<string, RawBytes | null>): { ladder: Ladder; cut: boolean } | null;
  /** Where the account of the pool does not say what the token is paid in, one of `needs` does. */
  paidIn?(accounts: Record<string, RawBytes | null>): string | null;
}

/** What a token account of this mint holds, or null when it is none. */
export const heldIn = (a: RawBytes | null | undefined, mint: string): bigint | null => (a && a.data.length >= 72 && at(a.data, 0) === mint ? u64(a.data, 64) : null);

/** Which side of a pool the token is on. The programs count prices as the second mint for the first. */
function sideOf(d: Uint8Array, first: number, second: number, mint: string): { isFirst: boolean; quoteMint: string } | null {
  const [a, b] = [at(d, first), at(d, second)];
  return a === mint ? { isFirst: true, quoteMint: b } : b === mint ? { isFirst: false, quoteMint: a } : null;
}

/** A price of the other side, seen from the token. */
const flip = (sqrt: bigint): bigint => (ONE << (Q64 + Q64)) / sqrt;

/** A range between two prices of the program, seen from the token. */
function range(liquidity: bigint, near: bigint, far: bigint, isFirst: boolean): Range[] {
  if (liquidity <= ZERO || near <= ZERO || far <= ZERO) return [];
  const [from, to] = isFirst ? [near, far] : [flip(near), flip(far)];
  return from > to ? [{ liquidity: liquidity << FINE, from, to }] : [];
}

/** A Raydium AMM v4 pool. What its two accounts hold, less what waits to be taken out. */
export function readAmmV4(address: string, d: Uint8Array, mint: string, holder: string): Shape | null {
  if (d.length !== 752) return null;
  const side = sideOf(d, 400, 432, mint);
  if (!side) return null;
  const [base, quote] = side.isFirst ? [0, 1] : [1, 0];
  const vaults = [at(d, 336), at(d, 368)];
  const owed = [u64(d, 192), u64(d, 200)];
  return vaultPool({ address, venue: "Raydium AMM v4", holder, quoteMint: side.quoteMint, mint, baseVault: vaults[base], quoteVault: vaults[quote], baseOwed: owed[base], quoteOwed: owed[quote], extra: ZERO });
}

/** A pool that keeps the product of what two accounts hold. */
export function vaultPool(p: { address: string; venue: string; holder: string; quoteMint: string; mint: string; baseVault: string; quoteVault: string; baseOwed: bigint; quoteOwed: bigint; extra: bigint }): Shape {
  return {
    address: p.address,
    venue: p.venue,
    holder: p.holder,
    curve: false,
    quoteMint: p.quoteMint,
    held: p.baseVault,
    needs: [p.quoteVault],
    ladder(accounts) {
      const base = heldIn(accounts[p.baseVault], p.mint);
      const quote = heldIn(accounts[p.quoteVault], p.quoteMint);
      if (base === null || quote === null) return null;
      const payable = quote - p.quoteOwed;
      return { ladder: product(base - p.baseOwed, payable + p.extra, payable), cut: false };
    },
  };
}

/** A Meteora DAMM v2 pool: the same liquidity at every price between two ends. */
export function readDamm(address: string, d: Uint8Array, mint: string, holder: string): Shape | null {
  if (d.length < 1112) return null;
  const side = sideOf(d, 168, 200, mint);
  if (!side) return null;
  const [liquidity, least, most, now] = [u128(d, 360) >> Q64, u128(d, 424), u128(d, 440), u128(d, 456)];
  return {
    address,
    venue: "Meteora DAMM v2",
    holder,
    curve: false,
    quoteMint: side.quoteMint,
    held: at(d, side.isFirst ? 232 : 264),
    needs: [],
    ladder: () => ({ ladder: range(liquidity, now, side.isFirst ? least : most, side.isFirst), cut: false }),
  };
}

/** A Meteora launch curve. Its settings name up to twenty prices and the liquidity below each. */
export function readDbc(address: string, d: Uint8Array, mint: string, holder: string): (Shape & { open: boolean }) | null {
  if (d.length < 424 || at(d, 136) !== mint) return null;
  const config = at(d, 72);
  const now = u128(d, 280);
  return {
    address,
    venue: "Meteora",
    holder,
    curve: true,
    quoteMint: "",
    paidIn: (accounts) => (accounts[config] && accounts[config].data.length >= 1048 ? at(accounts[config].data, 8) : null),
    held: u64(d, 232),
    needs: [config],
    open: d[305] === 0,
    ladder(accounts) {
      const c = accounts[config]?.data;
      if (!c || c.length < 1048) return null;
      const start = u128(c, 392);
      const points = Array.from({ length: 20 }, (_, i) => ({ upper: u128(c, 408 + 32 * i), liquidity: u128(c, 424 + 32 * i) >> Q64 })).filter((p) => p.upper > ZERO);
      const ladder = points
        .map((p, i) => ({ ...p, lower: i === 0 ? start : points[i - 1].upper }))
        .filter((p) => p.lower < now)
        .flatMap((p) => range(p.liquidity, p.upper < now ? p.upper : now, p.lower, true))
        .reverse();
      return { ladder, cut: false };
    },
  };
}

// --- pools with their liquidity in steps ----------------------------------------

/** The root of 1.0001 to the power of a tick, with 64 binary places. Within a few billionths of what the programs use. */
export function tickRoot(tick: number): bigint {
  // Squaring by halves with 96 places keeps the error far below one tick.
  const places = BigInt(96);
  const one = ONE << places;
  let factor = root(((one * BigInt(10_001)) / BigInt(10_000)) << places);
  let result = one;
  for (let n = Math.abs(tick); n > 0; n >>= 1) {
    if (n & 1) result = (result * factor) >> places;
    factor = (factor * factor) >> places;
  }
  return (tick < 0 ? (one * one) / result : result) >> BigInt(32);
}

interface Tick {
  tick: number;
  net: bigint;
}
const LOWEST = -443_636;

/** Walks from today's price over the steps. At each the liquidity changes by what the program wrote down for it. */
function walk(ticks: Tick[], now: { sqrt: bigint; tick: number; liquidity: bigint }, isFirst: boolean): { ladder: Ladder; rest: bigint; last: bigint } {
  // A tick below or at the current one is crossed on the way down, one above it on the way up.
  const ahead = ticks.filter((t) => (isFirst ? t.tick <= now.tick : t.tick > now.tick)).sort((a, b) => (isFirst ? b.tick - a.tick : a.tick - b.tick));
  const ladder: Range[] = [];
  let { sqrt: near, liquidity } = now;
  for (const t of ahead) {
    const far = tickRoot(t.tick);
    ladder.push(...range(liquidity, near, far, isFirst));
    liquidity += isFirst ? -t.net : t.net;
    near = far;
  }
  return { ladder, rest: liquidity, last: near };
}

const startsFrom = (tick: number, size: number, isFirst: boolean): number[] => {
  const first = Math.floor(tick / size) * size;
  return Array.from({ length: STEP_ACCOUNTS }, (_, i) => first + (isFirst ? -i : i) * size).filter((s) => s + size > LOWEST && s < -LOWEST);
};

/** An Orca Whirlpool. */
export async function readWhirlpool(address: string, d: Uint8Array, mint: string): Promise<Shape | null> {
  if (d.length < 653) return null;
  const side = sideOf(d, 101, 181, mint);
  if (!side) return null;
  const spacing = u16(d, 41);
  const now = { liquidity: u128(d, 49), sqrt: u128(d, 65), tick: i32(d, 81) };
  const needs = await Promise.all(startsFrom(now.tick, spacing * 88, side.isFirst).map((s) => derive(WHIRLPOOL_PROGRAM, "tick_array", bytes(address), String(s))));
  return {
    address,
    venue: "Orca Whirlpools",
    holder: address,
    curve: false,
    quoteMint: side.quoteMint,
    held: at(d, side.isFirst ? 133 : 213),
    needs,
    ladder(accounts) {
      const ticks = needs.flatMap((a) => (accounts[a]?.owner === WHIRLPOOL_PROGRAM ? whirlpoolTicks(accounts[a].data, spacing) : []));
      const { ladder, rest } = walk(ticks, now, side.isFirst);
      return { ladder, cut: rest > ZERO };
    },
  };
}

/** Orca keeps 88 ticks in an account, in one of two forms: all of the same size, or the empty ones as a single byte. */
function whirlpoolTicks(d: Uint8Array, spacing: number): Tick[] {
  const start = i32(d, 8);
  const fixed = d.length === 9988;
  const ticks: Tick[] = [];
  let offset = fixed ? 12 : 60;
  for (let i = 0; i < 88 && offset < d.length; i += 1) {
    const used = d[offset] === 1;
    if (used && offset + 17 <= d.length) ticks.push({ tick: start + i * spacing, net: i128(d, offset + 1) });
    offset += fixed || used ? 113 : 1;
  }
  return ticks;
}

const be32 = (n: number): Uint8Array => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setInt32(0, n);
  return b;
};

/** A pool of Raydium's concentrated liquidity. It marks which of its accounts with ticks exist, so only those are asked for. */
export async function readClmm(address: string, d: Uint8Array, mint: string): Promise<Shape | null> {
  if (d.length < 1544) return null;
  const side = sideOf(d, 73, 105, mint);
  if (!side) return null;
  const size = u16(d, 235) * 60;
  const now = { liquidity: u128(d, 237), sqrt: u128(d, 253), tick: i32(d, 269) };
  const marked = (start: number) => {
    const bit = start / size + 512;
    // The marks reach 512 accounts to both sides. What lies beyond is asked for without one.
    return bit < 0 || bit > 1023 || (d[904 + (bit >> 3)] & (1 << (bit & 7))) !== 0;
  };
  const first = Math.floor(now.tick / size) * size;
  const starts: number[] = [];
  for (let s = first; starts.length < STEP_ACCOUNTS && s + size > LOWEST && s < -LOWEST; s += side.isFirst ? -size : size) if (marked(s)) starts.push(s);
  const needs = await Promise.all(starts.map((s) => derive(CLMM_PROGRAM, "tick_array", bytes(address), be32(s))));
  return {
    address,
    venue: "Raydium Concentrated Liquidity",
    holder: address,
    curve: false,
    quoteMint: side.quoteMint,
    held: at(d, side.isFirst ? 137 : 169),
    needs,
    ladder(accounts) {
      const ticks = needs.flatMap((a) => {
        const t = accounts[a]?.owner === CLMM_PROGRAM ? accounts[a].data : null;
        if (!t || t.length < 44 + 168 * 60) return [];
        return Array.from({ length: 60 }, (_, i) => ({ tick: i32(t, 44 + 168 * i), net: i128(t, 48 + 168 * i), gross: u128(t, 64 + 168 * i) })).filter((x) => x.gross > ZERO);
      });
      const { ladder, rest } = walk(ticks, now, side.isFirst);
      return { ladder, cut: rest > ZERO };
    },
  };
}

const le64 = (n: number): Uint8Array => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigInt64(0, BigInt(n), true);
  return b;
};
/** A bin has one price. As a range it is this part of the price wide, in binary places. */
const THIN = BigInt(30);

/** A Meteora DLMM pool: bins with one price each, 70 in an account. A sale empties them one after the other. */
export async function readDlmm(address: string, d: Uint8Array, mint: string): Promise<Shape | null> {
  if (d.length < 904) return null;
  const side = sideOf(d, 88, 120, mint);
  if (!side) return null;
  const active = i32(d, 76);
  const first = Math.floor(active / 70);
  const marked = (index: number) => {
    const bit = index + 512;
    return bit >= 0 && bit < 1024 && (d[584 + (bit >> 3)] & (1 << (bit & 7))) !== 0;
  };
  const all: number[] = [];
  for (let i = first; i >= -512 && i < 512; i += side.isFirst ? -1 : 1) if (marked(i)) all.push(i);
  const indexes = all.slice(0, STEP_ACCOUNTS);
  const needs = await Promise.all(indexes.map((i) => derive(DLMM_PROGRAM, "bin_array", bytes(address), le64(i))));
  return {
    address,
    venue: "Meteora DLMM",
    holder: address,
    curve: false,
    quoteMint: side.quoteMint,
    held: at(d, side.isFirst ? 152 : 184),
    needs,
    ladder(accounts) {
      const bins = needs.flatMap((a, k) => {
        const b = accounts[a]?.owner === DLMM_PROGRAM ? accounts[a].data : null;
        if (!b || b.length < 56 + 144 * 70) return [];
        return Array.from({ length: 70 }, (_, i) => {
          const o = 56 + 144 * i;
          return { id: indexes[k] * 70 + i, pays: u64(b, side.isFirst ? o + 8 : o), price: u128(b, o + 16) };
        });
      });
      const ahead = bins.filter((b) => b.pays > ZERO && b.price > ZERO && (side.isFirst ? b.id <= active : b.id >= active)).sort((a, b) => (side.isFirst ? b.id - a.id : a.id - b.id));
      const ladder = ahead.flatMap((b): Range[] => {
        const sqrt = root(b.price << Q64);
        const from = side.isFirst ? sqrt : flip(sqrt);
        const width = (from >> THIN) + ONE;
        return from > width ? [{ liquidity: ((b.pays << Q64) << FINE) / width, from, to: from - width }] : [];
      });
      return { ladder, cut: all.length > indexes.length };
    },
  };
}
