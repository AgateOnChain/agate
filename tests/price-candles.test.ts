import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CANDLE_PLANS, candlePlan, parseCandles, parseTokenPools, periodPlan, periodsFor, type Candle } from "@/lib/market/candles";
import { candleAnswer, HOUR, MINT, NOW, OTHER, pool, POOL_A, POOL_B, POOL_C, tokenAnswer, WSOL } from "./support/market-answers";

describe("parseTokenPools", () => {
  it("lists the token's pools in the source's order, with pair, exchange and opening time", () => {
    const answer = tokenAnswer([pool({ address: POOL_A, base: MINT, quote: WSOL }), pool({ address: POOL_B, base: MINT, quote: OTHER, name: "AMBR / BRYL", dex: "raydium-clmm", opened: "2026-12-23T04:00:00Z" })]);
    expect(parseTokenPools(answer, MINT)).toEqual([
      { address: POOL_A, pair: "AMBR / SOL", dex: "Orca", createdAt: Date.UTC(2026, 2, 14, 9, 26, 53) / 1000 },
      { address: POOL_B, pair: "AMBR / BRYL", dex: "Raydium CLMM", createdAt: Date.UTC(2026, 11, 23, 4) / 1000 },
    ]);
  });

  it("follows the order of the token's own list, not the order the pools were sent in", () => {
    const a = pool({ address: POOL_A, base: MINT, quote: WSOL });
    const b = pool({ address: POOL_B, base: MINT, quote: WSOL });
    expect(parseTokenPools(tokenAnswer([a, b], [b.id, a.id]), MINT).map((p) => p.address)).toEqual([POOL_B, POOL_A]);
  });

  it("keeps a pool that holds the token as its second side", () => {
    expect(parseTokenPools(tokenAnswer([pool({ address: POOL_A, base: OTHER, quote: MINT, name: "BRYL / AMBR" })]), MINT)).toHaveLength(1);
  });

  it("leaves out a pool that does not hold the token, has no usable address or is listed twice", () => {
    const good = pool({ address: POOL_A, base: MINT, quote: WSOL });
    const foreign = pool({ address: POOL_B, base: OTHER, quote: WSOL });
    const broken = pool({ address: "not an address", base: MINT, quote: WSOL });
    expect(parseTokenPools(tokenAnswer([foreign, broken, good, good]), MINT).map((p) => p.address)).toEqual([POOL_A]);
    // A pool named in the list but missing from the answer is skipped as well.
    expect(parseTokenPools(tokenAnswer([good], [`solana_${POOL_C}`, good.id]), MINT).map((p) => p.address)).toEqual([POOL_A]);
  });

  it("treats names as untrusted text and an unknown opening time as unknown", () => {
    const odd = pool({ address: POOL_A, base: MINT, quote: WSOL, name: "AMBR\u202e / SOL\n<script>", dex: "Bad Exchange!", opened: "yesterday" });
    expect(parseTokenPools(tokenAnswer([odd]), MINT)).toEqual([{ address: POOL_A, pair: "AMBR / SOL <script>", dex: "an exchange", createdAt: null }]);
  });

  it("answers an empty list when the token has no pools, and refuses an answer about another token", () => {
    expect(parseTokenPools(tokenAnswer([]), MINT)).toEqual([]);
    expect(() => parseTokenPools(tokenAnswer([pool({ address: POOL_A, base: MINT, quote: WSOL })]), OTHER)).toThrow(/another token/);
    for (const junk of [null, 7, "text", [], {}, { data: null }, { data: { id: `solana_${MINT}` } }]) expect(() => parseTokenPools(junk, MINT)).toThrow();
  });
});

describe("the periods a reader can choose", () => {
  const offered = (ageSeconds: number) => periodsFor(NOW - ageSeconds, NOW).map((p) => p.period);

  it("offers a period once the pool has outlived the one before it", () => {
    expect(offered(-60)).toEqual(["8h"]);
    expect(offered(8 * HOUR - 1)).toEqual(["8h"]);
    expect(offered(8 * HOUR)).toEqual(["8h", "2d"]);
    expect(offered(48 * HOUR)).toEqual(["8h", "2d", "7d"]);
    expect(offered(168 * HOUR - 1)).toEqual(["8h", "2d", "7d"]);
    expect(offered(168 * HOUR)).toEqual(["8h", "2d", "7d", "90d"]);
    expect(periodsFor(null, NOW)).toHaveLength(4);
  });

  it("always offers the one a history opens with", () => {
    for (const age of [0, 8 * HOUR, 47 * HOUR, 48 * HOUR, 400 * HOUR]) expect(offered(age)).toContain(candlePlan(NOW - age, NOW).period);
  });

  it("finds a period by its name and nothing else", () => {
    expect(periodPlan("90d")).toMatchObject({ timeframe: "day", aggregate: 1, limit: 90, span: 90 * 24 * HOUR });
    for (const bad of ["", "90", "1y", "toString"]) expect(periodPlan(bad)).toBeNull();
  });
});

describe("candlePlan", () => {
  const at = (ageSeconds: number) => candlePlan(NOW - ageSeconds, NOW);

  it("is listed with its plans, finest first, as the documentation prints them: a pool gets a plan until it is as old as the plan's period", () => {
    expect(CANDLE_PLANS.map((plan) => `${plan.spanLabel} of ${plan.stepLabel}`)).toEqual(["8 hours of 5 minutes", "2 days of 15 minutes", "7 days of 1 hour"]);
    for (let i = 0; i + 1 < CANDLE_PLANS.length; i += 1) {
      expect(at(CANDLE_PLANS[i].span - 1)).toBe(CANDLE_PLANS[i]);
      expect(at(CANDLE_PLANS[i].span)).toBe(CANDLE_PLANS[i + 1]);
    }
    // The last plan is for every older pool, and for one whose age the source does not give.
    const last = CANDLE_PLANS[CANDLE_PLANS.length - 1];
    expect(at(10 * last.span)).toBe(last);
    expect(candlePlan(null, NOW)).toBe(last);
  });

  it("draws a pool that opened in the last eight hours in steps of five minutes", () => {
    expect(at(0)).toMatchObject({ timeframe: "minute", aggregate: 5, limit: 96, step: 300, stepLabel: "5 minutes", spanLabel: "8 hours" });
    expect(at(8 * HOUR - 1).step).toBe(300);
  });

  it("draws a pool up to two days old in steps of a quarter of an hour", () => {
    expect(at(8 * HOUR)).toMatchObject({ timeframe: "minute", aggregate: 15, limit: 192, step: 900, stepLabel: "15 minutes", spanLabel: "2 days" });
    expect(at(48 * HOUR - 1).step).toBe(900);
  });

  it("draws every older pool, and one of unknown age, hour by hour over seven days", () => {
    expect(at(48 * HOUR)).toMatchObject({ timeframe: "hour", aggregate: 1, limit: 168, step: 3600, stepLabel: "1 hour", spanLabel: "7 days" });
    expect(at(900 * 24 * HOUR).step).toBe(3600);
    expect(candlePlan(null, NOW).step).toBe(3600);
  });

  it("treats an opening time in the future as a pool that has just opened", () => {
    expect(at(-600).step).toBe(300);
  });

  it("always covers its span exactly with its steps", () => {
    for (const age of [0, 9 * HOUR, 90 * HOUR]) {
      const plan = at(age);
      expect(plan.limit * plan.step).toBe(plan.span);
    }
  });
});

const HOURLY = candlePlan(null, NOW);
const T0 = NOW - 5 * HOUR;
const row = (i: number, o: number, h: number, l: number, c: number, v = 100): Candle => [T0 + i * HOUR, o, h, l, c, v];

describe("parseCandles", () => {
  it("returns the candles oldest first", () => {
    const rows = [row(2, 3, 4, 2, 2.5), row(1, 2, 3.5, 2, 3), row(0, 1, 2, 0.5, 2)];
    expect(parseCandles(candleAnswer(rows), MINT, HOURLY, NOW)).toEqual({ candles: [rows[2], rows[1], rows[0]], dropped: 0 });
  });

  it("answers an empty history for a pool without trades in the period", () => {
    expect(parseCandles(candleAnswer([]), MINT, HOURLY, NOW)).toEqual({ candles: [], dropped: 0 });
  });

  it("drops rows that cannot be a candle and says how many", () => {
    const good = row(0, 1, 2, 0.5, 2);
    const bad: unknown[] = [
      [T0 + HOUR, 1, 2, 0.5], // too short
      [T0 + HOUR, "1", 2, 0.5, 2, 100], // a price as text
      [T0 + HOUR, 1, 2, 0.5, Number.NaN, 100],
      [T0 + HOUR, 1, 2, 0.5, Infinity, 100],
      [T0 + HOUR, 1, 2, 0.5, 2, -1], // negative volume
      [T0 + HOUR, 0, 2, 0, 2, 100], // a price of zero
      [T0 + HOUR, -1, 2, -2, 2, 100],
      [T0 + HOUR, 1, 1.5, 0.5, 2, 100], // closes above its high
      [T0 + HOUR, 1, 2, 1.5, 2, 100], // opens below its low
      [T0 + HOUR, 1, 0.4, 0.5, 0.45, 100], // high below low
      [T0 + HOUR + 0.5, 1, 2, 0.5, 2, 100], // a time that is no whole second
      [0, 1, 2, 0.5, 2, 100],
      [NOW + 3 * HOUR, 1, 2, 0.5, 2, 100], // a candle from the future
      "candle",
      null,
    ];
    expect(parseCandles(candleAnswer([...bad, good]), MINT, HOURLY, NOW)).toEqual({ candles: [good], dropped: bad.length });
  });

  it("accepts a high or low that misses an open or close by a rounding error only", () => {
    const close = 0.00020514572231849;
    const almost: Candle = [T0, 0.000204544641805, close * (1 - 1e-12), 0.000204471613118, close, 62.5];
    expect(parseCandles(candleAnswer([almost]), MINT, HOURLY, NOW).candles).toHaveLength(1);
  });

  it("keeps one candle for a time that is sent twice, and counts the other as dropped", () => {
    const first = row(1, 2, 3, 2, 3);
    const again = row(1, 9, 9, 9, 9);
    expect(parseCandles(candleAnswer([first, again, row(0, 1, 2, 1, 2)]), MINT, HOURLY, NOW)).toEqual({ candles: [row(0, 1, 2, 1, 2), first], dropped: 1 });
  });

  it("keeps the newest candles when the source sends more than were asked for", () => {
    // On the hour, the period holds one candle more than was asked for: the one that has just begun.
    const rows = Array.from({ length: HOURLY.limit + 5 }, (_, i) => [NOW - i * HOUR, 1, 2, 1, 2, 10] as Candle);
    const { candles, dropped } = parseCandles(candleAnswer(rows), MINT, HOURLY, NOW);
    expect(candles).toHaveLength(HOURLY.limit);
    expect(candles[0][0]).toBe(NOW - (HOURLY.limit - 1) * HOUR);
    expect(candles[candles.length - 1][0]).toBe(NOW);
    expect(dropped).toBe(0);
  });

  it("leaves out candles that started before the period asked for, without counting them as broken", () => {
    const inside: Candle = [NOW - HOURLY.span, 1, 2, 1, 2, 10];
    const before: Candle = [NOW - HOURLY.span - HOUR, 1, 2, 1, 2, 10];
    const long: Candle = [NOW - 200 * 24 * HOUR, 1, 2, 1, 2, 10];
    expect(parseCandles(candleAnswer([row(0, 1, 2, 1, 2), inside, before, long]), MINT, HOURLY, NOW)).toEqual({ candles: [inside, row(0, 1, 2, 1, 2)], dropped: 0 });
    // A pool that last traded before the period has no candles to show. That is an answer, not a failure.
    expect(parseCandles(candleAnswer([before, long]), MINT, HOURLY, NOW)).toEqual({ candles: [], dropped: 0 });
  });

  it("refuses an answer that prices another token, has no list, or holds rows of which none is a candle", () => {
    const rows = [row(0, 1, 2, 0.5, 2)];
    expect(() => parseCandles(candleAnswer(rows, OTHER), MINT, HOURLY, NOW)).toThrow(/another token/);
    expect(() => parseCandles(candleAnswer(rows, null), MINT, HOURLY, NOW)).toThrow(/another token/);
    expect(() => parseCandles({ data: { attributes: {} }, meta: { base: { address: MINT } } }, MINT, HOURLY, NOW)).toThrow(/no list/);
    expect(() => parseCandles(candleAnswer(["x", null, [1, 2]]), MINT, HOURLY, NOW)).toThrow(/no usable/);
    for (const junk of [null, 7, "text", [], {}]) expect(() => parseCandles(junk, MINT, HOURLY, NOW)).toThrow();
  });

  it("returns candles in rising order of time, each within its own high and low, whatever rows it is given", async () => {
    const price = fc.double({ min: 1e-9, max: 1e6, noNaN: true });
    const anyRow = fc.oneof(
      fc.tuple(fc.integer({ min: 1, max: 400 }), price, price, price, price, fc.double({ min: 0, max: 1e9, noNaN: true })).map(([i, a, b, c, d, v]) => {
        const [l, o, cl, h] = [a, b, c, d].sort((x, y) => x - y);
        return [NOW - i * HOUR, o, h, l, cl, v] as unknown;
      }),
      fc.array(fc.oneof(fc.double(), fc.string(), fc.constant(null)), { maxLength: 7 }).map((r) => r as unknown),
    );
    await fc.assert(
      fc.property(fc.array(anyRow, { maxLength: 60 }), (rows) => {
        let out: Candle[];
        try {
          out = parseCandles(candleAnswer(rows), MINT, HOURLY, NOW).candles;
        } catch {
          return; // An answer without one usable row is refused, which is an allowed outcome.
        }
        expect(out.length).toBeLessThanOrEqual(HOURLY.limit);
        for (let i = 0; i < out.length; i++) {
          const [t, o, h, l, c, v] = out[i];
          if (i > 0) expect(t).toBeGreaterThan(out[i - 1][0]);
          expect(Math.min(o, c, h)).toBeGreaterThanOrEqual(l * (1 - 1e-9));
          expect(Math.max(o, c, l)).toBeLessThanOrEqual(h * (1 + 1e-9));
          expect(l).toBeGreaterThan(0);
          expect(v).toBeGreaterThanOrEqual(0);
        }
      }),
      { numRuns: 200 },
    );
  });
});
