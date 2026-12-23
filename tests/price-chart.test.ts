import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Candle } from "@/lib/market/candles";
import { candleSize, candleWords, layoutChart, mergeCandles, nearestMark, priceTicks, shortUtc, sizeLabel, summarize, timeTicks } from "@/lib/market/chart";
import { climb, HOUR, NOW } from "./support/market-answers";

const DAY = 24 * HOUR;
/** Candles oldest first, as the chart gets them. */
const rising = (count: number, step = HOUR, end = NOW) => climb(count, step, end).reverse();

describe("candleSize", () => {
  it("keeps the source's candles when each has room", () => {
    expect(candleSize(HOUR, 168 * HOUR, 1300)).toBe(HOUR);
    expect(candleSize(300, 96 * 300, 900)).toBe(300);
  });

  it("draws larger candles on a narrow screen, in sizes a reader knows", () => {
    expect(candleSize(HOUR, 168 * HOUR, 270)).toBe(4 * HOUR);
    expect(candleSize(300, 96 * 300, 270)).toBe(900);
    expect(candleSize(900, 192 * 900, 270)).toBe(2 * HOUR);
  });

  it("never draws a candle smaller than the source's, or one that is not a whole number of them", () => {
    for (const step of [300, 900, HOUR, 4 * HOUR]) {
      for (const width of [120, 270, 500, 900, 1400]) {
        const size = candleSize(step, 200 * step, width);
        expect(size).toBeGreaterThanOrEqual(step);
        expect(size % step).toBe(0);
      }
    }
  });

  it("settles for a day when even that is too fine", () => {
    expect(candleSize(HOUR, 168 * HOUR, 20)).toBe(DAY);
  });
});

describe("mergeCandles", () => {
  it("returns the candles as they are when the size is the source's", () => {
    const candles = rising(5);
    expect(mergeCandles(candles, HOUR, HOUR)).toEqual(candles);
  });

  it("joins the candles of one span: first open, last close, highest high, lowest low, volume added up", () => {
    const t = Date.UTC(2026, 11, 22, 8) / 1000;
    const candles: Candle[] = [
      [t, 10, 12, 9, 11, 100],
      [t + HOUR, 11, 15, 10, 14, 50],
      [t + 3 * HOUR, 14, 14.5, 8, 9, 25],
      [t + 4 * HOUR, 9, 9.5, 8.5, 9.2, 5],
    ];
    expect(mergeCandles(candles, HOUR, 4 * HOUR)).toEqual([
      [t, 10, 15, 8, 9, 175],
      [t + 4 * HOUR, 9, 9.5, 8.5, 9.2, 5],
    ]);
  });

  it("cuts spans at round times of the day in UTC, wherever the first candle falls", () => {
    const five = Date.UTC(2026, 11, 22, 5) / 1000;
    const merged = mergeCandles(rising(6, HOUR, five + 6 * HOUR), HOUR, 4 * HOUR);
    expect(merged.map((c) => new Date(c[0] * 1000).getUTCHours())).toEqual([4, 8]);
  });

  it("keeps what the whole history says, whatever the size", async () => {
    const price = fc.double({ min: 1e-9, max: 1e6, noNaN: true });
    const one = fc.tuple(price, price, price, price, fc.double({ min: 0, max: 1e9, noNaN: true }));
    await fc.assert(
      fc.property(fc.uniqueArray(fc.integer({ min: 0, max: 400 }), { minLength: 1, maxLength: 80 }), fc.array(one, { minLength: 80, maxLength: 80 }), fc.constantFrom(1, 2, 4, 6, 12, 24), (slots, values, factor) => {
        const candles: Candle[] = slots
          .sort((a, b) => a - b)
          .map((slot, i) => {
            const [l, o, c, h] = values[i].slice(0, 4).sort((x, y) => x - y);
            return [NOW - 400 * HOUR + slot * HOUR, o, h, l, c, values[i][4]];
          });
        const merged = mergeCandles(candles, HOUR, factor * HOUR);
        expect(merged.length).toBeLessThanOrEqual(candles.length);
        expect(merged[0][1]).toBe(candles[0][1]);
        expect(merged[merged.length - 1][4]).toBe(candles[candles.length - 1][4]);
        expect(Math.max(...merged.map((c) => c[2]))).toBe(Math.max(...candles.map((c) => c[2])));
        expect(Math.min(...merged.map((c) => c[3]))).toBe(Math.min(...candles.map((c) => c[3])));
        const [added, whole] = [merged, candles].map((list) => list.reduce((sum, c) => sum + c[5], 0));
        expect(Math.abs(added - whole)).toBeLessThanOrEqual(1e-9 * Math.max(1, whole));
        for (let i = 0; i < merged.length; i++) {
          expect(merged[i][0] % (factor * HOUR)).toBe(0);
          if (i > 0) expect(merged[i][0]).toBeGreaterThan(merged[i - 1][0]);
          expect(merged[i][2]).toBeGreaterThanOrEqual(merged[i][3]);
        }
      }),
      { numRuns: 150 },
    );
  });
});

describe("summarize", () => {
  it("says what the candles shown add up to", () => {
    const t = Date.UTC(2026, 11, 22, 8) / 1000;
    const candles: Candle[] = [
      [t, 2, 2.5, 1.5, 2.2, 100],
      [t + HOUR, 2.2, 3.5, 2.1, 3, 50],
    ];
    expect(summarize(candles, HOUR)).toEqual({ from: t, to: t + 2 * HOUR, open: 2, close: 3, high: 3.5, low: 1.5, volume: 150, changePct: 50 });
  });

  it("has nothing to say about no candles", () => {
    expect(summarize([], HOUR)).toBeNull();
  });
});

describe("priceTicks", () => {
  it("puts the lines at round prices inside the range", () => {
    expect(priceTicks(0.98, 2.74)).toEqual({ values: [1, 1.5, 2, 2.5], decimals: 1 });
    expect(priceTicks(101, 149)).toEqual({ values: [110, 120, 130, 140], decimals: 0 });
    expect(priceTicks(0.000182, 0.000271)).toEqual({ values: [0.0002, 0.00022, 0.00024, 0.00026], decimals: 5 });
  });

  it("keeps a line that sits exactly on the edge of the range", () => {
    // In floating point 0.0000001425 / 0.0000000025 is a hair above 57 and 0.3 / 0.05 a hair below 6.
    expect(priceTicks(1.425e-7, 1.525e-7).values).toEqual([1.425e-7, 1.45e-7, 1.475e-7, 1.5e-7, 1.525e-7]);
    expect(priceTicks(0.1, 0.3).values).toEqual([0.1, 0.15, 0.2, 0.25, 0.3]);
  });

  it("writes as many decimals as tell its lines apart", () => {
    expect(priceTicks(1, 1.1).decimals).toBe(3);
    expect(priceTicks(1, 1.1).values).toEqual([1, 1.025, 1.05, 1.075, 1.1]);
    expect(priceTicks(20, 120)).toEqual({ values: [25, 50, 75, 100], decimals: 0 });
  });

  it("always finds at least one line, and never one outside the range", async () => {
    await fc.assert(
      fc.property(fc.double({ min: 1e-10, max: 1e7, noNaN: true }), fc.double({ min: 1.0001, max: 500, noNaN: true }), (low, factor) => {
        const high = low * factor;
        const { values, decimals } = priceTicks(low, high);
        expect(values.length).toBeGreaterThanOrEqual(1);
        expect(values.length).toBeLessThanOrEqual(8);
        const labels = new Set(values.map((v) => v.toFixed(decimals)));
        expect(labels.size).toBe(values.length);
        for (const v of values) {
          expect(v).toBeGreaterThanOrEqual(low * (1 - 1e-9));
          expect(v).toBeLessThanOrEqual(high * (1 + 1e-9));
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe("timeTicks", () => {
  const midnight = Date.UTC(2026, 11, 23) / 1000;

  it("marks a week by its days", () => {
    const ticks = timeTicks(midnight - 7 * DAY + 5 * HOUR, midnight + 5 * HOUR, 8);
    expect(ticks.map((t) => t.label)).toEqual(["17 Dec", "18 Dec", "19 Dec", "20 Dec", "21 Dec", "22 Dec", "23 Dec"]);
    expect(ticks.every((t) => t.time % DAY === 0)).toBe(true);
  });

  it("marks a few hours by the clock, and names the day where it changes", () => {
    expect(timeTicks(midnight - 3 * HOUR, midnight + 5 * HOUR, 8).map((t) => t.label)).toEqual(["22:00", "23 Dec", "02:00", "04:00"]);
    expect(timeTicks(midnight - 3 * HOUR, midnight + 5 * HOUR, 12).map((t) => t.label)).toEqual(["21:00", "22:00", "23:00", "23 Dec", "01:00", "02:00", "03:00", "04:00", "05:00"]);
    expect(timeTicks(midnight + HOUR, midnight + 2 * HOUR, 6).map((t) => t.label)).toEqual(["01:00", "01:15", "01:30", "01:45", "02:00"]);
  });

  it("uses fewer marks when there is less room", () => {
    const from = midnight - 7 * DAY;
    expect(timeTicks(from, midnight, 4).length).toBeLessThanOrEqual(4);
    expect(timeTicks(from, midnight, 4).length).toBeGreaterThanOrEqual(2);
    expect(timeTicks(midnight, midnight + 8 * HOUR, 3).length).toBeLessThanOrEqual(3);
  });

  it("keeps every mark inside the period, in rising order", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1_700_000_000, max: 1_900_000_000 }), fc.integer({ min: 600, max: 30 * DAY }), fc.integer({ min: 2, max: 14 }), (from, span, max) => {
        const ticks = timeTicks(from, from + span, max);
        expect(ticks.length).toBeLessThanOrEqual(max);
        for (let i = 0; i < ticks.length; i++) {
          expect(ticks[i].time).toBeGreaterThanOrEqual(from);
          expect(ticks[i].time).toBeLessThanOrEqual(from + span);
          if (i > 0) expect(ticks[i].time).toBeGreaterThan(ticks[i - 1].time);
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe("words", () => {
  it("names a candle size the way a person would", () => {
    expect([300, 900, 1800, HOUR, 2 * HOUR, 4 * HOUR, 12 * HOUR, DAY].map(sizeLabel)).toEqual(["5 minutes", "15 minutes", "30 minutes", "1 hour", "2 hours", "4 hours", "12 hours", "1 day"]);
  });

  it("writes a time without its year, in UTC", () => {
    expect(shortUtc(Date.UTC(2026, 11, 3, 4, 5) / 1000)).toBe("3 Dec, 04:05 UTC");
  });

  it("puts a candle into one sentence: when, how long, and its five figures", () => {
    const t = Date.UTC(2026, 11, 22, 8) / 1000;
    expect(candleWords([t, 2, 2.5, 1.5, 2.2, 1234], 4 * HOUR)).toBe("22 Dec, 08:00 UTC, 4 hours: open $2.00, high $2.50, low $1.50, close $2.20, volume $1.23K");
  });
});

describe("layoutChart", () => {
  const BOX = { width: 1300, height: 360 };

  it("has nothing to draw without candles", () => {
    expect(layoutChart([], HOUR, BOX)).toBeNull();
  });

  it("draws the source's candles on a wide screen and larger ones on a phone", () => {
    const candles = rising(168);
    const wide = layoutChart(candles, HOUR, BOX)!;
    expect(wide.size).toBe(HOUR);
    expect(wide.marks).toHaveLength(168);
    const phone = layoutChart(candles, HOUR, { width: 350, height: 300 })!;
    expect(phone.size).toBe(4 * HOUR);
    expect(phone.marks.length).toBeLessThanOrEqual(43);
    expect(phone.candles).toHaveLength(phone.marks.length);
  });

  it("puts a higher price higher up, and marks a candle that closed above its open as rising", () => {
    const t = NOW - 2 * HOUR;
    const layout = layoutChart(
      [
        [t, 1, 1.2, 0.9, 1.1, 10],
        [t + HOUR, 1.1, 1.15, 0.5, 0.6, 30],
      ],
      HOUR,
      BOX,
    )!;
    const [up, down] = layout.marks;
    expect(up.rising).toBe(true);
    expect(down.rising).toBe(false);
    expect(up.wickTop).toBeLessThan(down.wickTop);
    expect(down.wickBottom).toBeGreaterThan(up.wickBottom);
    expect(up.x).toBeLessThan(down.x);
    // The busier candle has the taller volume bar, and the busiest fills its strip.
    expect(down.volumeHeight).toBeCloseTo(layout.volume.height, 5);
    expect(up.volumeHeight).toBeCloseTo(layout.volume.height / 3, 5);
  });

  it("ends at the newest candle and never spreads a handful of candles over the whole width", () => {
    const layout = layoutChart(rising(3, 300), 300, BOX)!;
    const last = layout.marks[layout.marks.length - 1];
    expect(last.x + layout.bodyWidth / 2).toBeLessThanOrEqual(layout.plot.left + layout.plot.width);
    expect(last.x).toBeGreaterThan(layout.plot.left + layout.plot.width * 0.9);
    expect(layout.bodyWidth).toBeLessThanOrEqual(14);
  });

  it("still draws a history in which the price never moved", () => {
    const t = NOW - 3 * HOUR;
    const flat: Candle[] = [0, 1, 2].map((i) => [t + i * HOUR, 5, 5, 5, 5, 0]);
    const layout = layoutChart(flat, HOUR, BOX)!;
    expect(layout.marks.every((m) => Number.isFinite(m.wickTop) && m.bodyHeight >= 1 && m.volumeHeight === 0)).toBe(true);
    // A candle that closed where it opened did not fall.
    expect(layout.marks.every((m) => m.rising)).toBe(true);
    expect(layout.priceTicks.length).toBeGreaterThanOrEqual(1);
  });

  it("never puts a line of the price axis below zero, however far the price fell", () => {
    const t = NOW - 2 * HOUR;
    const layout = layoutChart(
      [
        [t, 100, 100, 40, 50, 10],
        [t + HOUR, 50, 60, 1, 2, 10],
      ],
      HOUR,
      BOX,
    )!;
    expect(layout.priceTicks.map((tick) => tick.label)).toEqual(["$0", "$25", "$50", "$75", "$100"]);
    expect(layout.priceTicks[0].y).toBeCloseTo(layout.plot.top + layout.plot.height, 5);
  });

  it("does not blow up a price that barely moves: the scale never shows less than a hundredth of the price", () => {
    const t = NOW - 2 * HOUR;
    const steady = layoutChart(
      [
        [t, 1, 1.0001, 0.9999, 1.0001, 10],
        [t + HOUR, 1.0001, 1.0002, 0.9999, 1, 10],
      ],
      HOUR,
      BOX,
    )!;
    for (const m of steady.marks) expect(m.wickBottom - m.wickTop).toBeLessThan(steady.plot.height * 0.05);
    expect(steady.priceTicks.map((tick) => tick.label)).toEqual(["$0.9950", "$0.9975", "$1.0000", "$1.0025", "$1.0050"]);

    // Two prices that differ in the last digit a computer can hold are one price.
    const hair = layoutChart([[t, 1e-9, 1.0000000000000003e-9, 1e-9, 1e-9, 0]], HOUR, { width: 277, height: 220 })!;
    for (const tick of hair.priceTicks) {
      expect(tick.y).toBeGreaterThanOrEqual(hair.plot.top);
      expect(tick.y).toBeLessThanOrEqual(hair.plot.top + hair.plot.height);
      expect(tick.label.length).toBeLessThan(20);
    }
  });

  it("keeps every mark inside its strip and apart from its neighbours, whatever the candles and the screen", async () => {
    const price = fc.double({ min: 1e-9, max: 1e6, noNaN: true });
    const one = fc.tuple(price, price, price, price, fc.double({ min: 0, max: 1e9, noNaN: true }));
    await fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 0, max: 191 }), { minLength: 1, maxLength: 192 }),
        fc.array(one, { minLength: 192, maxLength: 192 }),
        fc.constantFrom(300, 900, HOUR),
        fc.integer({ min: 260, max: 1500 }),
        fc.integer({ min: 220, max: 460 }),
        (slots, values, step, width, height) => {
          const candles: Candle[] = slots
            .sort((a, b) => a - b)
            .map((slot, i) => {
              const [l, o, c, h] = values[i].slice(0, 4).sort((x, y) => x - y);
              return [NOW - 192 * step + slot * step, o, h, l, c, values[i][4]];
            });
          const layout = layoutChart(candles, step, { width, height })!;
          const { plot, volume, marks, bodyWidth } = layout;
          const EPS = 0.01;
          expect(plot.left).toBeGreaterThanOrEqual(0);
          expect(plot.left + plot.width + layout.gutter).toBeLessThanOrEqual(width + EPS);
          expect(volume.top + volume.height).toBeLessThanOrEqual(height + EPS);
          expect(plot.top + plot.height).toBeLessThanOrEqual(volume.top + EPS);
          // An odd width has a pixel for its middle, so every candle is drawn alike.
          expect(bodyWidth % 2).toBe(1);
          for (let i = 0; i < marks.length; i++) {
            const m = marks[i];
            expect(m.x - bodyWidth / 2).toBeGreaterThanOrEqual(plot.left - EPS);
            expect(m.x + bodyWidth / 2).toBeLessThanOrEqual(plot.left + plot.width + EPS);
            expect(m.wickTop).toBeGreaterThanOrEqual(plot.top - EPS);
            expect(m.wickBottom).toBeLessThanOrEqual(plot.top + plot.height + EPS);
            expect(m.wickTop).toBeLessThanOrEqual(m.wickBottom + EPS);
            expect(m.bodyHeight).toBeGreaterThanOrEqual(1);
            expect(m.bodyTop).toBeGreaterThanOrEqual(plot.top - EPS);
            expect(m.bodyTop + m.bodyHeight).toBeLessThanOrEqual(plot.top + plot.height + EPS);
            expect(m.volumeHeight).toBeGreaterThanOrEqual(0);
            expect(m.volumeTop).toBeGreaterThanOrEqual(volume.top - EPS);
            expect(m.volumeTop + m.volumeHeight).toBeCloseTo(volume.top + volume.height, 5);
            if (i > 0) expect(m.x - marks[i - 1].x).toBeGreaterThanOrEqual(bodyWidth - EPS);
          }
          for (const tick of layout.priceTicks) {
            expect(tick.y).toBeGreaterThanOrEqual(plot.top - EPS);
            expect(tick.y).toBeLessThanOrEqual(plot.top + plot.height + EPS);
          }
          expect(new Set(layout.priceTicks.map((t) => t.label)).size).toBe(layout.priceTicks.length);
          for (const tick of layout.timeTicks) {
            expect(tick.x).toBeGreaterThanOrEqual(plot.left - EPS);
            expect(tick.x).toBeLessThanOrEqual(plot.left + plot.width + EPS);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe("nearestMark", () => {
  const layout = layoutChart(rising(10), HOUR, { width: 1000, height: 320 })!;

  it("finds the candle a pointer is over, and the nearest one in a gap or outside", () => {
    expect(nearestMark(layout, layout.marks[4].x + 1)).toBe(4);
    expect(nearestMark(layout, -50)).toBe(0);
    expect(nearestMark(layout, 5000)).toBe(9);
    const between = (layout.marks[2].x + layout.marks[3].x) / 2;
    expect([2, 3]).toContain(nearestMark(layout, between));
    expect(nearestMark(layout, between + 1)).toBe(3);
  });
});
