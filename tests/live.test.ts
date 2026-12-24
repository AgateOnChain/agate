import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { arrivedLines, joinNewest, LIVE, nextWait } from "@/lib/graph/live";

const tx = (sig: string) => ({ sig });
const list = (...sigs: string[]) => sigs.map(tx);

describe("joining the newest page to what is loaded", () => {
  it("puts new transactions in front and names them", () => {
    const { txs, added, gap } = joinNewest(list("c", "b", "a"), list("e", "d", "c", "b"));
    expect(txs.map((t) => t.sig)).toEqual(["e", "d", "c", "b", "a"]);
    expect(added).toEqual(["e", "d"]);
    expect(gap).toBe(false);
  });

  it("returns the same list when nothing is new, so nothing is drawn again", () => {
    const loaded = list("c", "b", "a");
    const r = joinNewest(loaded, list("c", "b"));
    expect(r.txs).toBe(loaded);
    expect(r.added).toEqual([]);
    expect(r.gap).toBe(false);
  });

  it("reports a gap when a full page holds nothing that was loaded before", () => {
    expect(joinNewest(list("b", "a"), list("z", "y", "x")).gap).toBe(true);
  });

  it("reports no gap for an address that had no transactions, or for an empty page", () => {
    expect(joinNewest([], list("b", "a")).gap).toBe(false);
    expect(joinNewest(list("a"), []).gap).toBe(false);
  });

  it("puts a transaction the provider left out at first where it belongs", () => {
    const { txs, added } = joinNewest(list("e", "c", "b"), list("e", "d", "c"));
    expect(txs.map((t) => t.sig)).toEqual(["e", "d", "c", "b"]);
    expect(added).toEqual(["d"]);
  });

  it("keeps one that is missing from the new page", () => {
    expect(joinNewest(list("e", "d", "c"), list("f", "e", "c")).txs.map((t) => t.sig)).toEqual(["f", "e", "d", "c"]);
  });

  it("never loses or repeats a transaction", () => {
    const sigs = fc.uniqueArray(fc.string({ minLength: 1, maxLength: 4 }), { maxLength: 30 });
    fc.assert(
      fc.property(sigs, sigs, (a, b) => {
        const { txs, added } = joinNewest(a.map(tx), b.map(tx));
        const out = txs.map((t) => t.sig);
        expect(new Set(out).size).toBe(out.length);
        expect(new Set(out)).toEqual(new Set([...a, ...b]));
        expect(added).toEqual(b.filter((s) => !a.includes(s)));
        // What was loaded keeps its order.
        expect(out.filter((s) => a.includes(s))).toEqual(a);
      }),
    );
  });
});

describe("the lines that show what came in", () => {
  const line = (id: string, ...sigs: string[]) => ({ id, txs: new Set(sigs) });

  it("names every line a new transaction runs along, the oldest transaction first", () => {
    // Signatures come newest first, the way activity is loaded.
    const sigs = new Set(["new", "mid", "old"]);
    expect(arrivedLines([line("a", "new"), line("b", "x"), line("c", "old", "y"), line("d", "mid", "new")], sigs)).toEqual(["c", "d", "a"]);
  });

  it("names none when nothing came in", () => {
    expect(arrivedLines([line("a", "x")], new Set())).toEqual([]);
  });
});

describe("the time between two looks", () => {
  it("is steady while the provider answers", () => {
    expect(nextWait(0)).toBe(LIVE.every);
  });

  it("doubles with every refusal in a row, up to a limit", () => {
    expect(nextWait(1)).toBe(LIVE.every * 2);
    expect(nextWait(2)).toBe(LIVE.every * 4);
    expect(nextWait(30)).toBe(LIVE.longest);
  });

  it("waits at least as long as the provider asks for", () => {
    expect(nextWait(1, 90)).toBe(90_000);
    expect(nextWait(1, 1)).toBe(LIVE.every * 2);
    expect(nextWait(1, 86_400)).toBe(LIVE.longest);
  });
});
