import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { SourceLimitError } from "@/lib/market/budget";
import { PriceBusyError } from "@/lib/market/price";
import { MarketError } from "@/lib/market/reader";
import { createMarketSource } from "@/lib/market/source";
import { candleAnswer, climb, MINT, NOW, pool, POOL_A, POOL_C, tokenAnswer, WSOL } from "./support/market-answers";

/** A made-up answer in the shape of the source's: twenty pools that hold eleven tokens. `trending.test.ts` says what is in it. */
const sample = JSON.parse(readFileSync(fileURLToPath(new URL("./fixtures/market/trending-sample.json", import.meta.url)), "utf8")) as { data: unknown[]; included: unknown[] };
/** That answer cut into pages of the given numbers of pools. */
const cut = (...sizes: number[]) => {
  let from = 0;
  return sizes.map((n) => ({ data: sample.data.slice(from, (from += n)), included: sample.included }));
};

/** Two tokens the made-up trending list does not hold. */
const UNLISTED = "9Dhqtq7pJ2c1qX4XqVh3vV8R5m2wQy6Tn1Zb4Kc7LpWd";
const UNLISTED_2 = "H2bVAfK3ZaXH4yZ15JMc1JNPHJhMc3cHgpnd9w7Hpa29";

const MIN = 60_000;
const START = NOW * 1000;

type Kind = "page" | "pools" | "candles";

interface Over {
  /** The pages of the trending list. Defaults to one page that holds the whole list. */
  pages?: unknown[];
  /** What the source does with a request: answer it, fail, or say that it is asked too often. */
  source?: (kind: Kind) => "ok" | "fail" | "limit";
}

function setup(over: Over = {}) {
  const state = { t: START, calls: [] as string[], sent: [] as { t: number; kind: Kind; limited: boolean }[], reported: [] as unknown[] };
  const pages = over.pages ?? [sample];
  const send = (kind: Kind, label: string) => {
    const outcome = over.source?.(kind) ?? "ok";
    state.calls.push(label);
    state.sent.push({ t: state.t, kind, limited: outcome === "limit" });
    if (outcome === "limit") throw new SourceLimitError();
    if (outcome === "fail") throw new Error("upstream said: 500");
  };
  const market = createMarketSource({
    now: () => state.t,
    report: (err) => void state.reported.push(err),
    async fetchPage(page) {
      send("page", `page ${page}`);
      return pages[page - 1] ?? { data: [], included: [] };
    },
    async fetchPools(mint) {
      send("pools", `pools ${mint.slice(0, 4)}`);
      // If the source were asked, it would name another pool than the trending list does.
      return tokenAnswer([pool({ address: POOL_C, base: mint, quote: WSOL })], undefined, mint);
    },
    async fetchCandles(poolAddress, mint, plan) {
      send("candles", `candles ${poolAddress.slice(0, 4)}`);
      return candleAnswer(climb(24, plan.step, Math.floor(state.t / 1000)), mint);
    },
  });
  return { state, market };
}

const refusal = async (reading: Promise<unknown>) => (await reading.catch((e: unknown) => e)) as PriceBusyError;

describe("everything Agate asks of the market source", () => {
  it("draws the pool the trending list names for a token, and saves the request for its pools", async () => {
    const { state, market } = setup();
    expect((await market.getTrending()).tokens[0]).toMatchObject({ mint: MINT, pool: { address: POOL_A } });
    const price = await market.getPriceHistory(MINT);
    expect(price.pool?.address).toBe(POOL_A);
    expect(state.calls).toEqual(["page 1", "candles 7pkb"]);
  });

  it("asks the source for a token's pools when the list does not hold the token, or was never read", async () => {
    const { state, market } = setup();
    expect((await market.getPriceHistory(MINT)).pool?.address).toBe(POOL_C);
    state.t += MIN;
    await market.getTrending();
    expect((await market.getPriceHistory(UNLISTED)).pool?.address).toBe(POOL_C);
    expect(state.calls).toEqual(["pools 6eGW", "candles FVeC", "page 1", "pools 9Dhq", "candles FVeC"]);
  });

  it("counts the list's calls and the price histories' together, and stops at five in a minute", async () => {
    const { state, market } = setup({ pages: cut(2, 4, 14) });
    await market.getTrending();
    await market.getPriceHistory(UNLISTED);
    expect(state.calls).toEqual(["page 1", "page 2", "page 3", "pools 9Dhq", "candles FVeC"]);

    state.t += 20_000;
    const refused = await refusal(market.getPriceHistory(UNLISTED_2));
    expect(refused).toBeInstanceOf(PriceBusyError);
    expect(refused.retryAfter).toBe(40);
    expect(state.calls).toHaveLength(5);

    state.t += 40_000;
    expect((await market.getPriceHistory(UNLISTED_2)).status).toBe("found");
    expect(state.calls).toHaveLength(7);
  });

  it("leaves the list two calls of the five: price histories take three at most, and the list shows the pages it could read", async () => {
    const { state, market } = setup({ pages: cut(2, 4, 14) });
    await market.getPriceHistory(UNLISTED);
    expect(await refusal(market.getPriceHistory(UNLISTED_2))).toBeInstanceOf(PriceBusyError);
    const list = await market.getTrending();
    expect(state.calls).toEqual(["pools 9Dhq", "candles FVeC", "pools H2bV", "page 1", "page 2"]);
    expect(list.tokens.length).toBeGreaterThan(0);
    expect(list.tokens.length).toBeLessThan(10);
  });

  it("asks nothing for a minute after the source told a price reading that it is asked too often", async () => {
    let limited = true;
    const { state, market } = setup({ source: () => (limited ? "limit" : "ok") });
    expect((await refusal(market.getPriceHistory(UNLISTED))).retryAfter).toBe(60);
    limited = false;
    state.t += 45_000;
    await expect(market.getTrending()).rejects.toBeInstanceOf(MarketError);
    expect(state.calls).toEqual(["pools 9Dhq"]);
    // The list's own reader waits thirty seconds after a reading that did not work, and by then the pause is over.
    state.t += 30_000;
    expect((await market.getTrending()).tokens).toHaveLength(10);
    expect(state.calls).toEqual(["pools 9Dhq", "page 1"]);
  });

  it("asks nothing for a minute after the source told the list that it is asked too often", async () => {
    let limited = true;
    const { state, market } = setup({ source: () => (limited ? "limit" : "ok") });
    await expect(market.getTrending()).rejects.toBeInstanceOf(MarketError);
    limited = false;
    state.t += 45_000;
    const refused = await refusal(market.getPriceHistory(UNLISTED));
    expect(refused).toBeInstanceOf(PriceBusyError);
    expect(refused.retryAfter).toBe(15);
    expect(state.calls).toEqual(["page 1"]);
    state.t += 15_000;
    expect((await market.getPriceHistory(UNLISTED)).status).toBe("found");
  });

  it("hands what went wrong to the log, for the list and for a price history", async () => {
    const { state, market } = setup({ source: () => "fail" });
    await expect(market.getTrending()).rejects.toBeInstanceOf(MarketError);
    await expect(market.getPriceHistory(UNLISTED)).rejects.toBeInstanceOf(MarketError);
    expect(state.reported.map((err) => (err as Error).message)).toEqual(["upstream said: 500", "upstream said: 500"]);
  });

  it("says in the log when the list had to do without a page because the minute was used up", async () => {
    const { state, market } = setup({ pages: cut(2, 4, 14) });
    await market.getPriceHistory(UNLISTED);
    await refusal(market.getPriceHistory(UNLISTED_2));
    await market.getTrending();
    expect(state.reported.map((err) => (err as Error).message)).toEqual(["trending: no call left in this minute"]);
  });

  it("never sends more than five calls in any minute, three of them for prices, and none in the minute after it was told to pause", async () => {
    const visit = fc.oneof(
      fc.record({ kind: fc.constant("wait" as const), ms: fc.integer({ min: 0, max: 45_000 }) }),
      fc.record({ kind: fc.constant("trending" as const) }),
      fc.record({ kind: fc.constant("price" as const), mint: fc.constantFrom(MINT, UNLISTED, UNLISTED_2, POOL_A, WSOL) }),
    );
    const outcome = fc.constantFrom("ok" as const, "ok" as const, "ok" as const, "fail" as const, "limit" as const);
    await fc.assert(
      fc.asyncProperty(fc.array(visit, { minLength: 1, maxLength: 60 }), fc.array(outcome, { minLength: 1, maxLength: 12 }), fc.constantFrom([sample], cut(2, 4, 14), cut(2), []), async (visits, outcomes, pages) => {
        let n = 0;
        const { state, market } = setup({ pages, source: () => outcomes[n++ % outcomes.length] });
        for (const v of visits) {
          if (v.kind === "wait") state.t += v.ms;
          else if (v.kind === "trending") await market.getTrending().catch(() => null);
          else await market.getPriceHistory(v.mint).catch(() => null);
        }
        const { sent } = state;
        for (let i = 0; i < sent.length; i += 1) {
          const minute = sent.filter((call, j) => j >= i && call.t - sent[i].t < MIN);
          expect(minute.length).toBeLessThanOrEqual(5);
          if (sent[i].kind !== "page") expect(minute.filter((call) => call.kind !== "page").length).toBeLessThanOrEqual(3);
          if (sent[i].limited) expect(minute).toHaveLength(1);
        }
      }),
      { numRuns: 300 },
    );
  });
});
