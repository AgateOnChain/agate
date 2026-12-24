import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { GROUND, STONE } from "@/lib/agate/palette";
import { bandColourAt, betweenRadii, groundAsk, groundRadii, groundReach, rampOf, stoneBands, stonePlace } from "@/lib/agate/ground";
import { bandRadius, stoneShape } from "@/lib/agate/shape";
import { TOKEN_COMPACT, TOKEN_DESKTOP } from "@/lib/token/layout";

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const luminance = (c: string) => {
  const [r, g, b] = hex(c).map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("the radii of a token's stone", () => {
  it("puts the outermost addresses on a dark band of their own, inside the rim", () => {
    for (const o of [TOKEN_DESKTOP, TOKEN_COMPACT]) {
      const g = groundRadii({ core: o.core, calm: o.rings.holder, edge: [o.rings.active, o.rings.active + o.spacing] });
      expect(g.core).toBe(o.core);
      expect(g.track![0]).toBeLessThan(o.rings.active);
      expect(g.track![1]).toBeGreaterThan(o.rings.active + o.spacing);
      expect(g.calm).toBeGreaterThan(o.rings.holder);
      expect(g.calm).toBeLessThan(g.track![0]);
      expect(g.rim).toBeGreaterThan(g.track![1]);
    }
  });

  it("is a small stone around the token while no address is known", () => {
    const g = groundRadii({ core: 46, calm: 0, edge: null });
    expect(g.track).toBeNull();
    expect(g.rim).toBeGreaterThan(46);
    expect(g.rim).toBeLessThan(120);
  });
});

describe("what a map asks of its stone", () => {
  const row = (ring: "core" | "hub" | "holder" | "active", radius: number) => ({ ring, radius });

  it("takes the outermost ring that is taken as the edge", () => {
    expect(groundAsk(46, [row("core", 0)])).toEqual({ core: 46, calm: 0, edge: null });
    expect(groundAsk(46, [row("core", 0), row("hub", 132), row("hub", 155)])).toEqual({ core: 46, calm: 0, edge: [132, 155] });
    expect(groundAsk(46, [row("hub", 132), row("holder", 232)])).toEqual({ core: 46, calm: 132, edge: [232, 232] });
    expect(groundAsk(46, [row("hub", 132), row("active", 349), row("holder", 255), row("active", 326)])).toEqual({ core: 46, calm: 255, edge: [326, 349] });
  });

  it("holds every address inside the rim", async () => {
    await fc.assert(
      fc.property(fc.array(fc.record({ ring: fc.constantFrom("hub" as const, "holder" as const, "active" as const), radius: fc.integer({ min: 76, max: 700 }) }), { minLength: 1 }), (placed) => {
        const g = groundRadii(groundAsk(46, placed));
        const far = Math.max(...placed.filter((p) => p.ring === "active").map((p) => p.radius), 0);
        expect(g.rim).toBeGreaterThan(far);
      }),
    );
  });
});

describe("a stone that grows", () => {
  it("starts as the one it was and ends as the one it becomes", () => {
    const a = groundRadii({ core: 46, calm: 0, edge: null });
    const b = groundRadii({ core: 46, calm: 232, edge: [326, 326] });
    expect(betweenRadii(a, b, 1)).toEqual(b);
    expect(betweenRadii(a, b, 0).rim).toBe(a.rim);
    for (const t of [0, 0.2, 0.5, 0.9]) {
      const g = betweenRadii(a, b, t);
      const bands = stoneBands(g, 9);
      expect(bands).toHaveLength(stoneBands(b, 9).length);
      for (let i = 1; i < bands.length; i++) expect(bands[i].from).toBeGreaterThanOrEqual(bands[i - 1].from);
    }
  });
});

describe("the bands of a stone", () => {
  const radii = fc
    .record({ core: fc.constantFrom(30, 46), calm: fc.integer({ min: 0, max: 320 }), at: fc.integer({ min: 0, max: 400 }), rows: fc.integer({ min: 0, max: 300 }), alone: fc.boolean() })
    .map((r) => groundRadii({ core: r.core, calm: r.calm, edge: r.alone ? null : [r.at, r.at + r.rows] }));

  it("follow each other without a gap from the core to the rim", async () => {
    await fc.assert(
      fc.property(radii, fc.integer(), (g, seed) => {
        const bands = stoneBands(g, seed);
        expect(bands[0].from).toBe(g.core);
        expect(bands[bands.length - 1].to).toBeCloseTo(g.rim, 6);
        for (let i = 0; i < bands.length; i++) {
          expect(bands[i].to).toBeGreaterThan(bands[i].from);
          if (i > 0) expect(bands[i].from).toBeCloseTo(bands[i - 1].to, 6);
        }
      }),
    );
  });

  it("are the same for the same token, and keep their order while the stone grows", () => {
    const a = stoneBands(groundRadii({ core: 46, calm: 232, edge: [326, 326] }), 7);
    const b = stoneBands(groundRadii({ core: 46, calm: 232, edge: [326, 349] }), 7);
    expect(stoneBands(groundRadii({ core: 46, calm: 232, edge: [326, 326] }), 7)).toEqual(a);
    expect(b.map((x) => x.colour)).toEqual(a.map((x) => x.colour));
  });

  it("keep the inside dark enough for the lines and names that are drawn on it", async () => {
    await fc.assert(
      fc.property(fc.integer(), (seed) => {
        const g = groundRadii({ core: 46, calm: 232, edge: [326, 326] });
        const dark = stoneBands(g, seed).filter((b) => b.to <= g.calm || (b.from >= g.track![0] && b.to <= g.track![1]));
        expect(dark.length).toBeGreaterThan(4);
        for (const b of dark) {
          expect(contrast(STONE.label, b.colour), b.colour).toBeGreaterThanOrEqual(7);
          for (const line of [STONE.buy, STONE.sell, STONE.line, STONE.burn]) expect(contrast(line, b.colour), `${line} on ${b.colour}`).toBeGreaterThanOrEqual(3);
        }
      }),
    );
  });

  it("become a ramp whose ends are the first and the last band", () => {
    const g = groundRadii({ core: 46, calm: 232, edge: [326, 326] });
    const bands = stoneBands(g, 3);
    const ramp = rampOf(bands, g.rim, 512);
    expect(ramp).toHaveLength(512 * 4);
    expect([...ramp.slice(-4)]).toEqual([...hex(bands[bands.length - 1].colour), 255]);
    expect(bandColourAt(bands, g.core + 0.01)).toBe(bands[0].colour);
    expect(bandColourAt(bands, g.rim + 50)).toBe(bands[bands.length - 1].colour);
  });
});

describe("where a point lies on the stone", () => {
  it("undoes the outline, so a place on a band has the band's radius in every direction", async () => {
    await fc.assert(
      fc.property(fc.integer(), fc.double({ min: 0, max: Math.PI * 2, noNaN: true }), fc.integer({ min: 10, max: 500 }), (seed, theta, radius) => {
        const shape = stoneShape(seed);
        const r = radius * bandRadius(shape, 1, theta);
        expect(stonePlace(shape, Math.cos(theta) * r, Math.sin(theta) * r)).toBeCloseTo(radius, 5);
      }),
    );
  });

  it("reaches as far as its outline does", () => {
    const shape = stoneShape(5);
    const reach = groundReach(shape, 300);
    for (let i = 0; i < 360; i++) expect(300 * bandRadius(shape, 1, (i / 180) * Math.PI)).toBeLessThanOrEqual(reach + 0.2);
    expect(reach).toBeLessThan(300 * 1.2);
  });
});

describe("the colours around the stone", () => {
  it("can be read on the ground it lies on", () => {
    for (const c of [GROUND.ink, GROUND.soft, GROUND.buy, GROUND.sell]) expect(contrast(c, GROUND.plate), c).toBeGreaterThanOrEqual(4.5);
    for (const c of [STONE.label, STONE.soft]) expect(contrast(c, STONE.plate), c).toBeGreaterThanOrEqual(4.5);
  });
});
