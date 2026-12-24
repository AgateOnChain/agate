import { describe, expect, it } from "vitest";
import type { TrendingToken } from "@/lib/market/trending";
import { buyerShare, matchTrending, poolAge, poolWhere, readAgo } from "@/lib/market/view";

describe("buyerShare", () => {
  it("is the buyers' part of everyone who traded", () => {
    expect(buyerShare(1641, 1875)).toBeCloseTo(0.4667, 3);
    expect(buyerShare(30, 10)).toBe(0.75);
    expect(buyerShare(5, 0)).toBe(1);
    expect(buyerShare(0, 5)).toBe(0);
  });

  it("is unknown when a count is missing or nobody traded", () => {
    expect(buyerShare(null, 5)).toBeNull();
    expect(buyerShare(5, null)).toBeNull();
    expect(buyerShare(0, 0)).toBeNull();
  });
});

describe("poolWhere and poolAge", () => {
  const now = Date.UTC(2026, 11, 23, 1, 0, 0);
  const pool = { address: "x", pair: "ZAT / SOL", dex: "PumpSwap", createdAt: Date.UTC(2026, 11, 22, 23, 55, 14) / 1000 };

  it("names the pair and the exchange", () => {
    expect(poolWhere(pool)).toBe("ZAT / SOL on PumpSwap");
  });

  it("still reads as a phrase without a pair name or a known exchange", () => {
    expect(poolWhere({ ...pool, pair: "" })).toBe("Pool on PumpSwap");
    expect(poolWhere({ ...pool, dex: "an exchange" })).toBe("ZAT / SOL on an exchange");
  });

  it("says how long the pool has been open", () => {
    expect(poolAge(pool, now)).toBe("1 h ago");
    expect(poolAge({ ...pool, createdAt: Date.UTC(2026, 4, 9) / 1000 }, now)).toBe("7 mo ago");
  });

  it("says so when the source did not report when the pool opened", () => {
    expect(poolAge({ ...pool, createdAt: null }, now)).toBe("Not reported");
  });
});

describe("readAgo", () => {
  const now = 1_766_000_000_000;
  it("says how long ago the list was read", () => {
    expect(readAgo(now - 20_000, now)).toBe("just now");
    expect(readAgo(now - 4 * 60_000, now)).toBe("4 min ago");
    expect(readAgo(now - 50 * 60_000, now)).toBe("50 min ago");
  });

  it("does not put a time in the future when the clocks of server and reader differ", () => {
    expect(readAgo(now + 90_000, now)).toBe("just now");
  });
});

describe("matchTrending", () => {
  const token = (rank: number, name: string, symbol: string) => ({ rank, name, symbol, mint: `mint${rank}` }) as TrendingToken;
  const list = [token(1, "Red Banded", "BAND"), token(2, "Bandwagon", "WAG"), token(3, "A Band Apart", "APART"), token(4, "Quartz", "QTZ")];
  const found = (q: string) => matchTrending(list, q).map((t) => t.rank);

  it("puts a whole ticker first, then a name that begins with the words, then one that holds them", () => {
    expect(found("band")).toEqual([1, 2, 3]);
  });

  it("ignores case, spaces around the words and a dollar sign", () => {
    expect(found("  $QTZ ")).toEqual([4]);
  });

  it("finds nothing for nothing", () => {
    expect(found("")).toEqual([]);
    expect(found("$")).toEqual([]);
    expect(found("opal")).toEqual([]);
  });
});
