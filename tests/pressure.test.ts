import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fallText, sell, standing, type Sides } from "@/lib/token/pressure";
import sales from "./fixtures/pools/sales.json";

const big = (min: bigint, max: bigint) => fc.bigInt({ min, max });
const pools = fc.record({ base: big(BigInt(1_000), BigInt(10) ** BigInt(18)), quote: big(BigInt(1_000), BigInt(10) ** BigInt(15)) }).map(({ base, quote }): Sides => ({ base, quote, payable: quote }));
const amount = big(BigInt(1), BigInt(10) ** BigInt(18));
const pool = (base: number, quote: number, payable = quote): Sides => ({ base: BigInt(base), quote: BigInt(quote), payable: BigInt(payable) });

describe("a sale into a pool", () => {
  it("gives what real sales were paid, up to the fee the pool keeps", () => {
    expect(new Set(sales.map((s) => s.venue)).size).toBe(4);
    for (const s of sales) {
      const { paid } = sell({ base: BigInt(s.base), quote: BigInt(s.quote), payable: BigInt(s.quote) }, BigInt(s.sold));
      const part = Number(s.paid) / Number(paid);
      expect(part, s.signature).toBeLessThanOrEqual(1.0001);
      expect(part, s.signature).toBeGreaterThan(0.98);
    }
  });

  it("leaves a quarter of the price when as much is sold as the pool holds", () => {
    const sale = sell(pool(1_000_000, 400), BigInt(1_000_000));
    expect(sale).toMatchObject({ paid: BigInt(200), paper: BigInt(400), left: 250_000, drained: false });
  });

  it("changes nothing when nobody sells or the pool is empty", () => {
    for (const s of [sell(pool(1000, 1000), BigInt(0)), sell(pool(0, 1000), BigInt(5)), sell(pool(1000, 0), BigInt(5))]) expect(s).toMatchObject({ paid: BigInt(0), left: 1_000_000 });
  });

  it("never pays more than the pool holds, also when it counts with more", () => {
    const sale = sell(pool(1000, 1000, 300), BigInt(1000));
    expect(sale).toMatchObject({ paid: BigInt(300), drained: true });
    expect(sale.after.payable).toBe(BigInt(0));
    expect(sell(sale.after, BigInt(1000)).paid).toBe(BigInt(0));
  });

  it("never pays more than today's price, and never leaves a higher one", () => {
    fc.assert(
      fc.property(pools, amount, (p, a) => {
        const s = sell(p, a);
        expect(s.paid <= s.paper && s.paid <= p.payable).toBe(true);
        expect(s.left).toBeGreaterThanOrEqual(0);
        expect(s.left).toBeLessThanOrEqual(1_000_001);
      }),
    );
  });

  it("pays two sellers together the same in one sale or in two, up to the crumbs", () => {
    fc.assert(
      fc.property(pools, amount, amount, (p, a, b) => {
        const both = sell(p, a + b).paid;
        const one = sell(p, a);
        const gap = both - (one.paid + sell(one.after, b).paid);
        expect(gap >= BigInt(-1) && gap <= BigInt(1)).toBe(true);
      }),
    );
  });
});

describe("how far a price falls, as text", () => {
  it("is cut and never rounded up", () => {
    expect([1_000_000, 999_900, 995_500, 900_001, 320_001, 1, 0].map(fallText)).toEqual(["0%", "under 0.1%", "0.4%", "9.9%", "67%", "99%", "100%"]);
  });
});

describe("whether the pool is the one that counts", () => {
  const ours = { base: BigInt(100), holder: "pool", curve: false };
  const exchange = (owner: string) => owner !== "wallet";
  const g = (owner: string, amount: number) => ({ owner, amount: BigInt(amount) });

  it("is certain when it is among the largest accounts and no other pool holds more", () => {
    expect(standing(ours, [g("pool", 100), g("wallet", 90), g("other", 40)], exchange)).toEqual({ others: BigInt(40), main: true });
    expect(standing(ours, [g("other", 140), g("pool", 100), g("wallet", 90)], exchange).main).toBe(false);
  });

  it("is not certain when the pool is smaller than every account in the list", () => {
    expect(standing(ours, [g("wallet", 900), g("wallet", 800)], exchange).main).toBe(false);
    expect(standing(ours, [], exchange).main).toBe(false);
  });

  it("counts what an address holds for other pools of the same program", () => {
    expect(standing(ours, [g("pool", 350), g("wallet", 20)], exchange)).toEqual({ others: BigInt(250), main: false });
  });

  it("needs no proof while the token is still sold from its curve", () => {
    expect(standing({ ...ours, curve: true }, [g("wallet", 900)], exchange).main).toBe(true);
  });
});
