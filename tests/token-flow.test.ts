import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { bandRadius, seedOf, stoneShape } from "@/lib/agate/shape";
import { flowAt, flowDistance, flowPath, flowTangent, type FlowOptions } from "@/lib/token/flow";

const SHAPE = stoneShape(seedOf("mint"));
const O: FlowOptions = { lane: 22, outerFrom: 280 };

/** A place on a band of the stone: `rho` is the radius of the band before the outline bends it. */
const on = (rho: number, theta: number) => {
  const r = rho * bandRadius(SHAPE, 1, theta);
  return { x: Math.cos(theta) * r, y: Math.sin(theta) * r };
};
const rhoOf = (p: { x: number; y: number }) => {
  const theta = Math.atan2(p.y, p.x);
  return Math.hypot(p.x, p.y) / bandRadius(SHAPE, 1, theta);
};
/** Smallest turn between the directions of two points, seen from the core. */
const turn = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y));
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe("flowPath", () => {
  it("runs from the end nearer the core to the end farther out, whichever way it is asked", () => {
    const pool = on(132, 0.4);
    const buyer = on(326, 1.6);
    const there = flowPath(pool, buyer, SHAPE, O);
    const back = flowPath(buyer, pool, SHAPE, O);
    expect(there.points[0]).toEqual(pool);
    expect(there.points[there.points.length - 1]).toEqual(buyer);
    expect(back.points[0]).toEqual(pool);
    expect(there.flipped).toBe(false);
    expect(back.flipped).toBe(true);
  });

  it("leaves the outer end straight towards the core, the way a root grows down", () => {
    const pool = on(132, -1.5);
    const buyer = on(326, 0.6);
    const { points } = flowPath(pool, buyer, SHAPE, O);
    const last = points[points.length - 1];
    const before = points[points.length - 2];
    const inward = { x: -last.x, y: -last.y };
    const step = { x: before.x - last.x, y: before.y - last.y };
    expect(turn(inward, step)).toBeLessThan(0.2);
  });

  it("carries a long line outside the band of its inner end, clear of the addresses standing on that band", () => {
    const pool = on(132, 0);
    const buyer = on(326, 2.4);
    const { points } = flowPath(pool, buyer, SHAPE, O);
    const along = points.filter((p) => turn(p, pool) > 0.22);
    expect(along.length).toBeGreaterThan(8);
    for (const p of along) expect(rhoOf(p)).toBeGreaterThan(132 + 22 - 0.6);
  });

  it("never comes closer to the core than the band of its inner end", async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 60, max: 240, noNaN: true }),
        fc.double({ min: 0, max: 30, noNaN: true }),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        (inner, further, t1, t2) => {
          const { points } = flowPath(on(inner, t1), on(inner + further, t2), SHAPE, O);
          for (const p of points) expect(rhoOf(p)).toBeGreaterThan(inner - 0.6);
        },
      ),
      { numRuns: 120 },
    );
  });

  it("keeps the lines into one address from crossing: the one that starts nearer stays outside", async () => {
    await fc.assert(
      fc.property(fc.double({ min: 0.25, max: 2.6, noNaN: true }), fc.double({ min: 0.15, max: 0.5, noNaN: true }), fc.boolean(), (far, less, clockwise) => {
        const side = clockwise ? 1 : -1;
        const pool = on(132, -1.2);
        const near = flowPath(pool, on(326, -1.2 + side * (far - less)), SHAPE, O).points;
        const wide = flowPath(pool, on(326, -1.2 + side * far), SHAPE, O).points;
        // Where both lines stand at the same turn from the pool, the nearer one is farther out.
        for (const p of wide) {
          const phi = turn(p, pool);
          if (phi > (far - less) * 0.96 || phi < 0.02) continue;
          let i = 1;
          while (i < near.length - 1 && turn(near[i], pool) < phi) i++;
          const a = turn(near[i - 1], pool);
          const b = turn(near[i], pool);
          const k = b === a ? 0 : (phi - a) / (b - a);
          const rho = rhoOf(near[i - 1]) + (rhoOf(near[i]) - rhoOf(near[i - 1])) * k;
          expect(rho).toBeGreaterThan(rhoOf(p) - 1.2);
        }
      }),
      { numRuns: 80 },
    );
  });

  it("takes the short way around the stone", () => {
    const { points } = flowPath(on(132, 3.0), on(326, -3.0), SHAPE, O);
    const pool = points[0];
    for (const p of points) expect(turn(p, pool)).toBeLessThan(0.32);
  });

  it("draws a straight line out of the core", () => {
    const buyer = on(326, 0.9);
    const { points, flipped } = flowPath(buyer, { x: 0, y: 0 }, SHAPE, O);
    expect(flipped).toBe(true);
    expect(points[0]).toEqual({ x: 0, y: 0 });
    for (const p of points) {
      expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
      expect(Math.abs(p.x * buyer.y - p.y * buyer.x)).toBeLessThan(1e-6);
    }
  });

  it("runs a line between two program accounts over the lane outside their band", () => {
    const { points } = flowPath(on(132, 0.2), on(132, 1.6), SHAPE, O);
    const mid = points[Math.floor(points.length / 2)];
    expect(rhoOf(mid)).toBeGreaterThan(132 + 22 * 0.8);
    expect(rhoOf(mid)).toBeLessThan(132 + 22 + 0.5);
  });

  it("bends a line between two addresses of the outermost band towards the core, away from their labels", () => {
    const { points } = flowPath(on(326, 0.2), on(326, 1.1), SHAPE, O);
    const inside = points.slice(1, -1).map(rhoOf);
    for (const rho of inside) expect(rho).toBeLessThan(326);
    expect(Math.min(...inside)).toBeGreaterThan(326 - 22 * 1.4 - 1);
    expect(Math.min(...inside)).toBeLessThan(326 - 22);
  });

  it("cuts the line into sections of one length, so a bead moves along it at one speed", () => {
    const { points } = flowPath(on(132, 0), on(326, 2), SHAPE, { ...O, sections: 24 });
    expect(points).toHaveLength(25);
    const steps = points.slice(1).map((p, i) => dist(p, points[i]));
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.06);
  });

  it("keeps the two lines of a pair apart, and together at their ends", () => {
    const pool = on(132, 0.4);
    const buyer = on(326, 0.9);
    const left = flowPath(pool, buyer, SHAPE, { ...O, off: -5 }).points;
    const right = flowPath(buyer, pool, SHAPE, { ...O, off: 5 }).points;
    const mid = Math.floor(left.length / 2);
    expect(dist(left[mid], right[mid])).toBeGreaterThan(9);
    expect(left[0]).toEqual(right[0]);
    expect(left[left.length - 1]).toEqual(right[right.length - 1]);
  });

  it("keeps the two lines of a pair apart when both ends are equally far from the core", () => {
    const a = on(132, 0.3);
    const b = on(132, 1.2);
    const there = flowPath(a, b, SHAPE, { ...O, off: -5 }).points;
    const back = flowPath(b, a, SHAPE, { ...O, off: 5 }).points;
    const mid = Math.floor(there.length / 2);
    expect(dist(there[mid], back[mid])).toBeGreaterThan(9);
  });

  it("gives numbers for two ends in the same place", () => {
    const p = on(200, 1);
    for (const q of flowPath(p, p, SHAPE, O).points) expect(Number.isFinite(q.x) && Number.isFinite(q.y)).toBe(true);
  });
});

describe("reading a line", () => {
  const line = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
  ];

  it("finds the place a share of the way along", () => {
    expect(flowAt(line, 0)).toEqual({ x: 0, y: 0 });
    expect(flowAt(line, 1)).toEqual({ x: 10, y: 10 });
    expect(flowAt(line, 0.25)).toEqual({ x: 5, y: 0 });
    expect(flowAt(line, 0.75)).toEqual({ x: 10, y: 5 });
    expect(flowAt(line, 7)).toEqual({ x: 10, y: 10 });
    expect(flowAt(line, -1)).toEqual({ x: 0, y: 0 });
  });

  it("gives the direction of travel as a unit vector", () => {
    expect(flowTangent(line, 0)).toEqual({ x: 1, y: 0 });
    expect(flowTangent(line, 1)).toEqual({ x: 0, y: 1 });
    const corner = flowTangent(line, 0.5);
    expect(Math.hypot(corner.x, corner.y)).toBeCloseTo(1, 9);
    expect(corner.x).toBeCloseTo(Math.SQRT1_2, 9);
    expect(corner.y).toBeCloseTo(Math.SQRT1_2, 9);
  });

  it("measures how far a point is from the line, between its corners too", () => {
    expect(flowDistance(line, 5, 3)).toBeCloseTo(3, 9);
    expect(flowDistance(line, 14, 5)).toBeCloseTo(4, 9);
    expect(flowDistance(line, -3, -4)).toBeCloseTo(5, 9);
  });
});
