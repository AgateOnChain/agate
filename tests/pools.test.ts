import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { NotFoundError, type RawBytes } from "@/lib/solana/fetch";
import { cpmmAddresses, pumpSwapAddress, readPool, type PoolReading, type PoolSource } from "@/lib/solana/pools";

/** Accounts recorded from mainnet on 1 January 2027, with what the reading has to make of them. */
interface Recorded {
  mint: string;
  accounts: Record<string, { owner: string; data: string }>;
  tokens: Record<string, { symbol: string | null; decimals: number | null }>;
  expect: NonNullable<PoolReading["pool"]>;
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
    const { status, pool } = await readPool(r.mint, from);
    expect(status).toBe("found");
    expect(pool).toEqual(r.expect);
    expect(pool).toMatchObject({ venue, curve });
    expect(from.asked).toBeLessThanOrEqual(4);
  });

  it("counts with more than a PumpSwap pool holds where the pool does", () => {
    const { quote, payable } = recorded("pumpswap").expect;
    expect(BigInt(quote)).toBeGreaterThan(BigInt(payable));
  });

  it("names what a token is paid in when that is not SOL", () => {
    expect(recorded("pump-curve").expect).toMatchObject({ quoteSymbol: "BUTTCOIN", quoteDecimals: 6 });
  });

  it("finds nothing when the pool is not there", async () => {
    const r = recorded("pumpswap");
    expect(await readPool(r.mint, source(r, [r.expect.address]))).toEqual({ mint: r.mint, status: "none", pool: null });
  });

  it("takes an account at the right address but of another program for no pool", async () => {
    const r = recorded("pumpswap");
    r.accounts[r.expect.address].owner = "11111111111111111111111111111111";
    expect((await readPool(r.mint, source(r))).status).toBe("none");
  });

  it("refuses an address that is not a mint", async () => {
    const r = recorded("pumpswap");
    await expect(readPool(r.expect.address, source(r))).rejects.toThrow(NotFoundError);
    await expect(readPool("nonsense", source(r))).rejects.toThrow(NotFoundError);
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
