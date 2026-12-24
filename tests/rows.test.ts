import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { spreadRows } from "@/lib/graph/rows";

const rowsOf = fc.array(fc.record({ at: fc.integer({ min: -500, max: 500 }), room: fc.integer({ min: 8, max: 40 }) }), { maxLength: 20 });

describe("spreadRows", () => {
  it("leaves rows alone that have room", () => {
    expect(spreadRows([{ at: 0, room: 20 }, { at: 30, room: 20 }, { at: -40, room: 20 }])).toEqual([0, 30, -40]);
  });

  it("moves two rows apart by the same amount", () => {
    expect(spreadRows([{ at: 10, room: 20 }, { at: 14, room: 20 }])).toEqual([2, 22]);
  });

  it("moves only the rows that are in each other's way", () => {
    expect(spreadRows([{ at: 0, room: 20 }, { at: 0, room: 20 }, { at: 200, room: 20 }])).toEqual([-10, 10, 200]);
  });

  it("never lets two rows overlap, and keeps their order", async () => {
    await fc.assert(
      fc.property(rowsOf, (rows) => {
        const out = spreadRows(rows);
        const order = rows.map((_, i) => i).sort((a, b) => out[a] - out[b]);
        for (let k = 1; k < order.length; k++) {
          const [a, b] = [order[k - 1], order[k]];
          expect(out[b] - out[a]).toBeGreaterThanOrEqual((rows[a].room + rows[b].room) / 2 - 1e-6);
          expect(rows[a].at).toBeLessThanOrEqual(rows[b].at);
        }
      }),
    );
  });

  it("keeps the rows where they are on average", async () => {
    await fc.assert(
      fc.property(rowsOf, (rows) => {
        const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
        expect(sum(spreadRows(rows))).toBeCloseTo(sum(rows.map((r) => r.at)), 5);
      }),
    );
  });
});
