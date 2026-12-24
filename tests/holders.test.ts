import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { concentration, type LargestAccount, ownersDrawn } from "@/lib/token/holders";

const row = (account: string, owner: string | null, amount: number | string): LargestAccount => ({ account, owner, amount: String(amount) });

describe("largest accounts of a token", () => {
  it("merges the accounts of one owner and measures against the total supply", () => {
    const c = concentration([row("a1", "alice", 300), row("p1", "pool", 250), row("a2", "alice", 100), row("b1", "bob", 50)], BigInt(1000), { pool: { kind: "pda" }, alice: { kind: "wallet" }, bob: { kind: "wallet" } });
    expect(c.groups.map((g) => [g.owner, g.amount.toString(), g.share, g.accounts.length, g.programHeld])).toEqual([
      ["alice", "400", "40.00", 2, false],
      ["pool", "250", "25.00", 1, true],
      ["bob", "50", "5.00", 1, false],
    ]);
    expect(c.top1).toBe("40.00");
    expect(c.top5).toBe("70.00");
    expect(c.all).toBe("70.00");
    expect(c.programHeld).toBe("25.00");
    expect(c.listed).toBe(BigInt(700));
  });

  it("keeps accounts without a known owner apart", () => {
    const c = concentration([row("x", null, 10), row("y", null, 10)], BigInt(100), {});
    expect(c.groups).toHaveLength(2);
    expect(c.groups.every((g) => g.owner === null && !g.programHeld)).toBe(true);
  });

  it("reports no share when the supply is zero", () => {
    const c = concentration([row("x", "o", 0)], BigInt(0), {});
    expect(c.top1).toBeNull();
    expect(c.groups[0].share).toBeNull();
  });

  it("never counts a token twice and never orders a smaller owner first", async () => {
    const rows = fc.array(fc.record({ account: fc.uuid(), owner: fc.option(fc.constantFrom("a", "b", "c", "d", "e", "f", "g"), { nil: null }), amount: fc.bigInt({ min: BigInt(0), max: BigInt("18446744073709551615") }).map(String) }), { maxLength: 20 });
    await fc.assert(
      fc.property(rows, (list) => {
        const total = list.reduce((s, r) => s + BigInt(r.amount), BigInt(0));
        const c = concentration(list, total + BigInt(1), { a: { kind: "pda" }, b: { kind: "wallet" } });
        expect(c.groups.reduce((s, g) => s + g.amount, BigInt(0))).toBe(total);
        expect(c.listed).toBe(total);
        for (let i = 1; i < c.groups.length; i += 1) expect(c.groups[i - 1].amount >= c.groups[i].amount).toBe(true);
        expect(c.groups.reduce((n, g) => n + g.accounts.length, 0)).toBe(list.length);
        const num = (v: string | null) => Number(v);
        expect(num(c.top1) <= num(c.top5) && num(c.top5) <= num(c.top10) && num(c.top10) <= num(c.all)).toBe(true);
        expect(num(c.programHeld) <= num(c.all)).toBe(true);
      }),
    );
  });
});

describe("ownersDrawn", () => {
  it("draws the most owners while few other addresses are in the picture", () => {
    expect(ownersDrawn(0, false)).toBe(40);
    expect(ownersDrawn(16, false)).toBe(40);
    expect(ownersDrawn(0, true)).toBe(8);
  });

  it("makes room as more addresses trade, in steps, and never leaves the owners out", () => {
    for (const compact of [false, true]) {
      const drawn = Array.from({ length: 200 }, (_, n) => ownersDrawn(n, compact));
      for (let i = 1; i < drawn.length; i++) expect(drawn[i]).toBeLessThanOrEqual(drawn[i - 1]);
      expect(drawn.at(-1)).toBe(compact ? 5 : 20);
      // One new trade rarely changes who is drawn.
      expect(new Set(drawn).size).toBeLessThanOrEqual(6);
    }
    expect(ownersDrawn(34, false)).toBe(28);
  });
});
