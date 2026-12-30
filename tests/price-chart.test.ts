import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Candle } from "@/lib/market/candles";
import { axisPrice, candleSize, candleWords, cursorLabels, cursorStep, layoutChart, mergeCandles, nearestMark, priceDecimals, priceTicks, shortUtc, sizeLabel, summarize, timeTicks, type ChartLayout } from "@/lib/market/chart";
import { climb, HOUR, NOW } from "./support/market-answers";

const DAY = 24 * HOUR;
/** The price a label of the axis says. */
const said = (label: string) => Number(label.replace(/[$,]/g, ""));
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

  it("joins daily candles on a narrow screen, where ninety of them would run into each other", () => {
    expect(candleSize(DAY, 90 * DAY, 1000)).toBe(DAY);
    expect(candleSize(DAY, 90 * DAY, 280)).toBe(2 * DAY);
  });

  it("settles for three days when even that is too fine", () => {
    expect(candleSize(HOUR, 168 * HOUR, 10)).toBe(3 * DAY);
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

describe("priceDecimals", () => {
  const at = (...lows: number[]): Candle[] => lows.map((low, i) => [NOW + i * HOUR, low * 1.1, low * 1.2, low, low * 1.05, 1]);

  it("gives the lowest price of a history four digits that count, so every price in a column lines up", () => {
    expect(priceDecimals(at(0.003869, 0.061))).toBe(6);
    expect(priceDecimals(at(0.061, 0.003869, 0.5))).toBe(6);
    expect(priceDecimals(at(1.234))).toBe(3);
    // It is the low of a candle that counts, however far above it the candle reached.
    expect(priceDecimals([[NOW, 0.5, 2, 0.008, 1, 1]])).toBe(6);
    expect(priceDecimals(at(0.00000001234))).toBe(11);
    expect(axisPrice(0.00395, priceDecimals(at(0.003869)))).toBe("$0.003950");
  });

  it("never writes money with fewer than two decimals, or with more than a browser can", () => {
    expect(priceDecimals(at(152.3))).toBe(2);
    expect(priceDecimals(at(98000))).toBe(2);
    expect(priceDecimals(at(1e-30))).toBe(18);
    expect(priceDecimals([])).toBe(2);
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
    expect(layout.priceTicks.map((tick) => tick.label)).toEqual(["$0", "$20", "$40", "$60", "$80", "$100"]);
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
    expect(steady.priceTicks.map((tick) => tick.label)).toEqual(["$0.996", "$0.998", "$1.000", "$1.002", "$1.004"]);

    // Two prices that differ in the last digit a computer can hold are one price.
    const hair = layoutChart([[t, 1e-9, 1.0000000000000003e-9, 1e-9, 1e-9, 0]], HOUR, { width: 277, height: 220 })!;
    for (const tick of hair.priceTicks) {
      expect(tick.y).toBeGreaterThanOrEqual(hair.plot.top);
      expect(tick.y).toBeLessThanOrEqual(hair.plot.top + hair.plot.height);
      expect(tick.label.length).toBeLessThan(20);
    }
  });

  it("draws more lines on a tall chart than on a low one, and more marks of time on a wide one", () => {
    const candles = rising(168);
    const tall = layoutChart(candles, HOUR, { width: 1300, height: 460 })!;
    const low = layoutChart(candles, HOUR, { width: 1300, height: 220 })!;
    expect(tall.priceTicks.length).toBeGreaterThan(low.priceTicks.length);
    expect(low.priceTicks.length).toBeGreaterThanOrEqual(2);

    const narrow = layoutChart(candles, HOUR, { width: 350, height: 260 })!;
    expect(tall.timeTicks.length).toBeGreaterThan(narrow.timeTicks.length);
    // A phone still names more than one day of a week.
    expect(narrow.timeTicks.length).toBeGreaterThanOrEqual(3);
  });

  it("still lays out a box far smaller than any screen gives it", () => {
    const tiny = layoutChart(rising(24), HOUR, { width: 90, height: 60 })!;
    expect(tiny.priceTicks.length).toBeGreaterThanOrEqual(1);
    for (const tick of tiny.priceTicks) {
      expect(Number.isFinite(tick.y)).toBe(true);
      // Its lines are still at round prices, and each label says the price of its line.
      expect(said(tick.label)).toBe(tick.value);
    }
    for (const m of tiny.marks) expect(Number.isFinite(m.x) && Number.isFinite(m.wickTop) && Number.isFinite(m.bodyTop)).toBe(true);
  });

  it("writes the prices of its axis with one number of decimals, and has room for a price one digit finer", () => {
    expect(axisPrice(1.23456, 2)).toBe("$1.23");
    expect(axisPrice(1234.5, 0)).toBe("$1,235");
    expect(axisPrice(0.00045, 5)).toBe("$0.00045");
    // No browser is asked for more decimals than every one of them can write.
    expect(axisPrice(1e-22, 25)).toBe("$0." + "0".repeat(20));
    expect(axisPrice(5, -1)).toBe("$5");

    const t = NOW - 3 * HOUR;
    const histories: Candle[][] = [
      rising(168),
      // The price climbs past the highest line of the axis and gains a digit before the point.
      [
        [t, 8.6, 9.4, 8.5, 9.2, 10],
        [t + HOUR, 9.2, 10.4, 9.1, 10.3, 10],
      ],
      [
        [t, 0.0004512, 0.00047, 0.00044, 0.0004611, 10],
        [t + HOUR, 0.0004611, 0.00049, 0.00045, 0.0004499, 10],
      ],
      [[t, 71000, 990000, 70500, 985123, 10]],
    ];
    for (const candles of histories) {
      const layout = layoutChart(candles, HOUR, BOX)!;
      expect(layout.priceTicks.map((tick) => tick.label)).toEqual(layout.priceTicks.map((tick) => axisPrice(tick.value, layout.decimals)));
      for (const c of candles) {
        for (const price of [c[1], c[2], c[3], c[4]]) expect(axisPrice(price, layout.decimals + 1).length * 7 + 14).toBeLessThanOrEqual(layout.gutter);
      }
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
          for (const tick of layout.priceTicks) expect(Math.abs(said(tick.label) - tick.value)).toBeLessThanOrEqual(1e-9 * tick.value);
          // Lines of the price axis keep room for their labels, and so do the marks of time.
          for (let i = 1; i < layout.priceTicks.length; i++) expect(layout.priceTicks[i - 1].y - layout.priceTicks[i].y).toBeGreaterThanOrEqual(24);
          for (let i = 1; i < layout.timeTicks.length; i++) expect(layout.timeTicks[i].x - layout.timeTicks[i - 1].x).toBeGreaterThanOrEqual(40);
          // The strip at the right holds every label of a line, unless it had to stop at 45% of a narrow chart.
          if (layout.gutter < Math.floor(width * 0.45)) for (const tick of layout.priceTicks) expect(tick.label.length * 7 + 14).toBeLessThanOrEqual(layout.gutter);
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

describe("cursorLabels", () => {
  const BOX = { width: 1000, height: 320 };
  const t = NOW - 2 * HOUR;
  /** The height a price is drawn at, read off two lines of the price axis. */
  const heightOf = (layout: ChartLayout, price: number) => {
    const [a, b] = layout.priceTicks;
    return a.y + ((price - a.value) / (b.value - a.value)) * (b.y - a.y);
  };
  /** From where to where a label of the time axis reaches, at seven pixels a character. */
  const reach = (tick: ChartLayout["timeTicks"][number]) => {
    const wide = tick.label.length * 7;
    return tick.anchor === "start" ? [tick.x, tick.x + wide] : tick.anchor === "end" ? [tick.x - wide, tick.x] : [tick.x - wide / 2, tick.x + wide / 2];
  };

  it("draws its level at the close of the candle under it, whichever way the candle went", () => {
    const two = layoutChart(
      [
        [t, 1, 1.2, 0.9, 1.1, 10],
        [t + HOUR, 1.1, 1.15, 0.5, 0.6, 30],
      ],
      HOUR,
      BOX,
    )!;
    expect(cursorLabels(two, 0, BOX.width).y).toBeCloseTo(heightOf(two, 1.1), 6);
    expect(cursorLabels(two, 1, BOX.width).y).toBeCloseTo(heightOf(two, 0.6), 6);
  });

  it("keeps its price label inside the price strip when the close sits at the strip's edge", () => {
    // The price fell to nearly nothing: the close is at the very foot of the strip.
    const fell = layoutChart(
      [
        [t, 100, 100, 99, 99, 1],
        [t + HOUR, 99, 99, 0.001, 0.001, 1],
      ],
      HOUR,
      BOX,
    )!;
    expect(cursorLabels(fell, 1, BOX.width).y).toBe(fell.plot.top + fell.plot.height - 9);
    // A chart too low to leave that much air above its highest close.
    const low = layoutChart([[t, 1, 2, 1, 2, 1]], HOUR, { width: 1000, height: 120 })!;
    expect(cursorLabels(low, 0, 1000).y).toBe(low.plot.top + 9);
  });

  it("writes the close one digit finer than the axis", () => {
    const layout = layoutChart(rising(48), HOUR, BOX)!;
    expect(layout.decimals).toBe(1);
    expect(cursorLabels(layout, 47, BOX.width).price).toBe("$1.48");
    const large = layoutChart([[t, 71000, 990000, 70500, 985123.25, 10]], HOUR, BOX)!;
    expect(cursorLabels(large, 0, BOX.width).price).toBe("$985,123.3");
  });

  it("names the candle's time under it, and keeps that label inside the chart at both ends", () => {
    const layout = layoutChart(rising(48), HOUR, BOX)!;
    const mid = cursorLabels(layout, 20, BOX.width);
    expect(mid.time.text).toBe("22 Dec, 08:00");
    expect(mid.time.width).toBe(13 * 7 + 14);
    expect(mid.time.left + mid.time.width / 2).toBeCloseTo(layout.marks[20].x, 6);
    expect(cursorLabels(layout, 0, BOX.width).time.left).toBe(0);
    // One candle in a chart barely wider than the label: it sits at the right, and the label stops at the edge.
    const slim = layoutChart([[t, 1, 2, 1, 2, 1]], HOUR, { width: 110, height: 320 })!;
    const last = cursorLabels(slim, 0, 110);
    expect(last.time.left + last.time.width).toBe(110);
  });

  it("has a label of the price axis make way where its own would sit on it, and no other", () => {
    const layout = layoutChart(rising(48), HOUR, BOX)!;
    const line = layout.priceTicks[1];
    // The candle that closed on that line, and one that closed midway between two lines.
    const on = layout.candles.findIndex((c) => Math.abs(c[4] - line.value) < 1e-9);
    expect(on).toBeGreaterThan(0);
    expect(cursorLabels(layout, on, BOX.width).hiddenPrices).toEqual([line.value]);
    const midway = (layout.priceTicks[1].value + layout.priceTicks[2].value) / 2;
    const between = layout.candles.findIndex((c) => Math.abs(c[4] - midway) < 1e-9);
    expect(between).toBeGreaterThan(0);
    expect(cursorLabels(layout, between, BOX.width).hiddenPrices).toEqual([]);
  });

  it("has the labels of the time axis under its own make way, and keeps the others", () => {
    const layout = layoutChart(rising(168), HOUR, { width: 1300, height: 360 })!;
    const newest = cursorLabels(layout, 167, 1300);
    const lastTick = layout.timeTicks[layout.timeTicks.length - 1];
    expect(newest.hiddenTimes).toContain(lastTick.time);
    expect(newest.hiddenTimes).not.toContain(layout.timeTicks[0].time);
    expect(newest.hiddenTimes.length).toBeLessThanOrEqual(2);

    // The first label starts at its mark instead of being centred on it, and makes way by where it really stands:
    // here the cursor's label begins inside its second half, which a centred label would not reach.
    const first = layout.timeTicks[0];
    expect(first.anchor).toBe("start");
    const half = (first.label.length * 7) / 2;
    const near = layout.marks.findIndex((m) => m.x - 52.5 > first.x + half + 6 && m.x - 52.5 < first.x + 2 * half);
    expect(near).toBeGreaterThan(-1);
    expect(cursorLabels(layout, near, 1300).hiddenTimes).toContain(first.time);
  });

  it("anchors the first and the last label of the time axis so that neither leaves the plot", () => {
    for (const width of [350, 700, 1300]) {
      const layout = layoutChart(rising(168), HOUR, { width, height: 300 })!;
      for (const tick of layout.timeTicks) {
        const [from, to] = reach(tick);
        expect(from).toBeGreaterThanOrEqual(layout.plot.left);
        expect(to).toBeLessThanOrEqual(layout.plot.left + layout.plot.width);
      }
    }
  });

  it("never lets a label of an axis and one of its own share a place, and never hides one without need", async () => {
    const price = fc.double({ min: 1e-6, max: 1e5, noNaN: true });
    await fc.assert(
      fc.property(
        fc.array(fc.tuple(price, price, price, price), { minLength: 1, maxLength: 168 }),
        fc.integer({ min: 320, max: 1500 }),
        fc.integer({ min: 240, max: 460 }),
        fc.nat(),
        (values, width, height, pick) => {
          const candles: Candle[] = values.map((four, i) => {
            const [l, o, c, h] = [...four].sort((x, y) => x - y);
            return [NOW - (values.length - i) * HOUR, i % 2 ? o : c, h, l, i % 2 ? c : o, 5];
          });
          const layout = layoutChart(candles, HOUR, { width, height })!;
          const index = pick % layout.marks.length;
          const labels = cursorLabels(layout, index, width);
          const { plot } = layout;

          expect(labels.y).toBeGreaterThanOrEqual(plot.top + 9);
          expect(labels.y).toBeLessThanOrEqual(plot.top + plot.height - 9);
          expect(labels.time.left).toBeGreaterThanOrEqual(0);
          expect(labels.time.left + labels.time.width).toBeLessThanOrEqual(width);
          // Under the candle unless an edge of the chart is in the way.
          const centred = layout.marks[index].x - labels.time.width / 2;
          if (centred >= 0 && centred + labels.time.width <= width) expect(labels.time.left).toBeCloseTo(centred, 6);

          for (const tick of layout.priceTicks) {
            // A label of the axis is 12 pixels high around its line, the cursor's reaches 9 above and 10 below its level.
            const apart = tick.y + 6 <= labels.y - 9 || tick.y - 6 >= labels.y + 10;
            if (!labels.hiddenPrices.includes(tick.value)) expect(apart).toBe(true);
            else expect(Math.abs(tick.y - labels.y)).toBeLessThan(16);
          }
          for (const tick of layout.timeTicks) {
            const [from, to] = reach(tick);
            const apart = to <= labels.time.left || from >= labels.time.left + labels.time.width;
            if (!labels.hiddenTimes.includes(tick.time)) expect(apart).toBe(true);
            // Hidden only when it comes within six pixels of the cursor's label.
            else expect(to > labels.time.left - 6 && from < labels.time.left + labels.time.width + 6).toBe(true);
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe("cursorStep", () => {
  it("steps to the neighbouring candle with the arrow keys, and stops at either end", () => {
    expect(cursorStep(5, "ArrowLeft", 10)).toBe(4);
    expect(cursorStep(5, "ArrowRight", 10)).toBe(6);
    expect(cursorStep(0, "ArrowLeft", 10)).toBe(0);
    expect(cursorStep(9, "ArrowRight", 10)).toBe(9);
    // Up and down move the way a slider does: up is the later candle.
    expect(cursorStep(5, "ArrowUp", 10)).toBe(6);
    expect(cursorStep(5, "ArrowDown", 10)).toBe(4);
  });

  it("jumps to the first and the newest candle, and by ten with the page keys", () => {
    expect(cursorStep(5, "Home", 30)).toBe(0);
    expect(cursorStep(5, "End", 30)).toBe(29);
    expect(cursorStep(15, "PageUp", 30)).toBe(25);
    expect(cursorStep(15, "PageDown", 30)).toBe(5);
    expect(cursorStep(25, "PageUp", 30)).toBe(29);
    expect(cursorStep(5, "PageDown", 30)).toBe(0);
  });

  it("leaves every other key to the page", () => {
    for (const key of ["Tab", "Enter", " ", "a", "Escape", "constructor", "toString"]) expect(cursorStep(5, key, 10)).toBeNull();
    expect(cursorStep(0, "ArrowRight", 0)).toBeNull();
  });
});
