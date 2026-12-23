import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { distinctShort, findLookAlikes, resembles, sharedEnd, sharedStart } from "@/lib/graph/lookalike";

// Real addresses from Solana mainnet, read on 22 Dec 2026 in the history of the Snowball wallets.
// The team wallet, an address with the same four characters at each end, and one with four and three.
const TEAM = "AZ8A7mXcfuTR9WenYaMiU8po67qEc3eURuE4Q1adNQy5";
const TEAM_TWIN = "AZ8AAdA8JktZf3NqgS9PoWZx96x4m9YnUUoW5QJiNQy5";
const TEAM_NEAR = "AZ8AazpKjAP9cWbhYUTUCYWMwhmiHuufUqY7rMGB1Qy5";
// An address the team wallet paid, and one that sent it a fraction of a cent right after.
const PAID = "29GiJT61nu7UtHVmH89s1m2BuAEgbdjZwFMccLzjzVom";
const PAID_TWIN = "29GiJsHkAPoZV8kitbjAfhv1PfVmwvJygk1bkeHMzVom";
const OTHER = "HqUTDp1k1kp4cXJzi4xfobfE2dcbV8kH1PHefTGwWmfT";

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const base58 = (min: number, max: number) => fc.string({ unit: fc.constantFrom(...BASE58), minLength: min, maxLength: max });

describe("sharedStart and sharedEnd", () => {
  it("count matching characters from each end", () => {
    expect(sharedStart(TEAM, TEAM_TWIN)).toBe(4);
    expect(sharedEnd(TEAM, TEAM_TWIN)).toBe(4);
    expect(sharedStart(TEAM, TEAM_NEAR)).toBe(4);
    expect(sharedEnd(TEAM, TEAM_NEAR)).toBe(3);
    expect(sharedStart(PAID, PAID_TWIN)).toBe(5);
    expect(sharedEnd(PAID, PAID_TWIN)).toBe(4);
    expect(sharedStart("abc", "abc")).toBe(3);
    expect(sharedEnd("", "abc")).toBe(0);
  });
});

describe("resembles", () => {
  it("is true for four and four, and for four and three", () => {
    expect(resembles(TEAM, TEAM_TWIN)).toBe(true);
    expect(resembles(TEAM, TEAM_NEAR)).toBe(true);
    expect(resembles(PAID, PAID_TWIN)).toBe(true);
  });

  it("is false for the same address, for one matching end, and for three and three", () => {
    expect(resembles(TEAM, TEAM)).toBe(false);
    expect(resembles(TEAM, TEAM.slice(0, -1) + "6")).toBe(false);
    expect(resembles(TEAM, "B" + TEAM.slice(1))).toBe(false);
    expect(resembles(TEAM, OTHER)).toBe(false);
    expect(resembles("AZ8x7mXcfuTR9WenYaMiU8po67qEc3eURuE4Q1adNQy5", "AZ8yAdA8JktZf3NqgS9PoWZx96x4m9YnUUoW5QJi7Qy5")).toBe(false);
  });
});

describe("findLookAlikes", () => {
  it("finds the real pairs and leaves unrelated addresses out", () => {
    const found = findLookAlikes([TEAM, TEAM_TWIN, TEAM_NEAR, PAID, PAID_TWIN, OTHER]);
    expect(found.get(TEAM)).toEqual([TEAM_TWIN, TEAM_NEAR].sort());
    expect(found.get(TEAM_TWIN)).toEqual([TEAM, TEAM_NEAR].sort());
    expect(found.get(TEAM_NEAR)).toEqual([TEAM, TEAM_TWIN].sort());
    expect(found.get(PAID)).toEqual([PAID_TWIN]);
    expect(found.get(PAID_TWIN)).toEqual([PAID]);
    expect(found.has(OTHER)).toBe(false);
  });

  it("does not pair an address with itself when it is listed twice", () => {
    expect(findLookAlikes([TEAM, TEAM, OTHER]).size).toBe(0);
  });

  it("agrees with comparing every pair", async () => {
    await fc.assert(
      fc.property(
        fc.array(base58(32, 44), { maxLength: 20 }),
        base58(3, 5),
        base58(3, 5),
        fc.array(base58(24, 34), { maxLength: 5 }),
        (noise, head, tail, middles) => {
          const all = [...noise, ...middles.map((m) => head + m + tail)];
          const found = findLookAlikes(all);
          const unique = [...new Set(all)];
          for (const a of unique) {
            const expected = unique.filter((o) => resembles(a, o)).sort();
            expect(found.get(a) ?? []).toEqual(expected);
          }
          expect([...found.keys()].every((a) => unique.includes(a))).toBe(true);
        },
      ),
    );
  });
});

describe("distinctShort", () => {
  it("shows enough of the start to tell real pairs apart", () => {
    expect(distinctShort(TEAM, [TEAM_TWIN, TEAM_NEAR])).toBe("AZ8A7m…NQy5");
    expect(distinctShort(TEAM_TWIN, [TEAM, TEAM_NEAR])).toBe("AZ8AAd…NQy5");
    expect(distinctShort(TEAM_NEAR, [TEAM, TEAM_TWIN])).toBe("AZ8Aaz…1Qy5");
    expect(distinctShort(PAID, [PAID_TWIN])).toBe("29GiJT6…zVom");
    expect(distinctShort(PAID_TWIN, [PAID])).toBe("29GiJsH…zVom");
  });

  it("does not depend on the order of the others", () => {
    expect(distinctShort(TEAM, [TEAM_NEAR, TEAM_TWIN])).toBe(distinctShort(TEAM, [TEAM_TWIN, TEAM_NEAR]));
  });

  it("is the usual short form when nothing resembles the address", () => {
    expect(distinctShort(OTHER, [])).toBe("HqUT…WmfT");
    expect(distinctShort(OTHER, [OTHER])).toBe("HqUT…WmfT");
    expect(distinctShort(OTHER, [TEAM])).toBe("HqUT…WmfT");
  });

  it("grows the end when the starts agree for too long", () => {
    const a = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAx1BBBB";
    const b = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAy2BBBB";
    expect(distinctShort(a, [b])).toBe("AAAA…x1BBBB");
    expect(distinctShort(b, [a])).toBe("AAAA…y2BBBB");
  });

  it("never gives two members of a group the same short form, and only ever shows real characters", async () => {
    await fc.assert(
      fc.property(base58(4, 4), base58(4, 4), fc.uniqueArray(base58(24, 36), { minLength: 2, maxLength: 5 }), fc.integer({ min: 0, max: 20 }), (head, tail, middles, common) => {
        // Give some middles a common start as well, so the short forms have to grow by different amounts.
        const shared = middles[0].slice(0, common);
        const group = [...new Set(middles.map((m, i) => head + (i % 2 ? shared : "") + m + tail))];
        const shorts = group.map((a) => distinctShort(a, group.filter((o) => o !== a)));
        expect(new Set(shorts).size).toBe(group.length);
        group.forEach((a, i) => {
          const [start, end] = shorts[i].includes("…") ? shorts[i].split("…") : [a, ""];
          expect(a.startsWith(start)).toBe(true);
          expect(a.endsWith(end)).toBe(true);
        });
      }),
    );
  });
});
