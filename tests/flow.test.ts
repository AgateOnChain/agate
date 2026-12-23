import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { allotLines, continuingLines } from "@/lib/treasury/flow";

const big = (n: number | string) => BigInt(n);
const amount = fc.bigInt({ min: big(0), max: big(10) ** big(15) });

describe("allotLines", () => {
  it("splits the real Snowball proportions into fifty lines", () => {
    // 40.00% bot, 19.31% team, 40.69% stays, of 1,280,800,000 lamports
    expect(allotLines([big(512320000), big(247322480), big(521157520)], 50)).toEqual([20, 10, 20]);
  });

  it("gives every line away when anything was claimed, and none when nothing was", async () => {
    await fc.assert(
      fc.property(fc.array(amount, { minLength: 1, maxLength: 5 }), fc.integer({ min: 5, max: 80 }), (amounts, lines) => {
        const counts = allotLines(amounts, lines);
        const total = amounts.reduce((a, b) => a + b, big(0));
        expect(counts.reduce((a, b) => a + b, 0)).toBe(total === big(0) ? 0 : lines);
        expect(counts.every((c) => Number.isInteger(c) && c >= 0)).toBe(true);
      }),
    );
  });

  it("draws a part that is not zero with at least one line, and a zero part with none", async () => {
    await fc.assert(
      fc.property(fc.array(amount, { minLength: 1, maxLength: 5 }), fc.integer({ min: 5, max: 80 }), (amounts, lines) => {
        const counts = allotLines(amounts, lines);
        amounts.forEach((a, i) => {
          if (a === big(0)) expect(counts[i]).toBe(0);
          else expect(counts[i]).toBeGreaterThanOrEqual(1);
        });
      }),
    );
  });

  it("never gives a larger part fewer lines than a smaller one", async () => {
    await fc.assert(
      fc.property(fc.array(amount, { minLength: 2, maxLength: 5 }), fc.integer({ min: 5, max: 80 }), (amounts, lines) => {
        const counts = allotLines(amounts, lines);
        for (let i = 0; i < amounts.length; i++) {
          for (let j = 0; j < amounts.length; j++) {
            if (amounts[i] > amounts[j]) expect(counts[i]).toBeGreaterThanOrEqual(counts[j]);
          }
        }
      }),
    );
  });

  it("stays within one line of the exact share unless a small part had to be kept visible", async () => {
    await fc.assert(
      fc.property(fc.array(amount, { minLength: 1, maxLength: 5 }), fc.integer({ min: 5, max: 80 }), (amounts, lines) => {
        const total = amounts.reduce((a, b) => a + b, big(0));
        fc.pre(total > big(0));
        // No part so small that the one-line rule applies.
        fc.pre(amounts.every((a) => a === big(0) || a * big(lines) >= total));
        const counts = allotLines(amounts, lines);
        amounts.forEach((a, i) => {
          const floor = Number((a * big(lines)) / total);
          expect(counts[i] === floor || counts[i] === floor + 1).toBe(true);
        });
      }),
    );
  });

  it("treats a negative amount as nothing", () => {
    expect(allotLines([big(-5), big(10)], 10)).toEqual([0, 10]);
  });
});

describe("continuingLines", () => {
  it("draws one fifth of twenty lines as four", () => {
    expect(continuingLines(20, big(94500000), big(471800000))).toBe(4);
  });

  it("is zero only when nothing moved on, and never more than the part has", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 60 }), amount, amount, (partLines, portion, whole) => {
        const n = continuingLines(partLines, portion, whole);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(partLines);
        if (partLines > 0 && portion > big(0) && whole > big(0)) expect(n).toBeGreaterThanOrEqual(1);
        else expect(n).toBe(0);
      }),
    );
  });

  it("does not shrink when more moved on", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 60 }), amount, amount, amount, (partLines, a, b, whole) => {
        fc.pre(whole > big(0));
        const [small, large] = a < b ? [a, b] : [b, a];
        expect(continuingLines(partLines, large, whole)).toBeGreaterThanOrEqual(continuingLines(partLines, small, whole));
      }),
    );
  });
});
