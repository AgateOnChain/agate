import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkSupply, EXAMPLE_SUPPLY, exampleSteps, readSupply, type SupplyState } from "@/lib/supply/model";

const big = (n: number | string) => BigInt(n);

describe("supply accounting", () => {
  it("reads the example with the right denominators", () => {
    const r = readSupply(EXAMPLE_SUPPLY);
    expect(r.total).toBe(big("996000000"));
    expect(r.burned).toBe(big("4000000"));
    expect(r.locked).toBe(big("3000000"));
    expect(r.treasury).toBe(big("3000000"));
    expect(r.float).toBe(big("990000000"));
    expect(r.shares.boughtBackOfCreated).toBe("1.0000");
    expect(r.shares.burnedOfCreated).toBe("0.4000");
    expect(r.shares.burnedOfBoughtBack).toBe("40.0000");
    // Locked and treasury tokens are measured against the supply that is left, not the supply at creation.
    expect(r.shares.lockedOfTotal).toBe("0.3012");
    expect(r.shares.treasuryOfTotal).toBe("0.3012");
    expect(r.shares.floatOfTotal).toBe("99.3975");
    expect(r.movable).toBe(big("993000000"));
    expect(r.shares.movableOfTotal).toBe("99.6987");
  });

  it("walks the example one event at a time", () => {
    const [created, bought, burned, locked] = exampleSteps().map((s) => readSupply(s));
    expect(created.float).toBe(big("1000000000"));
    expect(bought.treasury).toBe(big("10000000"));
    expect(bought.float).toBe(big("990000000"));
    expect(bought.shares.floatOfTotal).toBe("99.0000");
    // A burn lowers the total supply, so the same float becomes a larger share of it.
    expect(burned.total).toBe(big("996000000"));
    expect(burned.float).toBe(big("990000000"));
    expect(burned.shares.floatOfTotal).toBe("99.3975");
    // A lock moves tokens out of the treasury's free holdings and leaves the total alone.
    expect(locked.total).toBe(burned.total);
    expect(locked.float).toBe(burned.float);
    expect(locked.treasury).toBe(big("3000000"));
  });

  it("rejects states that cannot exist", () => {
    expect(checkSupply({ created: big(100), boughtBack: big(101), burned: big(0), locked: big(0) })).toBe("bought-back-exceeds-created");
    expect(checkSupply({ created: big(100), boughtBack: big(10), burned: big(6), locked: big(5) })).toBe("used-exceeds-bought-back");
    expect(checkSupply({ created: big(100), boughtBack: big(10), burned: big(-1), locked: big(0) })).toBe("negative");
    expect(() => readSupply({ created: big(100), boughtBack: big(10), burned: big(6), locked: big(5) })).toThrow(RangeError);
  });

  it("reports no share when there is nothing to measure against", () => {
    const r = readSupply({ created: big(0), boughtBack: big(0), burned: big(0), locked: big(0) });
    expect(r.shares.floatOfTotal).toBeNull();
    expect(r.shares.burnedOfBoughtBack).toBeNull();
    // Everything burned: the total is zero, so shares of it do not exist.
    const gone = readSupply({ created: big(5), boughtBack: big(5), burned: big(5), locked: big(0) });
    expect(gone.total).toBe(big(0));
    expect(gone.shares.lockedOfTotal).toBeNull();
    expect(gone.shares.burnedOfCreated).toBe("100.0000");
  });

  const state: fc.Arbitrary<SupplyState> = fc
    .bigInt({ min: big(0), max: big("18446744073709551615") })
    .chain((created) => fc.tuple(fc.constant(created), fc.bigInt({ min: big(0), max: created })))
    .chain(([created, boughtBack]) => fc.tuple(fc.constant(created), fc.constant(boughtBack), fc.bigInt({ min: big(0), max: boughtBack })))
    .chain(([created, boughtBack, burned]) =>
      fc.record({ created: fc.constant(created), boughtBack: fc.constant(boughtBack), burned: fc.constant(burned), locked: fc.bigInt({ min: big(0), max: boughtBack - burned }) }),
    );

  it("never loses or invents a token", async () => {
    await fc.assert(
      fc.property(state, (s) => {
        const r = readSupply(s);
        // Everything created is either burned or part of the total.
        expect(r.total + r.burned).toBe(s.created);
        // The total is the float, the locked tokens and the treasury's free tokens, and nothing else.
        expect(r.float + r.locked + r.treasury).toBe(r.total);
        // What was bought back is fully accounted for.
        expect(r.burned + r.locked + r.treasury).toBe(s.boughtBack);
        expect(r.float >= big(0) && r.treasury >= big(0)).toBe(true);
        // What can move is the total without the lock, and it is held by the treasury or by everyone else.
        expect(r.movable).toBe(r.total - r.locked);
        expect(r.float + r.treasury).toBe(r.movable);
      }),
    );
  });

  it("leaves the float untouched by burning or locking what the treasury bought", async () => {
    await fc.assert(
      fc.property(state, (s) => {
        const before = readSupply({ ...s, burned: big(0), locked: big(0) });
        const after = readSupply(s);
        expect(after.float).toBe(before.float);
        expect(after.float).toBe(s.created - s.boughtBack);
      }),
    );
  });
});
