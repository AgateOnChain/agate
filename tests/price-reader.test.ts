import { describe, expect, it } from "vitest";
import type { MarketPool } from "@/lib/market/answer";
import { SourceLimitError, type CallBudget } from "@/lib/market/budget";
import type { CandlePlan } from "@/lib/market/candles";
import { createPriceReader, PriceBusyError, trendingPool } from "@/lib/market/price";
import { MarketError } from "@/lib/market/reader";
import { candleAnswer, climb, HOUR, MINT, NOW, OTHER, pool, POOL_A, POOL_B, tokenAnswer, WSOL } from "./support/market-answers";

const MIN = 60_000;
const START = NOW * 1000;

interface Over {
  /** The source's answer for a token's pools. Defaults to one pool that has traded for months. */
  pools?: (mint: string) => unknown;
  candles?: (poolAddress: string, mint: string, plan: CandlePlan) => unknown;
  failing?: () => boolean;
  /** The source answers that it is asked too often. */
  limited?: () => boolean;
  knownPool?: (mint: string) => MarketPool | null;
  /** The count the reader shares with everything else that is sent to the source. */
  budget?: CallBudget;
  callsPerMinute?: number;
  maxTokens?: number;
  report?: (err: unknown) => void;
}

function setup(over: Over = {}) {
  const state = { t: START, calls: [] as string[] };
  const read = createPriceReader({
    now: () => state.t,
    freshMs: 5 * MIN,
    keepMs: 60 * MIN,
    poolsMs: 6 * 60 * MIN,
    noneMs: 10 * MIN,
    retryMs: 30_000,
    pauseMs: 60_000,
    callsPerMinute: over.callsPerMinute ?? 100,
    maxTokens: over.maxTokens ?? 50,
    knownPool: over.knownPool,
    budget: over.budget,
    report: over.report,
    async fetchPools(mint) {
      state.calls.push(`pools ${mint.slice(0, 4)}`);
      if (over.limited?.()) throw new SourceLimitError();
      if (over.failing?.()) throw new Error("upstream said: 500 <html>secret detail</html>");
      return over.pools ? over.pools(mint) : tokenAnswer([pool({ address: POOL_A, base: mint, quote: WSOL })], undefined, mint);
    },
    async fetchCandles(poolAddress, mint, plan) {
      state.calls.push(`candles ${poolAddress.slice(0, 4)} ${plan.timeframe}/${plan.aggregate} x${plan.limit}`);
      if (over.limited?.()) throw new SourceLimitError();
      if (over.failing?.()) throw new Error("upstream said: 500 <html>secret detail</html>");
      return over.candles ? over.candles(poolAddress, mint, plan) : candleAnswer(climb(24, plan.step, Math.floor(state.t / 1000)), mint);
    },
  });
  return { state, read };
}

describe("the price reader", () => {
  it("asks which pools a token has, then for the candles of the first one", async () => {
    const { state, read } = setup();
    const price = await read(MINT);
    expect(state.calls).toEqual(["pools 6eGW", "candles 7pkb hour/1 x168"]);
    expect(price).toMatchObject({ mint: MINT, status: "found", fetchedAt: START, dropped: 0 });
    expect(price.pool).toEqual({ address: POOL_A, pair: "AMBR / SOL", dex: "Orca", createdAt: Date.UTC(2026, 2, 14, 9, 26, 53) / 1000 });
    expect(price.plan).toEqual({ period: "7d", step: 3600, span: 168 * 3600, stepLabel: "1 hour", spanLabel: "7 days" });
    expect(price.candles).toHaveLength(24);
    expect(price.candles[0][0]).toBeLessThan(price.candles[23][0]);
  });

  it("takes the pool the source lists first", async () => {
    const a = pool({ address: POOL_A, base: MINT, quote: WSOL });
    const b = pool({ address: POOL_B, base: MINT, quote: WSOL });
    const { state, read } = setup({ pools: () => tokenAnswer([a, b], [b.id, a.id]) });
    expect((await read(MINT)).pool?.address).toBe(POOL_B);
    expect(state.calls[1]).toBe("candles BHGZ hour/1 x168");
  });

  it("reads the period it is asked for, keeps each one apart and learns the pool only once", async () => {
    const { state, read } = setup();
    await read(MINT);
    const quarter = await read(MINT, "90d");
    expect(quarter.plan).toEqual({ period: "90d", step: 86400, span: 90 * 86400, stepLabel: "1 day", spanLabel: "90 days" });
    await Promise.all([read(MINT), read(MINT, "90d"), read(MINT, "8h"), read(MINT, "8h")]);
    expect(state.calls).toEqual(["pools 6eGW", "candles 7pkb hour/1 x168", "candles 7pkb day/1 x90", "candles 7pkb minute/5 x96"]);
    expect((await read(MINT)).plan?.period).toBe("7d");
  });

  it("asks for finer candles when the pool is young", async () => {
    const opened = new Date((NOW - 3 * HOUR) * 1000).toISOString();
    const { state, read } = setup({ pools: () => tokenAnswer([pool({ address: POOL_A, base: MINT, quote: WSOL, opened })]) });
    const price = await read(MINT);
    expect(state.calls[1]).toBe("candles 7pkb minute/5 x96");
    expect(price.plan).toMatchObject({ step: 300, stepLabel: "5 minutes", spanLabel: "8 hours" });
  });

  it("answers from its copy for five minutes, then reads the candles again and remembers the pool", async () => {
    const { state, read } = setup();
    await read(MINT);
    state.t += 4 * MIN;
    expect((await read(MINT)).fetchedAt).toBe(START);
    expect(state.calls).toHaveLength(2);
    state.t += 2 * MIN;
    expect((await read(MINT)).fetchedAt).toBe(START + 6 * MIN);
    expect(state.calls).toEqual(["pools 6eGW", "candles 7pkb hour/1 x168", "candles 7pkb hour/1 x168"]);
  });

  it("asks for the pools again once six hours have passed", async () => {
    const { state, read } = setup();
    await read(MINT);
    state.t += 6 * 60 * MIN + 1;
    await read(MINT);
    expect(state.calls.filter((c) => c.startsWith("pools"))).toHaveLength(2);
  });

  it("skips the first request for a token whose pool is already known", async () => {
    const known: MarketPool = { address: POOL_B, pair: "AMBR / SOL", dex: "PumpSwap", createdAt: NOW - 30 * HOUR };
    const { state, read } = setup({ knownPool: (mint) => (mint === MINT ? known : null) });
    const price = await read(MINT);
    expect(state.calls).toEqual(["candles BHGZ minute/15 x192"]);
    expect(price.pool).toEqual(known);
    await read(OTHER);
    expect(state.calls.slice(1)).toEqual(["pools BCem", "candles 7pkb hour/1 x168"]);
  });

  it("says so when the source lists no pool for the token, and asks again after ten minutes", async () => {
    const { state, read } = setup({ pools: () => tokenAnswer([]) });
    const price = await read(MINT);
    expect(price).toEqual({ mint: MINT, status: "none", pool: null, plan: null, candles: [], dropped: 0, fetchedAt: START });
    expect(state.calls).toEqual(["pools 6eGW"]);
    state.t += 9 * MIN;
    await read(MINT);
    expect(state.calls).toHaveLength(1);
    state.t += 2 * MIN;
    await read(MINT);
    expect(state.calls).toEqual(["pools 6eGW", "pools 6eGW"]);
  });

  it("takes a token the source does not know for one without a pool", async () => {
    const { state, read } = setup({ pools: () => null });
    expect(await read(MINT)).toMatchObject({ status: "none", pool: null, candles: [] });
    expect(state.calls).toEqual(["pools 6eGW"]);
  });

  it("never covers a failing source with an old answer that there is no pool", async () => {
    let down = false;
    const { state, read } = setup({ pools: () => tokenAnswer([]), failing: () => down });
    await read(MINT);
    down = true;
    state.t += 11 * MIN;
    await expect(read(MINT)).rejects.toBeInstanceOf(MarketError);
  });

  it("shows a pool without trades in the period as found, with no candles", async () => {
    const { read } = setup({ candles: () => candleAnswer([]) });
    expect(await read(MINT)).toMatchObject({ status: "found", candles: [] });
  });

  it("reports how many rows of the answer it left out", async () => {
    const { read } = setup({ candles: () => candleAnswer([...climb(3), "junk", null]) });
    expect(await read(MINT)).toMatchObject({ dropped: 2 });
  });

  it("makes one reading for visitors who ask at the same moment", async () => {
    const { state, read } = setup();
    const [a, b, c] = await Promise.all([read(MINT), read(MINT), read(MINT)]);
    expect(state.calls).toHaveLength(2);
    expect(a).toBe(b);
    expect(b).toBe(c);
  });

  it("keeps every token's history apart", async () => {
    const { read } = setup();
    const [a, b] = await Promise.all([read(MINT), read(OTHER)]);
    expect(a.mint).toBe(MINT);
    expect(b.mint).toBe(OTHER);
    expect((await read(MINT)).mint).toBe(MINT);
  });

  it("never asks the source more often in a minute than its budget, and says when to come back", async () => {
    const { state, read } = setup({ callsPerMinute: 2 });
    await read(MINT);
    state.t += 50_000;
    const refused = await read(OTHER).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(PriceBusyError);
    expect((refused as PriceBusyError).retryAfter).toBe(10);
    expect(state.calls).toHaveLength(2);
    // Being turned away is not a failure of the source, which would be left alone for thirty seconds: ten seconds on, the reading goes through.
    state.t += 10_000;
    expect((await read(OTHER)).status).toBe("found");
    expect(state.calls).toHaveLength(4);
  });

  it("keeps what one request found when the budget stops the second", async () => {
    const { state, read } = setup({ callsPerMinute: 1 });
    await expect(read(MINT)).rejects.toBeInstanceOf(PriceBusyError);
    expect(state.calls).toEqual(["pools 6eGW"]);
    state.t += MIN;
    await read(MINT);
    expect(state.calls).toEqual(["pools 6eGW", "candles 7pkb hour/1 x168"]);
  });

  it("serves the last history while the budget is used up", async () => {
    const { state, read } = setup({ callsPerMinute: 2 });
    await read(MINT);
    state.t += 6 * MIN;
    await read(OTHER);
    const stale = await read(MINT);
    expect(stale.fetchedAt).toBe(START);
    expect(state.calls).toHaveLength(4);
  });

  it("sends nothing while the count it shares with the trending list has no room, and passes on how long to wait", async () => {
    const shared = { wait: 17, counted: 0 };
    const budget: CallBudget = { wait: () => shared.wait, count: () => void (shared.counted += 1), pause: () => {} };
    const { state, read } = setup({ budget, callsPerMinute: 2 });
    const refused = await read(MINT).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(PriceBusyError);
    expect((refused as PriceBusyError).retryAfter).toBe(17);
    expect(state.calls).toEqual([]);
    expect(shared.counted).toBe(0);
    // Being turned away used up neither of the reader's own two calls: both requests of a first reading go out.
    shared.wait = 0;
    expect((await read(MINT)).status).toBe("found");
    expect(state.calls).toHaveLength(2);
    expect(shared.counted).toBe(2);
  });

  it("waits for whichever is longer, its own budget or the shared count, and counts no call that it did not send", async () => {
    const shared = { wait: 0, counted: 0 };
    const budget: CallBudget = { wait: () => shared.wait, count: () => void (shared.counted += 1), pause: () => {} };
    const { state, read } = setup({ budget, callsPerMinute: 1 });
    const retryAfter = async () => ((await read(MINT).catch((e: unknown) => e)) as PriceBusyError).retryAfter;
    // The first request goes out, and the reader's own minute is full for the second.
    expect(await retryAfter()).toBe(60);
    state.t += 30_000;
    shared.wait = 45;
    expect(await retryAfter()).toBe(45);
    shared.wait = 10;
    expect(await retryAfter()).toBe(30);
    expect(state.calls).toEqual(["pools 6eGW"]);
    expect(shared.counted).toBe(1);
  });

  it("pauses the shared count as well when the source says it is asked too often", async () => {
    const paused: number[] = [];
    const budget: CallBudget = { wait: () => 0, count: () => {}, pause: (ms) => void paused.push(ms) };
    const { read } = setup({ budget, limited: () => true });
    await expect(read(MINT)).rejects.toBeInstanceOf(PriceBusyError);
    expect(paused).toEqual([60_000]);
  });

  it("covers a failing source with the last history for at most an hour", async () => {
    let down = false;
    const { state, read } = setup({ failing: () => down });
    await read(MINT);
    down = true;
    state.t += 30 * MIN;
    expect((await read(MINT)).fetchedAt).toBe(START);
    state.t += 31 * MIN;
    await expect(read(MINT)).rejects.toBeInstanceOf(MarketError);
  });

  it("leaves a failing source alone for thirty seconds", async () => {
    let down = true;
    const { state, read } = setup({ failing: () => down });
    await expect(read(MINT)).rejects.toBeInstanceOf(MarketError);
    await expect(read(MINT)).rejects.toBeInstanceOf(MarketError);
    expect(state.calls).toEqual(["pools 6eGW"]);
    down = false;
    state.t += 31_000;
    expect((await read(MINT)).status).toBe("found");
  });

  it("pauses for a minute when the source says it is asked too often, for every token", async () => {
    let limited = true;
    const { state, read } = setup({ limited: () => limited });
    const refused = await read(MINT).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(PriceBusyError);
    expect((refused as PriceBusyError).retryAfter).toBe(60);
    limited = false;
    state.t += 45_000;
    const still = await read(OTHER).catch((e: unknown) => e);
    expect(still).toBeInstanceOf(PriceBusyError);
    expect((still as PriceBusyError).retryAfter).toBe(15);
    expect(state.calls).toEqual(["pools 6eGW"]);
    state.t += 15_000;
    expect((await read(OTHER)).status).toBe("found");
  });

  it("asks for the pools again when the source no longer knows the pool it named", async () => {
    let gone = true;
    const { state, read } = setup({ candles: (_pool, mint) => (gone ? null : candleAnswer(climb(3), mint)) });
    await expect(read(MINT)).rejects.toBeInstanceOf(MarketError);
    gone = false;
    state.t += 31_000;
    await read(MINT);
    expect(state.calls).toEqual(["pools 6eGW", "candles 7pkb hour/1 x168", "pools 6eGW", "candles 7pkb hour/1 x168"]);
  });

  it("does not pass on what the source said when it fails", async () => {
    const { read } = setup({ failing: () => true });
    const err = (await read(MINT).catch((e: unknown) => e)) as Error;
    expect(err).toBeInstanceOf(MarketError);
    expect(err.message).toBe("The price history could not be read from GeckoTerminal just now.");
    expect(err.message).not.toContain("secret");
  });

  it("hands what went wrong to the server's log, and nothing when it was only told to wait", async () => {
    const seen: unknown[] = [];
    const failing = setup({ candles: () => candleAnswer(climb(3), OTHER), report: (err) => seen.push(err) });
    await expect(failing.read(MINT)).rejects.toBeInstanceOf(MarketError);
    expect(seen).toHaveLength(1);
    expect((seen[0] as Error).message).toMatch(/another token/);

    const busy = setup({ callsPerMinute: 0, report: (err) => seen.push(err) });
    await expect(busy.read(MINT)).rejects.toBeInstanceOf(PriceBusyError);
    expect(seen).toHaveLength(1);
  });

  it("treats candles for another token as a failure", async () => {
    const { read } = setup({ candles: () => candleAnswer(climb(3), OTHER) });
    await expect(read(MINT)).rejects.toBeInstanceOf(MarketError);
  });

  it("remembers a limited number of tokens", async () => {
    const mints = [MINT, OTHER, WSOL];
    const { state, read } = setup({ maxTokens: 2 });
    for (const m of mints) await read(m);
    expect(state.calls).toHaveLength(6);
    // The first token was pushed out by the third, so it is read in full again. The newest is still held.
    await read(WSOL);
    expect(state.calls).toHaveLength(6);
    await read(MINT);
    expect(state.calls).toHaveLength(8);
  });
});

describe("trendingPool", () => {
  const pool: MarketPool = { address: POOL_B, pair: "AMBR / SOL", dex: "PumpSwap", createdAt: null };
  const list = { tokens: [{ mint: OTHER, pool: { ...pool, address: POOL_A } }, { mint: MINT, pool }], fetchedAt: START };

  it("names the pool the trending list gives for a token", () => {
    expect(trendingPool(list, MINT, START + MIN)).toEqual(pool);
    expect(trendingPool(list, OTHER, START + MIN)?.address).toBe(POOL_A);
  });

  it("knows nothing about a token that is not on the list, or before any list was read", () => {
    expect(trendingPool(list, WSOL, START + MIN)).toBeNull();
    expect(trendingPool(null, MINT, START + MIN)).toBeNull();
  });

  it("stops using a list that is more than an hour old", () => {
    expect(trendingPool(list, MINT, START + 60 * MIN)).toEqual(pool);
    expect(trendingPool(list, MINT, START + 60 * MIN + 1)).toBeNull();
  });
});
