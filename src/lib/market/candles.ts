import { field, isObject, poolOf, sideOf, type MarketPool } from "./answer";

/**
 * A token's price history as candles, read from one pool of the market source.
 *
 * Like the trending list this is a third party's data, not a reading of the
 * chain, and it is checked the same way: a row that cannot be a candle is left
 * out and counted, and an answer about another token is refused as a whole.
 */

/** Start of the interval in seconds, then open, high, low and close in US dollars, then the volume traded in US dollars. */
export type Candle = [time: number, open: number, high: number, low: number, close: number, volume: number];

/** The periods a price history can be asked for, by the name they have in a question. */
export type Period = "8h" | "2d" | "7d" | "90d";

export interface CandlePlan {
  period: Period;
  /** The unit the source counts in, and how many of it make one candle. */
  timeframe: "minute" | "hour" | "day";
  aggregate: 1 | 5 | 15;
  /** How many candles are asked for. */
  limit: number;
  /** Seconds one candle covers. */
  step: number;
  /** Seconds the whole request covers: `limit` candles of `step`. */
  span: number;
  stepLabel: string;
  spanLabel: string;
}

const HOUR = 3600;
const plan = (period: Period, timeframe: CandlePlan["timeframe"], aggregate: CandlePlan["aggregate"], limit: number, step: number, stepLabel: string, spanLabel: string): CandlePlan => ({
  period,
  timeframe,
  aggregate,
  limit,
  step,
  span: limit * step,
  stepLabel,
  spanLabel,
});

const FIRST_HOURS = plan("8h", "minute", 5, 96, 300, "5 minutes", "8 hours");
const FIRST_DAYS = plan("2d", "minute", 15, 192, 900, "15 minutes", "2 days");
const WEEK = plan("7d", "hour", 1, 168, HOUR, "1 hour", "7 days");
const QUARTER = plan("90d", "day", 1, 90, 24 * HOUR, "1 day", "90 days");

/** The plans a history opens with, finest first. A pool gets a plan until it is as old as the plan's period, and the last one after that. */
export const CANDLE_PLANS: readonly CandlePlan[] = [FIRST_HOURS, FIRST_DAYS, WEEK];

/** Every period a reader can choose, shortest first. */
const PERIOD_PLANS: readonly CandlePlan[] = [...CANDLE_PLANS, QUARTER];

/** The plan for a period named in a question. Null for a name that is none. */
export function periodPlan(name: string): CandlePlan | null {
  return PERIOD_PLANS.find((p) => p.period === name) ?? null;
}

/**
 * The periods worth choosing for a pool: each one until the pool is as old as it, and the next one
 * after that. A longer one would draw the same trades again in coarser steps.
 */
export function periodsFor(poolCreatedAt: number | null, nowSeconds: number): CandlePlan[] {
  if (poolCreatedAt === null) return [...PERIOD_PLANS];
  const age = nowSeconds - poolCreatedAt;
  return PERIOD_PLANS.filter((_, i) => i === 0 || age >= PERIOD_PLANS[i - 1].span);
}

/**
 * Which candles to ask for. A week of hours says nothing about a pool that opened
 * this morning, so a young pool is drawn in finer steps over the time it has existed.
 * One request either way.
 */
export function candlePlan(poolCreatedAt: number | null, nowSeconds: number): CandlePlan {
  if (poolCreatedAt === null) return WEEK;
  // An opening time ahead of the clock gives a negative age, which is a young pool like any other.
  const age = nowSeconds - poolCreatedAt;
  if (age < FIRST_HOURS.span) return FIRST_HOURS;
  if (age < FIRST_DAYS.span) return FIRST_DAYS;
  return WEEK;
}

/**
 * The pools the source lists for a token, in the source's own order, which puts the
 * pools with the most liquidity and trading first. Throws when the answer is not
 * about this token.
 */
export function parseTokenPools(body: unknown, mint: string): MarketPool[] {
  const data = field(body, "data");
  if (field(data, "id") !== `solana_${mint}`) throw new Error("price: the answer is about another token");
  const order = field(field(field(data, "relationships"), "top_pools"), "data");
  if (!Array.isArray(order)) throw new Error("price: the answer lists no pools");

  const byId = new Map<string, unknown>();
  const included = field(body, "included");
  for (const item of Array.isArray(included) ? included : []) {
    const id = field(item, "id");
    if (field(item, "type") === "pool" && typeof id === "string" && !byId.has(id)) byId.set(id, item);
  }

  const out: MarketPool[] = [];
  const seen = new Set<string>();
  for (const ref of order) {
    const id = field(ref, "id");
    const item = typeof id === "string" ? byId.get(id) : undefined;
    if (!item) continue;
    if (sideOf(item, "base_token") !== mint && sideOf(item, "quote_token") !== mint) continue;
    const pool = poolOf(item);
    if (!pool || seen.has(pool.address)) continue;
    seen.add(pool.address);
    out.push(pool);
  }
  return out;
}

/** How far a high or low may miss an open or close and still count as rounding. */
const ROUNDING = 1e-9;
const EARLIEST = Date.UTC(2020, 0, 1) / 1000;

function candleOf(row: unknown, latest: number): Candle | null {
  if (!Array.isArray(row) || row.length < 6) return null;
  const [t, o, h, l, c, v] = row as unknown[];
  for (const n of [t, o, h, l, c, v]) if (typeof n !== "number" || !Number.isFinite(n)) return null;
  const [time, open, high, low, close, volume] = [t, o, h, l, c, v] as number[];
  if (!Number.isInteger(time) || time < EARLIEST || time > latest) return null;
  if (low <= 0 || volume < 0 || high < low) return null;
  if (Math.max(open, close) > high * (1 + ROUNDING) || Math.min(open, close) < low * (1 - ROUNDING)) return null;
  return [time, open, high, low, close, volume];
}

/**
 * Reads the source's candles for `mint`. Returns the ones that started within the plan's
 * period, oldest first and at most as many as were asked for, with the number of rows that
 * could not be a candle. Throws when the answer prices another token, has no list, or has
 * rows of which none is a candle.
 */
export function parseCandles(body: unknown, mint: string, wanted: CandlePlan, nowSeconds: number): { candles: Candle[]; dropped: number } {
  if (!isObject(body)) throw new Error("price: the answer has no list of candles");
  // The source names the token its prices are for. A pool's other side would be a different chart.
  if (field(field(field(body, "meta"), "base"), "address") !== mint) throw new Error("price: the answer prices another token");
  const rows = field(field(field(body, "data"), "attributes"), "ohlcv_list");
  if (!Array.isArray(rows)) throw new Error("price: the answer has no list of candles");

  // A candle is named by the start of its interval, so none can start after now. One step of slack covers a clock that runs behind.
  const latest = nowSeconds + wanted.step;
  const byTime = new Map<number, Candle>();
  let dropped = 0;
  for (const row of rows) {
    const candle = candleOf(row, latest);
    if (!candle || byTime.has(candle[0])) {
      dropped += 1;
      continue;
    }
    byTime.set(candle[0], candle);
  }
  if (rows.length > 0 && byTime.size === 0) throw new Error("price: the answer has no usable candle");

  // The source answers with the last candles it has, however old. A pool that trades once a day
  // would fill "seven days" with half a year, so what started before the period is not shown.
  const from = nowSeconds - wanted.span;
  const candles = [...byTime.values()].filter((c) => c[0] >= from).sort((a, b) => a[0] - b[0]);
  return { candles: candles.slice(-wanted.limit), dropped };
}
