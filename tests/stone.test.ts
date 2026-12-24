import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { bandPoints, EMBLEM_SHAPE, emblemPaths, markOf, markPaths, seedOf, stonePaths, stoneShape, STONE_PAD } from "@/lib/agate/shape";

/** The stone drawn for an address wherever the site shows a token without a picture of its own. */

const ZEC = "A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS";
const RAY = "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R";
const numbers = (d: string) => (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
const outlines = (d: string) => (d.match(/Z/g) ?? []).length;

describe("stonePaths", () => {
  it("draws the three bands of the emblem for any stone: two rings and a core", () => {
    const paths = stonePaths(stoneShape(seedOf(ZEC)), 100);
    expect(paths.map((p) => p.tone)).toEqual(["emerald", "jade", "soft"]);
    expect(paths.map((p) => outlines(p.d))).toEqual([2, 2, 1]);
    for (const p of paths) expect(p.d.startsWith("M")).toBe(true);
  });

  it("draws the same stone for the same address every time, and another for another address", () => {
    const again = () => stonePaths(stoneShape(seedOf(ZEC)), 100);
    expect(again()).toEqual(again());
    expect(stonePaths(stoneShape(seedOf(RAY)), 100)).not.toEqual(again());
  });

  it("is what the emblem itself is drawn with", () => {
    expect(emblemPaths(100, 0.1)).toEqual(stonePaths(EMBLEM_SHAPE, 100, 0.1));
  });

  it("scales with the box it is given", () => {
    const small = numbers(stonePaths(stoneShape(seedOf(ZEC)), 20)[0].d);
    expect(Math.max(...small)).toBeLessThanOrEqual(20);
    expect(Math.max(...small)).toBeGreaterThan(15);
  });

  it("keeps every stone inside its box at the padding the site uses", async () => {
    await fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 44 }), (text) => {
        for (const p of stonePaths(stoneShape(seedOf(text)), 100, STONE_PAD)) {
          const all = numbers(p.d);
          expect(Math.min(...all)).toBeGreaterThanOrEqual(0);
          expect(Math.max(...all)).toBeLessThanOrEqual(100);
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe("markOf", () => {
  const TRENDING = [ZEC, RAY, "9Dhqtq7pJ2c1qX4XqVh3vV8R5m2wQy6Tn1Zb4Kc7LpWd", "FmfvfVh1J2bQ5vW3yT6xN8cR4kD7pL9sZ2aE5gH8jK1M", "Dz9mQ9NzkBcCsuGPFJ3r1bS4wgqKMHBPiVuniW8Mbonk", "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs"];
  /** Is the point inside the closed outline? Ray casting. */
  const inside = ([x, y]: [number, number], poly: [number, number][]) => {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i];
      const [xj, yj] = poly[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };

  it("draws the same mark for the same address every time", () => {
    expect(markOf(ZEC)).toEqual(markOf(ZEC));
    expect(markPaths(markOf(ZEC), 100)).toEqual(markPaths(markOf(ZEC), 100));
  });

  it("gives every mark a rim, one or two rings in all, and a solid core", async () => {
    await fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 44 }), (text) => {
        const { bands } = markOf(text);
        expect(bands.length).toBeGreaterThanOrEqual(2);
        expect(bands.length).toBeLessThanOrEqual(3);
        expect(bands[0].outer).toBe(1);
        expect(bands[bands.length - 1].inner).toBe(0);
        for (let i = 0; i < bands.length; i += 1) {
          // Thick enough to print at the size of a list row, with a clear gap to the next band.
          expect(bands[i].outer - bands[i].inner).toBeGreaterThanOrEqual(0.11);
          if (i > 0) expect(bands[i - 1].inner - bands[i].outer).toBeGreaterThanOrEqual(0.09);
        }
      }),
      { numRuns: 300 },
    );
  });

  it("keeps every outline inside the one around it, however far the core sits from the middle", async () => {
    await fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 44 }), (text) => {
        const { shape, bands } = markOf(text);
        const edges = bands.flatMap((b) => (b.inner > 0 ? [b.outer, b.inner] : [b.outer]));
        for (let i = 1; i < edges.length; i += 1) {
          const outer = bandPoints(shape, edges[i - 1], 50, 50, 43.5, 72);
          for (const p of bandPoints(shape, edges[i], 50, 50, 43.5, 72)) expect(inside(p, outer)).toBe(true);
        }
      }),
      { numRuns: 300 },
    );
  });

  it("keeps every mark inside its box", async () => {
    await fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 44 }), (text) => {
        for (const d of markPaths(markOf(text), 100)) {
          for (const n of numbers(d)) {
            expect(n).toBeGreaterThanOrEqual(0);
            expect(n).toBeLessThanOrEqual(100);
          }
        }
      }),
      { numRuns: 300 },
    );
  });

  it("tells addresses apart at a glance: by the number of rings and by where the core sits", () => {
    const marks = Array.from({ length: 240 }, (_, i) => markOf(`address-${i}`));
    expect(new Set(marks.map((m) => m.bands.length)).size).toBe(2);
    const quadrants = new Set(marks.map((m) => Math.floor((((m.shape.driftAngle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (Math.PI / 2))));
    expect(quadrants.size).toBe(4);
    // The core sits clearly off the middle in every mark, so its direction can be read.
    for (const m of marks) expect(m.shape.drift).toBeGreaterThanOrEqual(0.2);
    expect(new Set(TRENDING.map((a) => markPaths(markOf(a), 100).join("|"))).size).toBe(TRENDING.length);
  });

  it("draws one closed outline for the core and two for each ring", () => {
    const mark = markOf(ZEC);
    const paths = markPaths(mark, 100);
    expect(paths).toHaveLength(mark.bands.length);
    expect(paths.map(outlines)).toEqual(mark.bands.map((b) => (b.inner > 0 ? 2 : 1)));
  });
});
