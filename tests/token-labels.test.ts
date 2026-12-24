import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { crosses, CROWDED_FROM, farSide, firstFit, isCrowded, labelChoices, labelSpot, meet, rayChoices, raySpot, settle } from "@/lib/token/labels";

const VIEW = 900;

describe("where a label of the token map may stand", () => {
  it("prefers the far side of its address, seen from the token", () => {
    // Left or right of the token: beside the address. Over or under it: above or below.
    expect(labelChoices(0.9, { twoLines: true })[0]).toEqual({ side: true, lines: 2 });
    expect(labelChoices(-0.5, { twoLines: true })[0]).toEqual({ side: true, lines: 2 });
    expect(labelChoices(0.1, { twoLines: true })[0]).toEqual({ side: false, lines: 2 });
    expect(labelChoices(-0.39, { twoLines: false })[0]).toEqual({ side: false, lines: 1 });
  });

  it("moves to the other far side before it gives up its second line", () => {
    expect(labelChoices(0.9, { twoLines: true }).slice(0, 4)).toEqual([
      { side: true, lines: 2 },
      { side: false, lines: 2 },
      { side: true, lines: 1 },
      { side: false, lines: 1 },
    ]);
    expect(labelChoices(0, { twoLines: true }).slice(0, 4)).toEqual([
      { side: false, lines: 2 },
      { side: true, lines: 2 },
      { side: false, lines: 1 },
      { side: true, lines: 1 },
    ]);
  });

  it("stands between its address and the token only when nothing on the far side is free", () => {
    // The last places on every list, after the far side was tried with one line too.
    expect(labelChoices(0.9, { twoLines: true }).slice(4)).toEqual([
      { side: false, lines: 2, near: true },
      { side: false, lines: 1, near: true },
    ]);
    expect(labelChoices(0, { twoLines: true }).slice(4)).toEqual([
      { side: false, lines: 2, near: true },
      { side: false, lines: 1, near: true },
    ]);
    expect(labelChoices(-0.7, { twoLines: false }).slice(2)).toEqual([{ side: false, lines: 1, near: true }]);
    for (const list of [labelChoices(0.9, { twoLines: true }), labelChoices(0.1, { twoLines: false })]) {
      const firstNear = list.findIndex((c) => c.near);
      expect(list.slice(0, firstNear).some((c) => c.near)).toBe(false);
      expect(list.slice(firstNear).every((c) => c.near && !c.side)).toBe(true);
    }
    // There it is set on the other side of the address: above one that stands under the token.
    const ask = { x: 500, y: 300, ux: 0.5, uy: 0.86, gap: 14, width: 90, viewWidth: VIEW };
    const far = labelSpot(ask, { side: false, lines: 1 });
    const near = labelSpot(ask, { side: false, lines: 1, near: true });
    expect(far.box.y0).toBeGreaterThan(300);
    expect(near.box.y1).toBeLessThan(300);
    expect(300 - near.box.y1).toBe(far.box.y0 - 300);
  });

  it("leaves the inside of a crowded map to the lines", () => {
    // With many addresses the lines between them fill the stone. A name set there would be one more thing in the way.
    expect(labelChoices(0.9, { twoLines: true, crowded: true })).toEqual([
      { side: true, lines: 2 },
      { side: false, lines: 2 },
      { side: true, lines: 1 },
      { side: false, lines: 1 },
    ]);
    expect(labelChoices(0.1, { twoLines: false, crowded: true })).toEqual([
      { side: false, lines: 1 },
      { side: true, lines: 1 },
    ]);
    expect(isCrowded(CROWDED_FROM - 1)).toBe(false);
    expect(isCrowded(CROWDED_FROM)).toBe(true);
    expect(isCrowded(400)).toBe(true);
    // A handful of addresses is never a crowd, and the largest real maps always are.
    expect(CROWDED_FROM).toBeGreaterThan(16);
    expect(CROWDED_FROM).toBeLessThanOrEqual(40);
  });

  it("has three places for a label of one line, and one for the label the reader points at", () => {
    expect(labelChoices(0.9, { twoLines: false })).toEqual([
      { side: true, lines: 1 },
      { side: false, lines: 1 },
      { side: false, lines: 1, near: true },
    ]);
    // An emphasised label is drawn on a plate over whatever is there. It must not jump while the pointer rests on it.
    expect(labelChoices(0.9, { twoLines: true, fixed: true })).toEqual([{ side: true, lines: 2 }]);
    expect(labelChoices(0.2, { twoLines: false, fixed: true })).toEqual([{ side: false, lines: 1 }]);
    expect(labelChoices(0.2, { twoLines: false, fixed: true, crowded: true })).toEqual([{ side: false, lines: 1 }]);
  });

  it("keeps the share of a large holder on the dark inside of the stone, where it reads best", () => {
    expect(labelChoices(0.9, { twoLines: false, holder: true, crowded: true })).toEqual([
      { side: true, lines: 1, near: true },
      { side: false, lines: 1, near: true },
      { side: true, lines: 1 },
      { side: false, lines: 1 },
    ]);
    // With room for the address too, both lines are tried everywhere before the address is given up.
    expect(labelChoices(0.9, { twoLines: true, holder: true }).map((c) => c.lines)).toEqual([2, 2, 2, 2, 1, 1, 1, 1]);
    // Over and under the token its neighbours stand left and right of it. There a share can move one line farther out.
    expect(labelChoices(0.1, { twoLines: false, holder: true }).slice(-3)).toEqual([
      { side: false, lines: 1, near: true, out: 1 },
      { side: false, lines: 1, out: 1 },
      { side: false, lines: 1, near: true, out: 2 },
    ]);
    // Beside the token they stand above and below it, and a share a line farther would look like theirs.
    expect(labelChoices(0.9, { twoLines: false, holder: true }).some((c) => c.out)).toBe(false);
    // The one the reader points at stands where every other one does.
    expect(labelChoices(0.9, { twoLines: true, holder: true, fixed: true })).toEqual([{ side: true, lines: 2 }]);
  });

  it("sends every other share under the token to the far side, starting with the one straight under it", () => {
    const row = [-0.6, -0.4, -0.2, 0.01, 0.2, 0.4, 0.6].map((ux, i) => ({ id: String(i), ux, uy: Math.sqrt(1 - ux * ux), distance: 200 }));
    expect([...farSide(row)].sort()).toEqual(["1", "3", "5"]);
    // The order they are handed over in does not matter, and those beside the token keep their share inside.
    const beside = { id: "side", ux: 0.95, uy: 0.31, distance: 200 };
    expect([...farSide([...row, beside].reverse())].sort()).toEqual(["1", "3", "5"]);
    expect(labelChoices(0.1, { twoLines: false, holder: true, far: true }).slice(0, 2)).toEqual([
      { side: false, lines: 1 },
      { side: true, lines: 1 },
    ]);
    expect(farSide([]).size).toBe(0);
  });

  it("keeps the shares of an inner row inside and sets those of an outer row outside", () => {
    const row = [-0.5, -0.3, -0.1, 0.1, 0.3].map((ux, i) => ({ id: String(i), ux, uy: Math.sqrt(1 - ux * ux), distance: i % 2 ? 224 : 200 }));
    expect([...farSide(row)].sort()).toEqual(["1", "3"]);
  });

  it("sets a label beside its address on the side of the token when it is asked to", () => {
    const right = { x: 500, y: 300, ux: 0.95, uy: 0.1, gap: 14, width: 40, viewWidth: VIEW };
    const spot = labelSpot(right, { side: true, lines: 1, near: true });
    expect(spot).toMatchObject({ x: 486, y: 300, align: "right" });
    expect(spot.box.x1).toBeLessThan(500);
    expect(labelSpot({ ...right, ux: -0.95 }, { side: true, lines: 1, near: true })).toMatchObject({ x: 514, align: "left" });
  });

  it("takes the first place that is free", () => {
    expect(firstFit([{ free: false, whole: true }, { free: true, whole: true }, { free: true, whole: true }])).toBe(1);
    expect(firstFit([{ free: true, whole: true }])).toBe(0);
    expect(firstFit([{ free: false, whole: true }, { free: false, whole: false }])).toBe(-1);
    expect(firstFit([])).toBe(-1);
  });

  it("shortens a label only when none of its places has room for all of it", () => {
    // Beside the address the edge of the view cuts the text short, below it there is room for all of it.
    expect(firstFit([{ free: true, whole: false }, { free: true, whole: true }])).toBe(1);
    // A place that is taken does not count, whole or not.
    expect(firstFit([{ free: true, whole: false }, { free: false, whole: true }])).toBe(0);
    expect(firstFit([{ free: true, whole: false }, { free: true, whole: false }])).toBe(0);
  });

  it("would sooner be shortened on the far side than stand whole among the lines", () => {
    expect(firstFit([{ free: true, whole: false }, { free: true, whole: true, near: true }])).toBe(0);
    expect(firstFit([{ free: false, whole: true }, { free: true, whole: false }, { free: true, whole: true, near: true }])).toBe(1);
    // With nothing free on the far side it takes the inside, and there again the whole text first.
    expect(firstFit([{ free: false, whole: true }, { free: true, whole: false, near: true }, { free: true, whole: true, near: true }])).toBe(2);
    expect(firstFit([{ free: false, whole: true }, { free: true, whole: false, near: true }])).toBe(1);
    expect(firstFit([{ free: false, whole: true }, { free: false, whole: true, near: true }])).toBe(-1);
  });

  it("sets a label beside its address on the side away from the token", () => {
    const right = labelSpot({ x: 500, y: 300, ux: 0.8, uy: 0.6, gap: 14, width: 90, viewWidth: VIEW }, { side: true, lines: 2 });
    expect(right.align).toBe("left");
    expect(right.x).toBe(514);
    expect(right.y).toBe(300);
    expect(right.box.x0).toBeLessThanOrEqual(514);
    expect(right.box.x1).toBeGreaterThanOrEqual(514 + 90);
    expect(right.box.y1 - right.box.y0).toBe(30);

    const left = labelSpot({ x: 500, y: 300, ux: -0.8, uy: 0.6, gap: 14, width: 90, viewWidth: VIEW }, { side: true, lines: 1 });
    expect(left.align).toBe("right");
    expect(left.x).toBe(486);
    expect(left.box.x1).toBeGreaterThanOrEqual(486);
    expect(left.box.x0).toBeLessThanOrEqual(486 - 90);
    expect(left.box.y1 - left.box.y0).toBe(16);
  });

  it("sets a label above or below its address, away from the token", () => {
    const below = labelSpot({ x: 500, y: 300, ux: 0.1, uy: 0.99, gap: 14, width: 90, viewWidth: VIEW }, { side: false, lines: 2 });
    expect(below.align).toBe("center");
    expect(below.x).toBe(500);
    // Clear of the address by the gap, whatever the number of lines.
    expect(below.box.y0).toBeGreaterThanOrEqual(300 + 13);
    expect(below.y).toBe((below.box.y0 + below.box.y1) / 2);

    const above = labelSpot({ x: 500, y: 300, ux: 0.1, uy: -0.99, gap: 14, width: 90, viewWidth: VIEW }, { side: false, lines: 1 });
    expect(above.box.y1).toBeLessThanOrEqual(300 - 13);
  });

  it("keeps a centred label inside the view", () => {
    const atEdge = labelSpot({ x: 20, y: 300, ux: 0, uy: 1, gap: 14, width: 120, viewWidth: VIEW }, { side: false, lines: 1 });
    expect(atEdge.box.x0).toBeGreaterThanOrEqual(0);
    expect(atEdge.x).toBe(66);
    const atRight = labelSpot({ x: 890, y: 300, ux: 0, uy: 1, gap: 14, width: 120, viewWidth: VIEW }, { side: false, lines: 1 });
    expect(atRight.box.x1).toBeLessThanOrEqual(VIEW);
  });

  it("picks the side by the sign of the direction even when the address stands straight above the token", () => {
    // The alternative place of an address over the token is beside it. With no lean either way it goes right.
    expect(labelSpot({ x: 500, y: 300, ux: 0, uy: -1, gap: 14, width: 90, viewWidth: VIEW }, { side: true, lines: 1 }).align).toBe("left");
    expect(labelSpot({ x: 500, y: 300, ux: -0.01, uy: -1, gap: 14, width: 90, viewWidth: VIEW }, { side: true, lines: 1 }).align).toBe("right");
    // And the alternative of an address beside the token is below it unless it leans upwards.
    expect(labelSpot({ x: 500, y: 300, ux: 1, uy: 0, gap: 14, width: 90, viewWidth: VIEW }, { side: false, lines: 1 }).box.y0).toBeGreaterThan(300);
    expect(labelSpot({ x: 500, y: 300, ux: 1, uy: -0.01, gap: 14, width: 90, viewWidth: VIEW }, { side: false, lines: 1 }).box.y1).toBeLessThan(300);
  });
});

describe("the short line from an address to its name", () => {
  const box = { x0: 10, y0: 10, x1: 30, y1: 20 };

  it("crosses a name it runs through, along either axis or at an angle", () => {
    expect(crosses({ x: 0, y: 15 }, { x: 40, y: 15 }, box)).toBe(true);
    expect(crosses({ x: 20, y: 0 }, { x: 20, y: 40 }, box)).toBe(true);
    expect(crosses({ x: 0, y: 0 }, { x: 40, y: 30 }, box)).toBe(true);
    expect(crosses({ x: 15, y: 15 }, { x: 18, y: 16 }, box)).toBe(true);
  });

  it("does not cross one it passes or stops short of", () => {
    expect(crosses({ x: 0, y: 5 }, { x: 40, y: 5 }, box)).toBe(false);
    expect(crosses({ x: 0, y: 15 }, { x: 8, y: 15 }, box)).toBe(false);
    expect(crosses({ x: 0, y: 18 }, { x: 16, y: 40 }, box)).toBe(false);
    expect(crosses({ x: 5, y: 5 }, { x: 5, y: 5 }, box)).toBe(false);
  });
});

describe("naming everyone who has to be named", () => {
  /** Seats that each guest accepts, best first. A guest whose seats are all taken stays without one. */
  const seat = (accepts: Record<string, string[]>) => (order: string[]) => {
    const taken = new Map<string, string>();
    const missing: string[] = [];
    for (const g of order) {
      const free = accepts[g].find((x) => ![...taken.values()].includes(x));
      if (free) taken.set(g, free);
      else missing.push(g);
    }
    return { value: taken, missing };
  };

  it("keeps the first arrangement when nobody is left out", () => {
    let runs = 0;
    const place = seat({ a: ["1"], b: ["2"] });
    const found = settle(["a", "b"], (o) => (runs++, place(o)));
    expect([...found.value]).toEqual([["a", "1"], ["b", "2"]]);
    expect(found.missing).toEqual([]);
    expect(runs).toBe(1);
  });

  it("lets the one without a place choose first", () => {
    // First come, first served leaves b out: a takes the only place b accepts.
    const place = seat({ a: ["1", "2"], b: ["1"] });
    expect(place(["a", "b"]).missing).toEqual(["b"]);
    expect(settle(["a", "b"], place).value).toEqual(new Map([["b", "1"], ["a", "2"]]));
  });

  it("falls back on the arrangement that left out the fewest, and stops", () => {
    let runs = 0;
    const place = seat({ a: ["1"], b: ["1"], c: ["2"] });
    const found = settle(["a", "b", "c"], (o) => (runs++, place(o)));
    expect(found.value.size).toBe(2);
    expect(found.value.get("a")).toBe("1");
    expect(found.missing).toEqual(["b"]);
    expect(runs).toBeLessThanOrEqual(5);
  });

  it("leaves out two of little weight sooner than one that matters", () => {
    // Whoever comes first decides: with "big" in front the two small ones find nothing.
    const place = (order: string[]) => (order[0] === "big" ? { value: "big", missing: ["s1", "s2"] } : { value: "small", missing: ["big"] });
    expect(settle(["s1", "s2", "big"], place).value).toBe("small");
    expect(settle(["s1", "s2", "big"], place, (x) => (x === "big" ? 4 : 1)).value).toBe("big");
  });
});

describe("a share at the end of a line", () => {
  const ask = { x: 400, y: 300, from: 9, width: 38 };

  it("starts next to the address and grows in both directions", () => {
    const steps = rayChoices().filter((c) => c.lean === 0).map((c) => c.by);
    expect(steps.length).toBeGreaterThan(6);
    expect(steps.some((d) => d < 0)).toBe(true);
    expect(steps.some((d) => d > 0)).toBe(true);
    const lengths = steps.map(Math.abs);
    expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
  });

  it("leans to the side only after every straight line was tried", () => {
    const leans = rayChoices().map((c) => Math.abs(c.lean));
    expect(leans[0]).toBe(0);
    expect(leans).toEqual([...leans].sort((a, b) => a - b));
    // It never runs along the band, where the neighbours stand.
    expect(Math.max(...leans)).toBeLessThan(Math.PI / 3);
  });

  it("knows when two lines cross", () => {
    const l = (a: number, b: number, c: number, d: number) => ({ from: { x: a, y: b }, to: { x: c, y: d } });
    expect(meet(l(0, 0, 10, 10), l(0, 10, 10, 0))).toBe(true);
    expect(meet(l(0, 0, 4, 4), l(0, 10, 10, 0))).toBe(false);
    expect(meet(l(0, 0, 10, 0), l(0, 5, 10, 5))).toBe(false);
  });

  it("stands beyond the end of its line, on the ray from the token through the address", async () => {
    await fc.assert(
      fc.property(fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }), fc.constantFrom(...rayChoices()), (turn, choice) => {
        const { by, lean } = choice;
        const ux = Math.cos(turn + lean);
        const uy = Math.sin(turn + lean);
        const { spot, line } = raySpot({ ...ask, ux: Math.cos(turn), uy: Math.sin(turn) }, choice);
        const along = (p: { x: number; y: number }) => ((p.x - ask.x) * ux + (p.y - ask.y) * uy) * Math.sign(by);
        // The line leaves the address and is as long as asked for.
        expect(along(line.from)).toBeCloseTo(ask.from, 6);
        expect(along(line.to)).toBeCloseTo(ask.from + Math.abs(by), 6);
        // The text is centred on the same ray, and its box does not reach back over the line.
        expect((spot.x - ask.x) * uy - (spot.y - ask.y) * ux).toBeCloseTo(0, 6);
        expect(spot.align).toBe("center");
        const mid = { x: (line.from.x + line.to.x) / 2, y: (line.from.y + line.to.y) / 2 };
        const inside = mid.x > spot.box.x0 && mid.x < spot.box.x1 && mid.y > spot.box.y0 && mid.y < spot.box.y1;
        expect(inside).toBe(false);
        expect(crosses(line.from, mid, spot.box)).toBe(false);
      }),
    );
  });
});
