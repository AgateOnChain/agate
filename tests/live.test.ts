import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { arrivedLines, joinNewest, LIVE, nextWait, readNewest } from "@/lib/graph/live";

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

  it("never loses or repeats a transaction", async () => {
    const sigs = fc.uniqueArray(fc.string({ minLength: 1, maxLength: 4 }), { maxLength: 30 });
    await fc.assert(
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

describe("one look at the newest activity", () => {
  type Page = { txs: { sig: string }[]; cursor: string | null };
  /** Runs one look over prepared pages and writes down what was shown. A page that is missing counts as a refusal. */
  async function look(loaded: { sig: string }[], pages: Page[]) {
    const shown: { sigs: string; gap: boolean }[] = [];
    const asked: string[] = [];
    let failed = false;
    await readNewest<Page>(
      () => loaded,
      async (params) => {
        asked.push("cursor" in params ? params.cursor : "newest");
        const page = pages[asked.length - 1];
        if (!page) throw new Error("refused");
        return page;
      },
      (seen, gap) => shown.push({ sigs: seen.flatMap((p) => p.txs.map((t) => t.sig)).join(""), gap }),
    ).catch(() => (failed = true));
    return { shown, asked, failed };
  }

  it("shows a page that meets what is loaded once, and asks for nothing else", async () => {
    expect(await look(list("c", "d"), [{ txs: list("a", "b", "c"), cursor: "x" }])).toEqual({ shown: [{ sigs: "abc", gap: false }], asked: ["newest"], failed: false });
  });

  it("shows the newest page before it reads on to what is loaded", async () => {
    const r = await look(list("e"), [
      { txs: list("a", "b"), cursor: "x" },
      { txs: list("c", "d", "e"), cursor: "y" },
    ]);
    expect(r.asked).toEqual(["newest", "x"]);
    expect(r.shown).toEqual([
      { sigs: "ab", gap: false },
      { sigs: "abcde", gap: false },
    ]);
  });

  it("stops after a few pages and says that something is missing", async () => {
    const r = await look(
      list("z"),
      Array.from({ length: 9 }, (_, i) => ({ txs: list(String(i)), cursor: `c${i}` })),
    );
    expect(r.asked).toHaveLength(1 + LIVE.catchUp);
    expect(r.shown.at(-1)).toEqual({ sigs: "012".slice(0, 1 + LIVE.catchUp), gap: true });
    expect(r.shown.slice(0, -1).every((s) => !s.gap)).toBe(true);
  });

  it("says that something is missing when reading on is refused, and passes the refusal on", async () => {
    const r = await look(list("z"), [{ txs: list("a"), cursor: "x" }]);
    expect(r.failed).toBe(true);
    expect(r.shown).toEqual([
      { sigs: "a", gap: false },
      { sigs: "a", gap: true },
    ]);
  });

  it("shows nothing when the first page is refused", async () => {
    expect(await look(list("z"), [])).toEqual({ shown: [], asked: ["newest"], failed: true });
  });
});
