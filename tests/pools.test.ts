import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { getAddressDecoder } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { NotFoundError, type RawBytes } from "@/lib/solana/fetch";
import { TtlCache } from "@/lib/cache";
import { DBC_AUTHORITY, DBC_PROGRAM, isReadExchange, POOLS } from "@/lib/solana/exchanges";
import { listPools, readPools, readShape, type PoolSides, type PoolSource } from "@/lib/solana/pools";
import { RpcError, TooLargeError } from "@/lib/solana/rpc";
import { bytes, product, root, tickRoot } from "@/lib/solana/ranges";
import { ladderOf, sell } from "@/lib/token/pressure";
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

const LEFT_NOTHING = { pools: 0, part: 0, elsewhere: "0" };

/** A node that knows these accounts and nothing else. */
function node(known: Record<string, RawBytes>, tokens: Recorded["tokens"] = {}): PoolSource & { asked: number; searched: number } {
  const from: PoolSource & { asked: number; searched: number } = {
    asked: 0,
    searched: 0,
    async accounts(addresses) {
      from.asked += 1;
      return Object.fromEntries(addresses.map((a) => [a, known[a] ?? null]));
    },
    async search(program, size, offset, address, slice) {
      from.searched += 1;
      const wanted = Buffer.from(bytes(address));
      return Object.entries(known)
        .filter(([, k]) => k.owner === program && (size === null || k.data.length === size) && wanted.equals(Buffer.from(k.data.subarray(offset, offset + 32))))
        .map(([a, k]) => ({ address: a, data: k.data.slice(slice.offset, slice.offset + slice.length) }));
    },
    async amounts(accounts) {
      return Object.fromEntries(accounts.flatMap((a) => (known[a] ? [[a, new DataView(known[a].data.buffer, known[a].data.byteOffset).getBigUint64(64, true)]] : [])));
    },
    token: async (mint) => tokens[mint] ?? { symbol: "USDC", decimals: 6 },
  };
  return from;
}
const source = (r: Recorded, without: string[] = []) =>
  node(Object.fromEntries(Object.entries(r.accounts).flatMap(([a, v]) => (without.includes(a) ? [] : [[a, { owner: v.owner, data: new Uint8Array(Buffer.from(v.data, "base64")) }]]))), r.tokens);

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
    expect(await readPools(r.mint, source(r, [r.expect.address]))).toEqual({ mint: r.mint, left: LEFT_NOTHING, tooMany: false, solRoot: null, pools: [] });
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

  it("looks for no pool while the token is sold from its curve", async () => {
    for (const name of ["pump-curve", "launchlab"]) {
      const r = recorded(name);
      const from = source(r);
      await readPools(r.mint, from);
      expect(from.searched).toBe(0);
    }
  });

  it("asks nothing about the tokens others are paid in", async () => {
    for (const mint of [WSOL, "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]) {
      const from = node({});
      expect(await readPools(mint, from)).toMatchObject({ mint, tooMany: true, pools: [] });
      expect([from.asked, from.searched]).toEqual([0, 0]);
    }
  });

  it("says so when a token has too many pools, and does not search again for a while", async () => {
    const r = recorded("pumpswap");
    const lists = new TtlCache<Awaited<ReturnType<typeof listPools>>>(5);
    const from = source(r);
    from.search = async () => {
      from.searched += 1;
      throw new TooLargeError("too much");
    };
    expect(await readPools(r.mint, from, lists)).toMatchObject({ tooMany: true, pools: [] });
    const { searched } = from;
    expect(await readPools(r.mint, from, lists)).toMatchObject({ tooMany: true, pools: [] });
    expect(from.searched).toBe(searched);

    // The same for an answer that fits, but names more pools than can be looked into.
    const many = source(r);
    many.search = async (_program, _size, _offset, _address, slice) => Array.from({ length: 400 }, () => ({ address: r.expect.address, data: new Uint8Array(slice.length) }));
    many.amounts = async () => {
      throw new Error("no pool should be looked into");
    };
    expect(await readPools(r.mint, many)).toMatchObject({ tooMany: true, pools: [] });
  });

  it("does not take another failure for too many pools", async () => {
    const r = recorded("pumpswap");
    const from = source(r);
    from.search = async () => {
      throw new RpcError("TIMEOUT", "too slow");
    };
    await expect(readPools(r.mint, from)).rejects.toMatchObject({ code: "TIMEOUT" });
  });

  it("keeps the list of pools, and reads what is in them each time", async () => {
    const r = recorded("pumpswap");
    const from = source(r);
    const lists = new TtlCache<Awaited<ReturnType<typeof listPools>>>(5);
    const before = await readPools(r.mint, from, lists);
    const { searched } = from;
    expect(await readPools(r.mint, from, lists)).toEqual(before);
    expect(from.searched).toBe(searched);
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

describe("all pools of a token", () => {
  const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const ODD = "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB";
  const MINT = "9LyFrnsTJCF9byFNbmsd8sDDdfXMkbehBs3KimxpRUNE";
  const CPMM = POOLS.find((p) => p.program.startsWith("CPMM"))!;
  const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  const named = (n: number) => {
    const b = new Uint8Array(32).fill(7);
    b[31] = n;
    return b;
  };
  const addressOf = (b: Uint8Array) => getAddressDecoder().decode(b);

  /** A node with Raydium CPMM pools of one token, each with so much of the token and of what it pays in. */
  function pools(list: { base: number; quote: number; unit?: string; second?: boolean }[]) {
    const known: Record<string, RawBytes> = { [MINT]: { owner: TOKEN, data: new Uint8Array(82) } };
    const held = (mint: string, amount: number): RawBytes => {
      const data = new Uint8Array(165);
      data.set(bytes(mint));
      new DataView(data.buffer).setBigUint64(64, BigInt(amount), true);
      return { owner: TOKEN, data };
    };
    list.forEach(({ base, quote, unit = WSOL, second }, i) => {
      const [pool, vaultA, vaultB] = [named(i * 3), named(i * 3 + 1), named(i * 3 + 2)];
      const data = new Uint8Array(637);
      const [a, b] = second ? [1, 0] : [0, 1];
      data.set(bytes(MINT), CPMM.mints[a]);
      data.set(bytes(unit), CPMM.mints[b]);
      data.set(vaultA, CPMM.vaults[a]);
      data.set(vaultB, CPMM.vaults[b]);
      known[addressOf(pool)] = { owner: CPMM.program, data };
      known[addressOf(vaultA)] = held(MINT, base);
      known[addressOf(vaultB)] = held(unit, quote);
    });
    return node(known);
  }

  it("finds them on both sides of a pair, the one with the most of the token first", async () => {
    const { pools: found, left } = await readPools(MINT, pools([{ base: 1_000_000, quote: 1_000_000 }, { base: 5_000_000, quote: 4_000_000, second: true }]));
    expect(found.map((p) => p.held)).toEqual(["5000000", "1000000"]);
    expect(left).toEqual(LEFT_NOTHING);
  });

  it("reads the eight largest and says how much lies in the rest", async () => {
    const { pools: found, left } = await readPools(MINT, pools(Array.from({ length: 10 }, () => ({ base: 1_000_000, quote: 1_000_000 }))));
    expect(found).toHaveLength(8);
    expect(left).toEqual({ pools: 2, part: 200_000, elsewhere: "0" });
  });

  it("does not read pools with next to nothing inside", async () => {
    const { pools: found, left } = await readPools(MINT, pools([{ base: 1_000_000, quote: 10_000_000 }, { base: 1_000_000, quote: 9_000 }, { base: 1_000_000, quote: 0 }]));
    expect(found).toHaveLength(1);
    expect(left).toEqual({ pools: 1, part: 899, elsewhere: "0" });
  });

  it("stays with the unit that has the most of the token, and says what lies elsewhere", async () => {
    const some = await readPools(MINT, pools([{ base: 3_000_000, quote: 1_000_000 }, { base: 2_000_000, quote: 9_000_000, unit: ODD }]));
    expect([some.pools.map((p) => p.quoteMint), some.left.elsewhere]).toEqual([[WSOL], "2000000"]);
    const most = await readPools(MINT, pools([{ base: 1_000_000, quote: 1_000_000 }, { base: 2_000_000, quote: 9_000_000, unit: ODD }]));
    expect([most.pools.map((p) => p.quoteMint), most.left.elsewhere]).toEqual([[ODD], "1000000"]);
  });

  it("compares SOL and USDC at the price of SOL, which it hands on", async () => {
    const orca = trades.find((x) => x.venue === "Orca Whirlpools")!;
    const from = pools([{ base: 1_000_000, quote: 1_000_000_000 }, { base: 1_000_000, quote: 1_000_000_000, unit: USDC }]);
    const withPrice: PoolSource = { ...from, accounts: async (list) => ({ ...(await from.accounts(list)), ...(list.includes(orca.pool) ? { [orca.pool]: unzipped(orca)[orca.pool] } : {}) }) };
    const { pools: found, solRoot } = await readPools(MINT, withPrice);
    expect(found.map((p) => p.quoteMint).sort()).toEqual([USDC, WSOL].sort());
    // Base units of USDC for one of SOL: a tenth is 100 dollars for one SOL.
    const price = (Number(solRoot) / 2 ** 64) ** 2 * 1000;
    expect(price).toBeGreaterThan(20);
    expect(price).toBeLessThan(1000);
  });

  it("finds a launch curve at Meteora by the mint, and forgets it once it is over", async () => {
    const t = trades.find((x) => x.venue === "Meteora")!;
    const known: Record<string, RawBytes> = { ...unzipped(t), [t.mint]: { owner: TOKEN, data: new Uint8Array(82) } };
    expect((await readPools(t.mint, node(known))).pools.map((p) => [p.address, p.curve])).toEqual([[t.pool, true]]);
    known[t.pool].data[305] = 1;
    expect((await readPools(t.mint, node(known))).pools).toEqual([]);
  });

  it("knows which exchanges were looked through", () => {
    for (const p of POOLS) expect(isReadExchange(p.program)).toBe(true);
    // A launch curve that was read is not one of the other pools, also where one address holds the tokens of all curves.
    for (const name of ["pump-curve", "launchlab"]) {
      const { holder, address } = recorded(name).expect;
      expect(isReadExchange(holder === address ? recorded(name).accounts[address].owner : holder)).toBe(true);
    }
    for (const a of [DBC_PROGRAM, DBC_AUTHORITY]) expect(isReadExchange(a)).toBe(true);
    for (const other of ["Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB", null, undefined]) expect(isReadExchange(other)).toBe(false);
  });
});
