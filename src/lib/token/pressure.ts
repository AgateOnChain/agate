/**
 * The pressure test: what a pool would pay if chosen wallets sold into it, and what would be left of the price.
 *
 * Most pools a launched token trades in keep one rule: the two sides of the pool multiplied with each other stay the
 * same. So the result of a sale follows from the two sides and the amount, with nothing to estimate. It also does
 * not matter in which order several wallets sell: together they get the same, and the same price is left.
 *
 * It is a sum about this moment, before fees. It does not say that anyone will sell, and not who would buy.
 */

/** The two sides of a pool, in base units. */
export interface Sides {
  /** The token's side, as the pool counts it. */
  base: bigint;
  /** What the token is paid in, as the pool counts it. Some pools count more than they hold. */
  quote: bigint;
  /** What the pool can really pay out. */
  payable: bigint;
}

export interface Sale {
  sold: bigint;
  /** What the pool pays, before fees. */
  paid: bigint;
  /** The same tokens counted at the price before the sale. */
  paper: bigint;
  /** What is left of the price, in millionths. */
  left: number;
  /** The pool would be empty before everything is sold. */
  drained: boolean;
  /** The pool afterwards. */
  after: Sides;
}

/** How many wallets the test offers: the largest ones, the same the holder check looks at. */
export const PRESSED_AT_FIRST = 5;

const ZERO = BigInt(0);
const ONE = BigInt(1);
const MILLION = BigInt(1_000_000);

/** True when a pool has two sides a price can be taken from. */
export const priced = (pool: Sides): boolean => pool.base > ZERO && pool.quote > ZERO;

export function sell(pool: Sides, sold: bigint): Sale {
  if (!priced(pool) || sold <= ZERO) return { sold: ZERO, paid: ZERO, paper: ZERO, left: 1_000_000, drained: false, after: pool };
  const base = pool.base + sold;
  // The division is cut, which leaves the crumb in the pool. Pools do the same.
  const owed = (pool.quote * sold) / base;
  const drained = owed > pool.payable;
  const paid = drained ? pool.payable : owed;
  // Priced as if the whole sale went through, so an empty pool does not look better than a nearly empty one.
  const left = Number(((pool.quote - owed) * pool.base * MILLION) / (base * pool.quote));
  return {
    sold,
    paid,
    paper: (pool.quote * sold) / pool.base,
    left,
    drained,
    after: { base, quote: pool.quote - owed < ONE ? ONE : pool.quote - owed, payable: pool.payable - paid },
  };
}

/** How far a price falls, for reading: whole percent, with one decimal below ten. Cut, so it never says more than the sum does. */
export function fallText(left: number): string {
  const fall = Math.max(0, 1_000_000 - left);
  if (fall === 0) return "0%";
  if (fall < 1_000) return "under 0.1%";
  return fall < 100_000 ? `${Math.floor(fall / 1_000) / 10}%` : `${Math.floor(fall / 10_000)}%`;
}

/** The two sides of a pool as they travel, in decimal strings. */
export const sidesOf = (p: { base: string; quote: string; payable: string }): Sides => ({ base: BigInt(p.base), quote: BigInt(p.quote), payable: BigInt(p.payable) });

const SHARED = BigInt(2);

/** How sure it is that the pool is the one that counts. */
export interface Standing {
  /** What other known pools among the largest accounts hold. */
  others: bigint;
  /** No other pool can hold more of the token than this one. */
  main: boolean;
}

/**
 * Whether the pool is the largest one of its token. The test knows one pool. When most of the token trades somewhere
 * else, a sum about that pool alone would be right and still mislead, so then nothing is shown.
 *
 * `groups` are the largest accounts by owner. A pool smaller than all of them proves nothing: a larger one
 * could be just below the end of the list. A launch curve needs no proof, because there is no pool before it ends.
 */
export function standing(pool: { base: bigint; holder: string; curve: boolean }, groups: { owner: string | null; amount: bigint }[], isExchange: (owner: string) => boolean): Standing {
  let others = ZERO;
  let least: bigint | null = null;
  for (const g of groups) {
    if (least === null || g.amount < least) least = g.amount;
    if (!g.owner || !isExchange(g.owner)) continue;
    if (g.owner !== pool.holder) others += g.amount;
    // One address can sign for all pools of a program. What lies there beyond this pool belongs to others.
    else if (g.amount >= pool.base * SHARED) others += g.amount - pool.base;
  }
  return { others, main: pool.curve || (least !== null && pool.base >= least && others <= pool.base) };
}
