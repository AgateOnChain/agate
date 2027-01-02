/**
 * The pressure test: what the pools of a token would pay if chosen wallets sold into them, and what would be left
 * of the price.
 *
 * Every pool is read as a list of price ranges. Inside a range a pool keeps one rule: the two sides it counts with
 * multiplied with each other stay the same. A simple pool is one range from today's price down to almost nothing,
 * a pool with concentrated liquidity is many short ones. So what a sale brings follows from the ranges and the
 * amount, with nothing to estimate. It also does not matter in which order several wallets sell: together they get
 * the same, and the same price is left.
 *
 * It is a sum about this moment, before fees. It does not say that anyone will sell, and not who would buy.
 */

/** A stretch of prices with the same liquidity. The prices are square roots of quote units for one base unit, with 64 binary places. */
export interface Range {
  liquidity: bigint;
  /** Where a sale enters, the higher price. */
  from: bigint;
  /** Where it leaves. */
  to: bigint;
}

/** Ranges from the best price down. They never overlap, but there can be gaps between them, where nobody buys. */
export type Ladder = readonly Range[];

export interface Sale {
  sold: bigint;
  /** What the pools pay, before fees. */
  paid: bigint;
  /** The same tokens counted at the price before the sale. */
  paper: bigint;
  /** What is left of the price, in millionths. */
  left: number;
  /** Nobody would buy any more before everything is sold. */
  drained: boolean;
  /** The pools afterwards. */
  after: Ladder;
}

/** How many wallets the test offers: the largest ones, the same the holder check looks at. */
export const PRESSED_AT_FIRST = 5;

const ZERO = BigInt(0);
const ONE = BigInt(1);
const MILLION = BigInt(1_000_000);
/** Square roots of prices carry 64 binary places. */
const PLACES = BigInt(64);
/** Liquidity carries 32 more, so that small pools stay exact. */
export const FINE = BigInt(32);

/** The tokens a range takes until the price is at its lower end. Rounded up: with fewer it does not get there. */
const takes = (r: Range): bigint => {
  const over = (r.from * r.to) << FINE;
  return (((r.liquidity * (r.from - r.to)) << PLACES) + over - ONE) / over;
};
/** What it pays for them. */
const pays = (r: Range): bigint => (r.liquidity * (r.from - r.to)) >> (PLACES + FINE);

/** What is left of the price at the lower end of a ladder, in millionths. */
export function endOf(ladder: Ladder): number {
  if (ladder.length === 0) return 0;
  const { from } = ladder[0];
  const { to } = ladder[ladder.length - 1];
  return Number((to * to * MILLION) / (from * from));
}

/** What is still in the pools to be paid out. */
export const reserve = (ladder: Ladder): bigint => ladder.reduce((s, r) => s + pays(r), ZERO);

/**
 * Several pools as one. A sale is split so that all of them end at the same price, which is the split that brings
 * the most, so where ranges overlap their liquidity adds up.
 */
export function together(ladders: Ladder[]): Ladder {
  const filled = ladders.filter((l) => l.length > 0);
  if (filled.length < 2) return filled[0] ?? [];
  const change = new Map<bigint, bigint>();
  const add = (at: bigint, by: bigint) => change.set(at, (change.get(at) ?? ZERO) + by);
  for (const r of filled.flat()) {
    add(r.from, r.liquidity);
    add(r.to, -r.liquidity);
  }
  const edges = [...change].sort(([a], [b]) => (a > b ? -1 : 1));
  const out: Range[] = [];
  let liquidity = ZERO;
  edges.forEach(([from, by], i) => {
    liquidity += by;
    const to = edges[i + 1]?.[0];
    if (to !== undefined && liquidity > ZERO) out.push({ liquidity, from, to });
  });
  return out;
}

/**
 * The same ladder with at most so many ranges, for sending. Neighbours become one range between their outer prices
 * that pays exactly what they pay together. Only what it takes for that moves a little.
 */
export function thinned(ladder: Ladder, most: number): Ladder {
  if (ladder.length <= most) return ladder;
  const size = Math.ceil(ladder.length / most);
  const out: Range[] = [];
  for (let i = 0; i < ladder.length; i += size) {
    const part = ladder.slice(i, i + size);
    const [from, to] = [part[0].from, part[part.length - 1].to];
    out.push({ liquidity: part.reduce((s, r) => s + r.liquidity * (r.from - r.to), ZERO) / (from - to), from, to });
  }
  return out;
}

export function sell(ladder: Ladder, sold: bigint): Sale {
  if (ladder.length === 0 || sold <= ZERO) return { sold: ZERO, paid: ZERO, paper: ZERO, left: 1_000_000, drained: false, after: ladder };
  const first = ladder[0].from;
  const paper = (sold * first * first) >> (PLACES + PLACES);
  let open = sold;
  let paid = ZERO;
  for (let i = 0; i < ladder.length; i += 1) {
    const r = ladder[i];
    const room = takes(r);
    if (open >= room) {
      open -= room;
      paid += pays(r);
      continue;
    }
    // The price where the rest is taken. Cut upwards, which leaves the crumb in the pool. Pools do the same.
    const over = (r.liquidity << PLACES) + ((open * r.from) << FINE);
    const to = ((r.liquidity * r.from) << PLACES) / over + ONE;
    const stop = to > r.from ? r.from : to < r.to ? r.to : to;
    paid += pays({ ...r, to: stop });
    return { sold, paid: paid > paper ? paper : paid, paper, left: Number((stop * stop * MILLION) / (first * first)), drained: false, after: stop > r.to ? [{ ...r, from: stop }, ...ladder.slice(i + 1)] : ladder.slice(i + 1) };
  }
  return { sold, paid: paid > paper ? paper : paid, paper, left: 0, drained: open > ZERO, after: [] };
}

/** How far a price falls, for reading: whole percent, with one decimal below ten. Cut, so it never says more than the sum does. */
export function fallText(left: number): string {
  const fall = Math.max(0, 1_000_000 - left);
  if (fall === 0) return "0%";
  if (fall < 1_000) return "under 0.1%";
  return fall < 100_000 ? `${Math.floor(fall / 1_000) / 10}%` : `${Math.floor(fall / 10_000)}%`;
}

/** Ranges as they travel: liquidity, upper and lower price, in decimal strings. */
export type Steps = [string, string, string][];
export const ladderOf = (steps: Steps): Ladder => steps.map(([liquidity, from, to]) => ({ liquidity: BigInt(liquidity), from: BigInt(from), to: BigInt(to) }));
export const stepsOf = (ladder: Ladder): Steps => ladder.map((r) => [String(r.liquidity), String(r.from), String(r.to)]);

/** A pool as the partner reads it, as far as the test needs it. */
export interface PoolPart {
  holder: string;
  curve: boolean;
  held: string;
  quoteMint: string;
  steps: Steps;
  cut: boolean;
}

/** The two things most pools pay in. Between them a price is known, so their pools can be counted together. */
const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/** A ladder in another unit. `num / den` is the root of how many new base units one old one is worth. */
const scaled = (ladder: Ladder, num: bigint, den: bigint): Ladder =>
  ladder.map((r) => ({ liquidity: (r.liquidity * num) / den, from: (r.from * num) / den, to: (r.to * num) / den })).filter((r) => r.from > r.to && r.to > ZERO);

export interface Market<P> {
  /** The pool today's price is taken from: the one that can pay out the most. Its unit is the unit of the sum. */
  main: P;
  /** All pools that are counted, `main` first. */
  pools: P[];
  /** Those of them that matter for the sum: each pays at least a thousandth of it. */
  paying: P[];
  ladder: Ladder;
  /** Some pools go on below what was read of them. */
  cut: boolean;
}

/**
 * The pools of a token as one market. `solRoot` is the root of the price of SOL in USDC, in base units with 64
 * binary places. A pool that pays in something else than the main one, and not in SOL or USDC, is left out.
 */
export function market<P extends PoolPart>(pools: P[], solRoot: bigint | null): Market<P> | null {
  const one = ONE << PLACES;
  const inUnit = (p: P, unit: string): Ladder | null => {
    const ladder = ladderOf(p.steps);
    if (p.quoteMint === unit) return ladder;
    if (!solRoot || solRoot <= ZERO) return null;
    if (p.quoteMint === SOL && unit === USDC) return scaled(ladder, solRoot, one);
    return p.quoteMint === USDC && unit === SOL ? scaled(ladder, one, solRoot) : null;
  };
  // Pools are compared in the unit of the one with the most of the token that can pay. A curve is the only place to sell before it ends.
  const curve = pools.find((p) => p.curve);
  const unit = (curve ?? pools.find((p) => reserve(ladderOf(p.steps)) > ONE) ?? pools[0])?.quoteMint;
  const rank = new Map(pools.map((p) => [p, reserve(inUnit(p, unit) ?? [])]));
  const main = curve ?? [...pools].sort((a, b) => (rank.get(a)! > rank.get(b)! ? -1 : rank.get(a)! < rank.get(b)! ? 1 : 0))[0];
  const own = main && inUnit(main, main.quoteMint);
  if (!own || own.length === 0) return null;
  const top = own[0].from;
  const counted = [{ pool: main, ladder: own }];
  for (const pool of curve ? [] : pools) {
    if (pool === main) continue;
    const ladder = inUnit(pool, main.quoteMint);
    // What another pool pays above the main price is not counted: traders level that out before anyone sells.
    if (ladder) counted.push({ pool, ladder: ladder.filter((r) => r.to < top).map((r) => (r.from > top ? { ...r, from: top } : r)) });
  }
  const ladder = together(counted.map((c) => c.ladder));
  const all = reserve(ladder);
  return { main, pools: counted.map((c) => c.pool), paying: counted.filter((c) => reserve(c.ladder) * BigInt(1000) >= all).map((c) => c.pool), ladder, cut: counted.some((c) => c.pool.cut) };
}

const TWICE = BigInt(2);

/** How sure it is that the counted pools are the ones that matter. */
export interface Standing {
  /** What other known pools among the largest accounts hold. */
  others: bigint;
  /** No other pools can hold more of the token than these. */
  main: boolean;
}

/**
 * Whether the counted pools are the largest ones of the token. When it trades mostly somewhere else, a sum about
 * these pools would be right and still mislead, so then nothing is shown.
 *
 * `groups` are the largest accounts by owner. Pools smaller than all of them prove nothing: a larger one could be
 * just below the end of the list. A launch curve needs no proof, because there is no pool before it ends.
 */
export function standing(pools: { held: bigint; holder: string; curve: boolean }[], groups: { owner: string | null; amount: bigint }[], isExchange: (owner: string) => boolean): Standing {
  const held = new Map<string, bigint>();
  for (const p of pools) held.set(p.holder, (held.get(p.holder) ?? ZERO) + p.held);
  const total = pools.reduce((s, p) => s + p.held, ZERO);
  const largest = pools.reduce((m, p) => (p.held > m ? p.held : m), ZERO);
  let others = ZERO;
  let least: bigint | null = null;
  for (const g of groups) {
    if (least === null || g.amount < least) least = g.amount;
    if (!g.owner || !isExchange(g.owner)) continue;
    const ours = held.get(g.owner) ?? ZERO;
    // One address can sign for all pools of a program. What lies there beyond the counted ones belongs to others.
    if (g.amount >= ours * TWICE) others += g.amount - ours;
  }
  return { others, main: pools.some((p) => p.curve) || (least !== null && largest >= least && others <= total) };
}
