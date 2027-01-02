import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { NotFoundError, type RawBytes } from "@/lib/solana/fetch";
import { cpmmAddresses, DAMM_AUTHORITY, pumpSwapAddress, readPools, readShape, type PoolSides, type PoolSource } from "@/lib/solana/pools";
import { product, root, tickRoot } from "@/lib/solana/ranges";
import { DBC_AUTHORITY } from "@/lib/solana/venues";
import { ladderOf, reserve, sell } from "@/lib/token/pressure";
import recordedTrades from "./fixtures/pools/trades.json";

/** Accounts recorded from mainnet on 1 January 2027, with what the reading has to make of them. */
interface Recorded {
  mint: string;
  accounts: Record<string, { owner: string; data: string }>;
  tokens: Record<string, { symbol: string | null; decimals: number | null }>;
  expect: Partial<PoolSides> & { address: string };
  /** The two sides the pool counts with, and what it can pay out. */
  sides: { base: string; quote: string; payable: string };
}
const recorded = (name: string): Recorded => JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/pools/${name}.json`, import.meta.url)), "utf8"));
const WSOL = "So11111111111111111111111111111111111111112";

function source(r: Recorded, without: string[] = []): PoolSource & { asked: number } {
  const from: PoolSource & { asked: number } = {
    asked: 0,
    async accounts(addresses) {
      from.asked += 1;
      return Object.fromEntries(
        addresses.map((a): [string, RawBytes | null] => {
          const hit = without.includes(a) ? undefined : r.accounts[a];
          return [a, hit ? { owner: hit.owner, data: new Uint8Array(Buffer.from(hit.data, "base64")) } : null];
        }),
      );
    },
    search: async () => ({}),
    token: async (mint) => r.tokens[mint],
  };
  return from;
}

describe("the pool of a token, found from its mint", () => {
  it.each([
    ["pump-curve", "pump.fun", true],
    ["launchlab", "Raydium LaunchLab", true],
    ["pumpswap", "PumpSwap", false],
    ["raydium-cpmm", "Raydium CPMM", false],
  ])("reads %s from recorded accounts", async (name, venue, curve) => {
    const r = recorded(name);
    const from = source(r);
    const { pools } = await readPools(r.mint, from);
    expect(pools).toHaveLength(1);
    expect(pools[0]).toMatchObject({ ...r.expect, venue, curve, cut: false });
    // One range, from today's price down to where everything is paid out.
    const [base, quote, payable] = [r.sides.base, r.sides.quote, r.sides.payable].map(BigInt);
    expect(ladderOf(pools[0].steps)).toEqual(product(base, quote, payable));
    expect(Number(pools[0].payable) / Number(payable)).toBeCloseTo(1, 4);
    expect(from.asked).toBeLessThanOrEqual(4);
  });

  it("counts with more than a PumpSwap pool holds where the pool does", () => {
    const { quote, payable } = recorded("pumpswap").sides;
    expect(BigInt(quote)).toBeGreaterThan(BigInt(payable));
  });

  it("names what a token is paid in when that is not SOL", () => {
    expect(recorded("pump-curve").expect).toMatchObject({ quoteSymbol: "BUTTCOIN", quoteDecimals: 6 });
  });

  it("finds nothing when the pool is not there", async () => {
    const r = recorded("pumpswap");
    expect(await readPools(r.mint, source(r, [r.expect.address]))).toEqual({ mint: r.mint, solRoot: null, pools: [] });
  });

  it("takes an account at the right address but of another program for no pool", async () => {
    const r = recorded("pumpswap");
    r.accounts[r.expect.address].owner = "11111111111111111111111111111111";
    expect((await readPools(r.mint, source(r))).pools).toEqual([]);
  });

  it("refuses an address that is not a mint", async () => {
    const r = recorded("pumpswap");
    await expect(readPools(r.expect.address, source(r))).rejects.toThrow(NotFoundError);
    await expect(readPools("nonsense", source(r))).rejects.toThrow(NotFoundError);
  });

  it("derives the addresses the programs use", async () => {
    const swap = recorded("pumpswap");
    expect(await pumpSwapAddress(swap.mint, WSOL)).toBe(swap.expect.address);
    const cpmm = recorded("raydium-cpmm");
    expect(await cpmmAddresses(cpmm.mint, WSOL)).toContain(cpmm.expect.address);
    // The order of the pair is the program's, not the caller's.
    expect(await cpmmAddresses(WSOL, cpmm.mint)).toEqual(await cpmmAddresses(cpmm.mint, WSOL));
  });
});

/** A pool as it stood on mainnet on 2 January 2027 right before a sale, and the sale. */
interface Trade {
  venue: string;
  pool: string;
  mint: string;
  accounts: Record<string, { owner: string; data: string }>;
  sale: { signature: string; sold: string; paid: string };
}
const trades = recordedTrades as unknown as Trade[];
const unzipped = (t: Trade) => Object.fromEntries(Object.entries(t.accounts).map(([a, v]): [string, RawBytes] => [a, { owner: v.owner, data: new Uint8Array(gunzipSync(Buffer.from(v.data, "base64"))) }]));

describe("a pool read into price ranges", () => {
  it("covers every program whose pools are more than two sides, or named by their accounts", () => {
    expect(new Set(trades.map((t) => t.venue))).toEqual(new Set(["Orca Whirlpools", "Raydium Concentrated Liquidity", "Raydium AMM v4", "Meteora DLMM", "Meteora DAMM v2", "Meteora"]));
  });

  it.each(trades.map((t) => [t.venue, t] as const))("pays at %s what a real sale was paid, less the fee", async (_, t) => {
    const accounts = unzipped(t);
    const shape = await readShape(t.pool, accounts[t.pool], t.mint);
    const read = shape!.ladder(accounts);
    const { paid, drained } = sell(read!.ladder, BigInt(t.sale.sold));
    const part = Number(t.sale.paid) / Number(paid);
    expect(drained).toBe(false);
    // The pools that were recorded keep between 0.01 and 0.5 percent.
    expect(part, t.sale.signature).toBeLessThanOrEqual(1);
    expect(part, t.sale.signature).toBeGreaterThan(0.994);
  });

  it.each(trades.map((t) => [t.venue, t] as const))("lists the ranges of %s from the best price down, without an overlap", async (_, t) => {
    const accounts = unzipped(t);
    const { ladder } = (await readShape(t.pool, accounts[t.pool], t.mint))!.ladder(accounts)!;
    expect(ladder.length).toBeGreaterThan(0);
    ladder.forEach((r, i) => {
      expect(r.from > r.to && r.liquidity > BigInt(0)).toBe(true);
      if (i > 0) expect(ladder[i - 1].to >= r.from).toBe(true);
    });
  });

  it("says so when a pool goes on below what was read", async () => {
    const t = trades.find((x) => x.venue === "Orca Whirlpools")!;
    const accounts = unzipped(t);
    expect((await readShape(t.pool, accounts[t.pool], t.mint))!.ladder(accounts)!.cut).toBe(true);
  });

  it("does not read a pool for a token it does not trade", async () => {
    for (const t of trades) expect(await readShape(t.pool, unzipped(t)[t.pool], "9LyFrnsTJCF9byFNbmsd8sDDdfXMkbehBs3KimxpRUNE")).toBeNull();
  });

  it("knows the price of a tick", () => {
    const one = 2 ** 64;
    for (const tick of [0, 1, -1, 88, -5632, 100_000, -250_000]) expect(Number(tickRoot(tick)) / one / 1.0001 ** (tick / 2)).toBeCloseTo(1, 9);
    expect(root(BigInt(10) ** BigInt(40))).toBe(BigInt(10) ** BigInt(20));
    expect(root(BigInt(99))).toBe(BigInt(9));
  });
});

describe("a pool found from an exchange's account", () => {
  const ACCOUNT = "5jhPbB45eN1Yyo7EVT1LKiiqzYqEBKds1JRJwE66rVX1";
  const tokenAccount = async (mint: string, owner: string): Promise<RawBytes> => {
    const { bytes } = await import("@/lib/solana/ranges");
    const data = new Uint8Array(165);
    data.set(bytes(mint), 0);
    data.set(bytes(owner), 32);
    data[64] = 200;
    return { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data };
  };
  const mintAccount: RawBytes = { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: new Uint8Array(82) };

  async function around(venue: string, owner: (t: Trade) => string) {
    const t = trades.find((x) => x.venue === venue)!;
    const known: Record<string, RawBytes> = { ...unzipped(t), [t.mint]: mintAccount, [ACCOUNT]: await tokenAccount(t.mint, owner(t)) };
    const searches: string[] = [];
    const from: PoolSource = {
      accounts: async (list) => Object.fromEntries(list.map((a) => [a, a === t.pool && searches.length > 0 ? null : (known[a] ?? null)])),
      search: async (program, size, offset, address) => {
        searches.push(`${offset}:${address}`);
        return known[t.pool].owner === program && known[t.pool].data.length === size && searches.length === 1 ? { [t.pool]: known[t.pool] } : {};
      },
      token: async () => ({ symbol: "USDC", decimals: 6 }),
    };
    return { t, from, searches };
  }

  it("takes the owner for the pool where each pool owns its accounts", async () => {
    const { t, from, searches } = await around("Orca Whirlpools", (x) => x.pool);
    // The pool's own account is not among the recorded ones, so what it holds is missing and the pool is left out.
    const without = await readPools(t.mint, { ...from, accounts: async (list) => ({ ...(await from.accounts(list)), ...Object.fromEntries(list.filter((a) => a !== ACCOUNT && a !== t.mint && a !== t.pool).map((a) => [a, null])) }) }, [ACCOUNT]);
    expect(without.pools).toEqual([]);
    const { pools } = await readPools(t.mint, from, [ACCOUNT]);
    expect(pools.map((p) => p.address)).toEqual([t.pool]);
    expect(pools[0].steps.length).toBeLessThanOrEqual(400);
    expect(reserve(ladderOf(pools[0].steps)) > BigInt(0)).toBe(true);
    expect(searches).toEqual([]);
  });

  it.each([
    ["Meteora DAMM v2", DAMM_AUTHORITY],
    ["Meteora", DBC_AUTHORITY],
  ])("searches the pool at %s, where one address signs for all", async (venue, authority) => {
    const { t, from, searches } = await around(venue, () => authority);
    const { pools } = await readPools(t.mint, from, [ACCOUNT]);
    expect(pools.map((p) => [p.address, p.holder])).toEqual([[t.pool, authority]]);
    expect(searches[0]).toContain(ACCOUNT);
  });

  it("asks for nothing when the account holds another token", async () => {
    const { t, from, searches } = await around("Meteora DAMM v2", () => DAMM_AUTHORITY);
    const other = await tokenAccount(WSOL, DAMM_AUTHORITY);
    const { pools } = await readPools(t.mint, { ...from, accounts: async (list) => ({ ...(await from.accounts(list)), ...(list.includes(ACCOUNT) ? { [ACCOUNT]: other } : {}) }) }, [ACCOUNT]);
    expect(pools).toEqual([]);
    expect(searches).toEqual([]);
  });
});
