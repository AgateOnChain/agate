import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createTrendingReader, MarketError } from "@/lib/market/reader";

/** A made-up answer in the shape of the source's: twenty pools that hold eleven tokens. `trending.test.ts` says what is in it. */
const sample = JSON.parse(readFileSync(fileURLToPath(new URL("./fixtures/market/trending-sample.json", import.meta.url)), "utf8")) as { data: unknown[]; included: unknown[] };
/** That answer cut into pages of the given numbers of pools. */
const cut = (...sizes: number[]) => {
  let from = 0;
  return sizes.map((n) => ({ data: sample.data.slice(from, (from += n)), included: sample.included }));
};

const MIN = 60_000;

function setup(pages: unknown[], over: { failing?: () => boolean } = {}) {
  const state = { t: 1_000_000, calls: [] as number[] };
  const read = createTrendingReader({
    now: () => state.t,
    freshMs: 5 * MIN,
    keepMs: 60 * MIN,
    retryMs: 30_000,
    maxPages: 3,
    limit: 10,
    async fetchPage(page) {
      state.calls.push(page);
      if (over.failing?.()) throw new Error("upstream said: 500 <html>secret detail</html>");
      return pages[page - 1] ?? { data: [], included: [] };
    },
  });
  return { state, read };
}

describe("the trending reader", () => {
  it("reads one page when it already holds ten tokens", async () => {
    const { state, read } = setup([sample]);
    const snap = await read();
    expect(snap.tokens).toHaveLength(10);
    expect(snap.fetchedAt).toBe(1_000_000);
    expect(state.calls).toEqual([1]);
  });

  it("asks for the next page while the list is short, and stops once it is full", async () => {
    const { state, read } = setup(cut(2, 4, 14));
    const snap = await read();
    expect(snap.tokens).toHaveLength(10);
    expect(snap.tokens.map((t) => t.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(state.calls).toEqual([1, 2, 3]);
  });

  it("never asks for more pages than its limit, and shows a shorter list instead", async () => {
    const { state, read } = setup(cut(2, 1, 1, 16));
    const snap = await read();
    expect(state.calls).toEqual([1, 2, 3]);
    expect(snap.tokens.length).toBeLessThan(10);
    expect(snap.tokens.length).toBeGreaterThan(0);
  });

  it("stops asking when a page comes back empty", async () => {
    const { state, read } = setup(cut(2));
    await read();
    expect(state.calls).toEqual([1, 2]);
  });

  it("answers from its copy for five minutes, then reads again", async () => {
    const { state, read } = setup([sample]);
    await read();
    state.t += 4 * MIN;
    expect((await read()).fetchedAt).toBe(1_000_000);
    expect(state.calls).toEqual([1]);
    state.t += 2 * MIN;
    expect((await read()).fetchedAt).toBe(1_000_000 + 6 * MIN);
    expect(state.calls).toEqual([1, 1]);
  });

  it("makes one read out of several that arrive together", async () => {
    const { state, read } = setup([sample]);
    const all = await Promise.all([read(), read(), read()]);
    expect(state.calls).toEqual([1]);
    expect(all[1]).toBe(all[0]);
  });

  it("serves the last good list with its real time when the source fails", async () => {
    let failing = false;
    const { state, read } = setup([sample], { failing: () => failing });
    await read();
    failing = true;
    state.t += 20 * MIN;
    const snap = await read();
    expect(snap.tokens).toHaveLength(10);
    expect(snap.fetchedAt).toBe(1_000_000);
  });

  it("does not present a list older than an hour as the last hour", async () => {
    let failing = false;
    const { state, read } = setup([sample], { failing: () => failing });
    await read();
    failing = true;
    state.t += 61 * MIN;
    await expect(read()).rejects.toBeInstanceOf(MarketError);
  });

  it("fails without a copy, in words of its own that carry nothing the source sent", async () => {
    const { read } = setup([sample], { failing: () => true });
    const err = await read().then(
      () => null,
      (e: Error) => e,
    );
    expect(err).toBeInstanceOf(MarketError);
    expect(err!.message).not.toContain("secret");
    expect(err!.message).not.toContain("500");
  });

  it("takes an answer without a single usable token for a failure", async () => {
    const { read } = setup([{ data: [{ nonsense: true }], included: [] }]);
    await expect(read()).rejects.toBeInstanceOf(MarketError);
  });

  it("leaves a failing source alone for half a minute before it tries again", async () => {
    let failing = true;
    const { state, read } = setup([sample], { failing: () => failing });
    await expect(read()).rejects.toBeInstanceOf(MarketError);
    failing = false;
    state.t += 10_000;
    await expect(read()).rejects.toBeInstanceOf(MarketError);
    expect(state.calls).toEqual([1]);
    state.t += 25_000;
    expect((await read()).tokens).toHaveLength(10);
    expect(state.calls).toEqual([1, 1]);
  });

  it("keeps the first pages when a later one fails", async () => {
    let n = 0;
    const { read } = setup(cut(2, 18), { failing: () => ++n === 2 });
    const snap = await read();
    expect(snap.tokens.length).toBe(2);
  });
});
