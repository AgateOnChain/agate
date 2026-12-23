import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseTrending } from "@/lib/market/trending";

/**
 * A made-up answer in the shape GeckoTerminal documents for the pools trending on Solana in the last hour:
 * eighteen pools of eleven invented tokens, and two pools that list wrapped SOL and USDC as their token.
 * No figure in it is real. The source's terms do not allow keeping copies of its data, so none is kept here.
 */
const sample = JSON.parse(readFileSync(fileURLToPath(new URL("./fixtures/market/trending-sample.json", import.meta.url)), "utf8")) as {
  data: Record<string, unknown>[];
  included: Record<string, unknown>[];
};

/** The first token of the made-up answer, and the pool it is ranked with. */
const AMBR = "6eGWXAd1R5BcFkmwnLrMYX4Cg9nLFYheqwts3Hf4bqQE";
const AMBR_POOL = "7pkbvQujXd9jHQ3ahutoHAyemCKfUyB2pUY8z7agCtaF";
const WSOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const MINT_A = "9Dhqtq7pJ2c1qX4XqVh3vV8R5m2wQy6Tn1Zb4Kc7LpWd";
const MINT_B = "H2bVAfK3ZaXH4yZ15JMc1JNPHJhMc3cHgpnd9w7Hpa29";
const POOL_A = "FVeC346DpqD6GRcTJfHX2E8hqfAxTpAmMZjEW78pGvKz";

/** One pool and its token in the shape of the source's answer. */
function page(pools: { mint?: string; pool?: string; attrs?: Record<string, unknown>; token?: Record<string, unknown> | null; dex?: unknown }[]) {
  const data = pools.map((p, i) => ({
    id: "solana_" + (p.pool ?? POOL_A),
    type: "pool",
    attributes: {
      address: p.pool ?? POOL_A,
      name: "AAA / SOL",
      base_token_price_usd: "1.5",
      pool_created_at: "2026-12-22T12:06:05Z",
      fdv_usd: "1000",
      price_change_percentage: { h1: "2.5" },
      transactions: { h1: { buys: 10 + i, sells: 5, buyers: 7, sellers: 3 } },
      volume_usd: { h1: "250.75" },
      reserve_in_usd: "9000",
      ...p.attrs,
    },
    relationships: { base_token: { data: { id: "solana_" + (p.mint ?? MINT_A), type: "token" } }, dex: { data: { id: p.dex === undefined ? "pumpswap" : p.dex, type: "dex" } } },
  }));
  const included = pools
    .filter((p) => p.token !== null)
    .map((p) => ({ id: "solana_" + (p.mint ?? MINT_A), type: "token", attributes: { address: p.mint ?? MINT_A, name: "Token A", symbol: "AAA", decimals: 6, ...p.token } }));
  return { data, included };
}

describe("parseTrending on a whole answer", () => {
  const tokens = parseTrending([sample]);

  it("lists each token once, in the order of its best-ranked pool", () => {
    expect(tokens.map((t) => t.symbol)).toEqual(["AMBR", "BRYL", "CORL", "DOLO", "ELBA", "FLNT", "GARN", "HELI", "IOLT", "JASP"]);
    expect(tokens.map((t) => t.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(new Set(tokens.map((t) => t.mint)).size).toBe(10);
  });

  it("takes a token's figures from its best-ranked pool, and names that pool", () => {
    const amber = tokens[0];
    expect(amber.mint).toBe(AMBR);
    expect(amber.name).toBe("Amber Test");
    expect(amber.pool).toEqual({ address: AMBR_POOL, pair: "AMBR / SOL", dex: "Orca", createdAt: Date.UTC(2026, 2, 14, 9, 26, 53) / 1000 });
    expect(amber.priceUsd).toBe(12.5);
    expect(amber.change1h).toBe(-1.25);
    expect(amber.volume1hUsd).toBe(48000.5);
    expect(amber.buyers1h).toBe(320);
    expect(amber.sellers1h).toBe(280);
    expect(amber.liquidityUsd).toBe(910000.25);
    expect(amber.fdvUsd).toBe(12500000);
    // A pool that reports no price leaves the price empty and keeps its other figures.
    expect(tokens[4]).toMatchObject({ symbol: "ELBA", priceUsd: null, change1h: 310.5, volume1hUsd: 18250 });
    // An exchange the parser has no name for is passed on by its id.
    expect(tokens[5].pool.dex).toBe("test-exchange");
  });

  it("says how many pools of a token are in the list", () => {
    const baseOf = (pool: Record<string, unknown>) => (pool as { relationships: { base_token: { data: { id: string } } } }).relationships.base_token.data.id;
    expect(tokens[0].pools).toBe(sample.data.filter((p) => baseOf(p) === "solana_" + AMBR).length);
    expect(tokens[0].pools).toBe(5);
    expect(tokens[1].pools).toBe(2);
    expect(tokens[4].pools).toBe(1);
  });

  it("stops at the limit", () => {
    expect(parseTrending([sample], 3).map((t) => t.symbol)).toEqual(["AMBR", "BRYL", "CORL"]);
    expect(parseTrending([sample], 0)).toEqual([]);
    // The answer holds an eleventh token, which only a longer list shows. Wrapped SOL and USDC appear in neither.
    expect(parseTrending([sample], 20).map((t) => t.symbol)).toEqual([...tokens.map((t) => t.symbol), "KYAN"]);
  });

  it("goes on with the next page until the list is full, and keeps one rank order across pages", () => {
    const first = { data: sample.data.slice(0, 3), included: sample.included };
    const second = { data: sample.data.slice(3), included: sample.included };
    expect(parseTrending([first, second])).toEqual(tokens);
  });
});

describe("parseTrending", () => {
  it("leaves out wrapped SOL and the large stablecoins: they are what tokens are priced in", () => {
    const body = page([{ mint: WSOL, token: { symbol: "SOL", name: "Wrapped SOL" } }, { mint: USDC, pool: MINT_B, token: { symbol: "USDC", name: "USD Coin" } }, { mint: MINT_A, pool: MINT_A }]);
    expect(parseTrending([body]).map((t) => t.mint)).toEqual([MINT_A]);
  });

  it("skips a pool whose token is missing from the answer or whose mint is not an address", () => {
    expect(parseTrending([page([{ token: null }])])).toEqual([]);
    expect(parseTrending([page([{ mint: "not-an-address" }])])).toEqual([]);
    expect(parseTrending([page([{ pool: "<script>" }])])).toEqual([]);
  });

  it("keeps a figure empty when it is missing or not a number, instead of showing a zero", () => {
    const [t] = parseTrending([
      page([{ attrs: { base_token_price_usd: null, fdv_usd: "n/a", volume_usd: {}, price_change_percentage: { h1: "abc" }, reserve_in_usd: "-5", transactions: { h1: { buyers: "many", sellers: -1 } }, pool_created_at: "yesterday" } }]),
    ]);
    expect(t).toMatchObject({ priceUsd: null, fdvUsd: null, volume1hUsd: null, change1h: null, liquidityUsd: null, buyers1h: null, sellers1h: null });
    expect(t.pool.createdAt).toBeNull();
  });

  it("accepts a fall in price but no negative price, volume or count", () => {
    const [t] = parseTrending([page([{ attrs: { price_change_percentage: { h1: "-99.5" }, base_token_price_usd: "-1", volume_usd: { h1: "0" } } }])]);
    expect(t.change1h).toBe(-99.5);
    expect(t.priceUsd).toBeNull();
    expect(t.volume1hUsd).toBe(0);
  });

  it("removes control characters and direction overrides from names, and cuts overlong ones", () => {
    const [t] = parseTrending([page([{ token: { name: "  Safe\u202E nioc\u0000\n\tname  ", symbol: "A\u200BB" + "x".repeat(60) } }])]);
    expect(t.name).toBe("Safe nioc name");
    expect(t.symbol.startsWith("AB")).toBe(true);
    expect(t.symbol.length).toBeLessThanOrEqual(16);
  });

  it("uses the symbol for a token without a name, and skips one without either", () => {
    expect(parseTrending([page([{ token: { name: "", symbol: "ONLY" } }])])[0].name).toBe("ONLY");
    expect(parseTrending([page([{ token: { name: " ", symbol: "" } }])])).toEqual([]);
  });

  it("names an exchange it knows and passes on the plain id of one it does not", () => {
    expect(parseTrending([page([{ dex: "raydium-clmm" }])])[0].pool.dex).toBe("Raydium CLMM");
    expect(parseTrending([page([{ dex: "some-new-dex" }])])[0].pool.dex).toBe("some-new-dex");
    expect(parseTrending([page([{ dex: "<b>x</b>" }])])[0].pool.dex).toBe("an exchange");
    expect(parseTrending([page([{ dex: 5 }])])[0].pool.dex).toBe("an exchange");
  });

  it("returns an empty list for an answer of any other shape, and never throws", async () => {
    for (const junk of [null, undefined, 5, "text", [], {}, { data: 5 }, { data: [null, 5, "x", {}] }, { data: [{ attributes: null, relationships: null }] }]) expect(parseTrending([junk])).toEqual([]);
    await fc.assert(
      fc.property(fc.array(fc.anything(), { maxLength: 3 }), (pages) => {
        expect(Array.isArray(parseTrending(pages))).toBe(true);
      }),
    );
  });

  it("stays within the limit and lists no mint twice, whatever pools it is given", async () => {
    const mints = [MINT_B, MINT_A, POOL_A, "FmfvfVh1J2bQ5vW3yT6xN8cR4kD7pL9sZ2aE5gH8jK1M"];
    await fc.assert(
      fc.property(fc.array(fc.constantFrom(...mints), { maxLength: 30 }), fc.integer({ min: 0, max: 6 }), (order, limit) => {
        const out = parseTrending([page(order.map((mint) => ({ mint })))], limit);
        expect(out.length).toBeLessThanOrEqual(limit);
        expect(new Set(out.map((t) => t.mint)).size).toBe(out.length);
        expect(out.map((t) => t.rank)).toEqual(out.map((_, i) => i + 1));
        const firstSeen = [...new Set(order)].slice(0, limit);
        expect(out.map((t) => t.mint)).toEqual(firstSeen);
        for (const t of out) expect(t.pools).toBe(order.filter((m) => m === t.mint).length);
      }),
    );
  });
});
