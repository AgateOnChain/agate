import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { product } from "@/lib/solana/ranges";
import { endOf, fallText, ladderOf, market, reserve, sell, standing, stepsOf, thinned, together, type Ladder, type PoolPart } from "@/lib/token/pressure";
import sales from "./fixtures/pools/sales.json";

const big = (min: bigint, max: bigint) => fc.bigInt({ min, max });
const two = fc.record({ base: big(BigInt(1_000_000), BigInt(10) ** BigInt(18)), quote: big(BigInt(1_000_000), BigInt(10) ** BigInt(15)) });
const pools = two.map(({ base, quote }) => product(base, quote, quote));
const amount = big(BigInt(1), BigInt(10) ** BigInt(18));
const pool = (base: number, quote: number, payable = quote): Ladder => product(BigInt(base), BigInt(quote), BigInt(payable));
/** Equal up to one part in a million and a few crumbs. */
const near = (a: bigint, b: bigint) => {
  expect(Math.abs(Number(a - b))).toBeLessThanOrEqual(Number(b) / 1e6 + 3);
};

describe("a sale into a pool", () => {
  it("gives what real sales were paid, up to the fee the pool keeps", () => {
    expect(new Set(sales.map((s) => s.venue)).size).toBe(4);
    for (const s of sales) {
      const { paid } = sell(product(BigInt(s.base), BigInt(s.quote), BigInt(s.quote)), BigInt(s.sold));
      const part = Number(s.paid) / Number(paid);
      expect(part, s.signature).toBeLessThanOrEqual(1.0001);
      expect(part, s.signature).toBeGreaterThan(0.98);
    }
  });

  it("leaves a quarter of the price when as much is sold as the pool holds", () => {
    const sale = sell(pool(1_000_000_000, 400_000), BigInt(1_000_000_000));
    near(sale.paid, BigInt(200_000));
    near(sale.paper, BigInt(400_000));
    expect(sale.left / 250_000).toBeCloseTo(1, 4);
    expect(sale.drained).toBe(false);
  });

  it("changes nothing when nobody sells or the pool is empty", () => {
    for (const s of [sell(pool(1000, 1000), BigInt(0)), sell(pool(0, 1000), BigInt(5)), sell(pool(1000, 0), BigInt(5))]) expect(s).toMatchObject({ paid: BigInt(0), left: 1_000_000 });
  });

  it("never pays more than the pool holds, also when it counts with more", () => {
    const sale = sell(pool(1_000_000, 1_000_000, 300_000), BigInt(1_000_000));
    near(sale.paid, BigInt(300_000));
    expect(sale).toMatchObject({ drained: true, left: 0, after: [] });
    expect(sell(sale.after, BigInt(1000)).paid).toBe(BigInt(0));
  });

  it("follows the rule of two sides for any pool and amount", () => {
    fc.assert(
      fc.property(two, amount, ({ base, quote }, a) => {
        const s = sell(product(base, quote, quote), a);
        near(s.paid, (quote * a) / (base + a));
        expect(s.paid <= s.paper && s.paid <= quote).toBe(true);
        expect(s.left).toBeGreaterThanOrEqual(0);
        expect(s.left).toBeLessThanOrEqual(1_000_000);
      }),
    );
  });

  it("pays two sellers together the same in one sale or in two", () => {
    fc.assert(
      fc.property(pools, amount, amount, (p, a, b) => {
        const one = sell(p, a);
        near(one.paid + sell(one.after, b).paid, sell(p, a + b).paid);
      }),
    );
  });

  it("walks over a gap where nobody buys, down to the next range", () => {
    const [whole] = pool(1_000_000_000, 1_000_000_000);
    const split = (at: bigint, skip: bigint): Ladder => [
      { ...whole, to: at },
      { ...whole, from: at - skip },
    ];
    const at = (whole.from * BigInt(9)) / BigInt(10);
    const all = sell([whole], BigInt(500_000_000));
    near(sell(split(at, BigInt(0)), BigInt(500_000_000)).paid, all.paid);
    const gap = sell(split(at, at / BigInt(5)), BigInt(500_000_000));
    expect(gap.paid < all.paid && gap.left < all.left).toBe(true);
  });
});

describe("several pools together", () => {
  it("is the same as one pool when a pool is cut in two", () => {
    fc.assert(
      fc.property(two, amount, ({ base, quote }, a) => {
        const half = product(base, quote, quote);
        near(sell(together([half, half]), a * BigInt(2)).paid, sell(half, a).paid * BigInt(2));
      }),
    );
  });

  it("never pays less than any split of the sale by hand", () => {
    fc.assert(
      fc.property(pools, pools, amount, fc.integer({ min: 0, max: 100 }), (p, q, a, percent) => {
        const first = (a * BigInt(percent)) / BigInt(100);
        const best = sell(together([p, q]), a).paid;
        const split = sell(p, first).paid + sell(q, a - first).paid;
        expect(Number(split - best)).toBeLessThanOrEqual(Number(best) / 1e6 + 3);
      }),
    );
  });

  it("keeps what the pools can pay out", () => {
    fc.assert(fc.property(pools, pools, (p, q) => near(reserve(together([p, q])), reserve(p) + reserve(q))));
  });

  it("pays the same in total when a long ladder is thinned out", () => {
    const [whole] = pool(1_000_000_000, 1_000_000_000);
    const n = 1000;
    const edge = (i: number) => (whole.from * BigInt(n * 2 - i)) / BigInt(n * 2);
    const long: Ladder = Array.from({ length: n }, (_, i) => ({ liquidity: whole.liquidity * BigInt(1 + (i % 3)), from: edge(i), to: edge(i + 1) }));
    const short = thinned(long, 100);
    expect(short.length).toBe(100);
    near(reserve(short), reserve(long));
    for (const a of [1_000_000, 300_000_000, 900_000_000]) expect(Number(sell(short, BigInt(a)).paid) / Number(sell(long, BigInt(a)).paid)).toBeCloseTo(1, 2);
    expect(thinned(short, 100)).toBe(short);
  });
});

describe("the pools of a token as one market", () => {
  const SOL = "So11111111111111111111111111111111111111112";
  const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const part = (name: string, ladder: Ladder, quoteMint: string, more: Partial<PoolPart> = {}) => ({ name, holder: name, curve: false, held: "1000000000", quoteMint, steps: stepsOf(ladder), cut: false, ...more });
  // One SOL costs 100 USDC: 0.1 base units of USDC for one of SOL.
  const solRoot = BigInt(Math.round(Math.sqrt(0.1) * 2 ** 64));
  const inSol = part("sol", pool(1_000_000_000, 5_000_000_000), SOL);
  const inUsdc = part("usdc", pool(1_000_000_000, 500_000_000), USDC);

  it("counts a pool in USDC beside one in SOL at the price of SOL", () => {
    const m = market([inSol, inUsdc], solRoot)!;
    expect(m.main.name).toBe("sol");
    expect(m.paying.map((p) => p.name)).toEqual(["sol", "usdc"]);
    expect(Number(sell(m.ladder, BigInt(2_000_000_000)).paid) / 5_000_000_000).toBeCloseTo(1, 4);
  });

  it("leaves out a pool whose unit has no price", () => {
    expect(market([inSol, inUsdc], null)!.pools.map((p) => p.name)).toEqual(["sol"]);
    expect(market([inSol, part("odd", pool(1_000_000_000, 5_000_000_000), "odd")], solRoot)!.pools.map((p) => p.name)).toEqual(["sol"]);
  });

  it("takes today's price from the pool that pays the most, not from a tiny one with a higher price", () => {
    const dust = part("dust", pool(1_000, 1_000_000), SOL);
    const m = market([dust, inSol], null)!;
    expect(m.main.name).toBe("sol");
    expect(m.ladder[0].from).toBe(ladderOf(inSol.steps)[0].from);
    expect(m.paying.map((p) => p.name)).toEqual(["sol"]);
  });

  it("counts only the curve while there is one", () => {
    expect(market([inSol, { ...inUsdc, curve: true }], solRoot)!.pools.map((p) => p.name)).toEqual(["usdc"]);
  });

  it("is nothing without a pool that pays", () => {
    expect(market([], solRoot)).toBeNull();
    expect(market([part("empty", [], SOL)], solRoot)).toBeNull();
    expect(market([part("empty", [], SOL), inSol], solRoot)!.main.name).toBe("sol");
  });

  it("says where the price stands at the end of what was read", () => {
    const [whole] = pool(1_000_000_000, 1_000_000_000);
    expect(endOf([{ ...whole, to: whole.from / BigInt(2) }])).toBe(250_000);
    expect(endOf([])).toBe(0);
  });
});

describe("how far a price falls, as text", () => {
  it("is cut and never rounded up", () => {
    expect([1_000_000, 999_900, 995_500, 900_001, 320_001, 1, 0].map(fallText)).toEqual(["0%", "under 0.1%", "0.4%", "9.9%", "67%", "99%", "100%"]);
  });
});

describe("whether the pools are the ones that count", () => {
  const ours = { held: BigInt(100), holder: "pool", curve: false };
  const exchange = (owner: string) => owner !== "wallet";
  const g = (owner: string, amount: number) => ({ owner, amount: BigInt(amount) });

  it("is certain when they are among the largest accounts and no other pools hold more", () => {
    expect(standing([ours], [g("pool", 100), g("wallet", 90), g("other", 40)], exchange)).toEqual({ others: BigInt(40), main: true });
    expect(standing([ours], [g("other", 140), g("pool", 100), g("wallet", 90)], exchange).main).toBe(false);
  });

  it("counts several pools together", () => {
    const second = { held: BigInt(60), holder: "second", curve: false };
    expect(standing([ours, second], [g("other", 140), g("pool", 100), g("wallet", 90), g("second", 60)], exchange)).toEqual({ others: BigInt(140), main: true });
  });

  it("is not certain when every pool is smaller than every account in the list", () => {
    expect(standing([ours], [g("wallet", 900), g("wallet", 800)], exchange).main).toBe(false);
    expect(standing([ours], [], exchange).main).toBe(false);
  });

  it("counts what an address holds for other pools of the same program", () => {
    expect(standing([ours], [g("pool", 350), g("wallet", 20)], exchange)).toEqual({ others: BigInt(250), main: false });
    expect(standing([ours, { ...ours, held: BigInt(250) }], [g("pool", 350), g("wallet", 20)], exchange)).toEqual({ others: BigInt(0), main: true });
  });

  it("needs no proof while the token is still sold from its curve", () => {
    expect(standing([{ ...ours, curve: true }], [g("wallet", 900)], exchange).main).toBe(true);
  });
});
