import { describe, expect, it, vi } from "vitest";
import { candlePlan } from "@/lib/market/candles";
import { fetchPoolCandles, fetchTokenPools, fetchTrendingPage } from "@/lib/market/geckoterminal";
import { SourceLimitError, SourceRefusedError } from "@/lib/market/budget";
import { MINT, NOW, POOL_A } from "./support/market-answers";

/** The one place Agate asks a market data source for anything. */

const answer = (body: unknown, status = 200) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("fetchTrendingPage", () => {
  it("asks GeckoTerminal for the pools trending on Solana in the last hour, with their tokens", async () => {
    const fetcher = vi.fn(async () => answer({ data: [] }));
    await fetchTrendingPage(2, fetcher as unknown as typeof fetch);
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?duration=1h&include=base_token&page=2");
    expect(new Headers(init.headers).get("accept")).toBe("application/json");
  });

  it("sends nothing about the visitor or the site: no cookies, no referrer, no key", async () => {
    const fetcher = vi.fn(async () => answer({ data: [] }));
    await fetchTrendingPage(1, fetcher as unknown as typeof fetch);
    const init = (fetcher.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.method ?? "GET").toBe("GET");
    expect(init.body).toBeUndefined();
    expect(init.credentials).toBe("omit");
    expect(init.referrerPolicy).toBe("no-referrer");
    expect([...new Headers(init.headers).keys()]).toEqual(["accept"]);
    expect(init.cache).toBe("no-store");
  });

  it("returns the parsed answer", async () => {
    const body = { data: [{ id: "solana_x" }], included: [] };
    expect(await fetchTrendingPage(1, (async () => answer(body)) as unknown as typeof fetch)).toEqual(body);
  });

  it("says so when the source answers that it is asked too often", async () => {
    await expect(fetchTrendingPage(1, (async () => answer({ data: [] }, 429)) as unknown as typeof fetch)).rejects.toBeInstanceOf(SourceLimitError);
  });

  it("says so when the source turns the server away", async () => {
    for (const status of [401, 402, 403]) {
      await expect(fetchTrendingPage(1, (async () => answer({ data: [] }, status)) as unknown as typeof fetch), String(status)).rejects.toBeInstanceOf(SourceRefusedError);
    }
  });

  it("takes any other status but success for a failure", async () => {
    for (const status of [301, 404, 500, 503]) {
      await expect(fetchTrendingPage(1, (async () => answer({ data: [] }, status)) as unknown as typeof fetch), String(status)).rejects.not.toBeInstanceOf(SourceLimitError);
      await expect(fetchTrendingPage(1, (async () => answer({ data: [] }, status)) as unknown as typeof fetch), String(status)).rejects.toThrow(/status/);
    }
  });

  it("takes a body that is not JSON for a failure", async () => {
    await expect(fetchTrendingPage(1, (async () => answer("<html>busy</html>")) as unknown as typeof fetch)).rejects.toThrow();
  });

  it("refuses an answer far larger than a page of pools could be", async () => {
    const huge = JSON.stringify({ data: [], padding: "x".repeat(2_100_000) });
    await expect(fetchTrendingPage(1, (async () => answer(huge)) as unknown as typeof fetch)).rejects.toThrow(/large/);
    const declared = new Response("{}", { status: 200, headers: { "content-length": "9000000" } });
    await expect(fetchTrendingPage(1, (async () => declared) as unknown as typeof fetch)).rejects.toThrow(/large/);
  });

  it("refuses a page number that is not a small whole number, before anything is sent", async () => {
    const fetcher = vi.fn(async () => answer({ data: [] }));
    for (const page of [0, -1, 1.5, 11, Number.NaN, Number.POSITIVE_INFINITY, "2&x=1" as unknown as number]) {
      await expect(fetchTrendingPage(page, fetcher as unknown as typeof fetch), String(page)).rejects.toThrow();
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("gives up when the source does not answer in time", async () => {
    const hanging = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(init.signal?.reason ?? new Error("aborted")));
      })) as unknown as typeof fetch;
    const started = Date.now();
    await expect(fetchTrendingPage(1, hanging, 30)).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

const HOURLY = candlePlan(null, NOW);
const BASE = "https://api.geckoterminal.com/api/v2/networks/solana";
type Fetcher = typeof fetch;
/** Every request this module can make, each with valid arguments. */
const REQUESTS: [string, (fetcher: Fetcher, timeoutMs?: number) => Promise<unknown>][] = [
  ["a page of trending pools", (f, ms) => fetchTrendingPage(1, f, ms)],
  ["a token's pools", (f, ms) => fetchTokenPools(MINT, f, ms)],
  ["a pool's candles", (f, ms) => fetchPoolCandles(POOL_A, MINT, HOURLY, f, ms)],
];

describe("every request to the market source", () => {
  it.each(REQUESTS)("for %s goes to GeckoTerminal's Solana interface and nowhere else", async (_name, send) => {
    const fetcher = vi.fn(async () => answer({ data: [] }));
    await send(fetcher as unknown as Fetcher);
    expect(fetcher).toHaveBeenCalledOnce();
    const url = new URL((fetcher.mock.calls[0] as unknown as [string])[0]);
    expect(url.origin).toBe("https://api.geckoterminal.com");
    expect(url.pathname.startsWith("/api/v2/networks/solana/")).toBe(true);
  });

  it.each(REQUESTS)("for %s sends nothing about the visitor or the site: no cookies, no referrer, no key", async (_name, send) => {
    const fetcher = vi.fn(async () => answer({ data: [] }));
    await send(fetcher as unknown as Fetcher);
    const init = (fetcher.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.method ?? "GET").toBe("GET");
    expect(init.body).toBeUndefined();
    expect(init.credentials).toBe("omit");
    expect(init.referrerPolicy).toBe("no-referrer");
    expect([...new Headers(init.headers).keys()]).toEqual(["accept"]);
    expect(init.cache).toBe("no-store");
  });

  it.each(REQUESTS)("for %s refuses an answer far larger than it could be, and one that is not JSON", async (_name, send) => {
    const huge = JSON.stringify({ data: [], padding: "x".repeat(2_100_000) });
    await expect(send((async () => answer(huge)) as unknown as Fetcher)).rejects.toThrow(/large/);
    const declared = new Response("{}", { status: 200, headers: { "content-length": "9000000" } });
    await expect(send((async () => declared) as unknown as Fetcher)).rejects.toThrow(/large/);
    await expect(send((async () => answer("<html>busy</html>")) as unknown as Fetcher)).rejects.toThrow();
  });

  it.each(REQUESTS)("for %s gives up when the source does not answer in time", async (_name, send) => {
    const hanging = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(init.signal?.reason ?? new Error("aborted")));
      })) as unknown as Fetcher;
    const started = Date.now();
    await expect(send(hanging, 30)).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe("fetchTokenPools", () => {
  it("asks for the token together with its pools", async () => {
    const fetcher = vi.fn(async () => answer({ data: { id: `solana_${MINT}` } }));
    expect(await fetchTokenPools(MINT, fetcher as unknown as Fetcher)).toEqual({ data: { id: `solana_${MINT}` } });
    expect((fetcher.mock.calls[0] as unknown as [string])[0]).toBe(`${BASE}/tokens/${MINT}?include=top_pools`);
  });

  it("answers null for a token the source does not know", async () => {
    const unknown = answer({ errors: [{ status: "404", title: "Not Found" }] }, 404);
    expect(await fetchTokenPools(MINT, (async () => unknown) as unknown as Fetcher)).toBeNull();
  });

  it("says so when the source answers that it is asked too often", async () => {
    await expect(fetchTokenPools(MINT, (async () => answer({}, 429)) as unknown as Fetcher)).rejects.toBeInstanceOf(SourceLimitError);
  });

  it("takes any other status for a failure", async () => {
    for (const status of [301, 400, 403, 500, 503]) {
      const failed = fetchTokenPools(MINT, (async () => answer({ data: {} }, status)) as unknown as Fetcher);
      await expect(failed, String(status)).rejects.toThrow(/status/);
      await expect(failed, String(status)).rejects.not.toBeInstanceOf(SourceLimitError);
    }
  });

  it("refuses anything but a Solana address, before anything is sent", async () => {
    const fetcher = vi.fn(async () => answer({ data: {} }));
    for (const mint of ["", "abc", "../trending_pools", `${MINT}?include=x`, `${MINT}/../x`, ` ${MINT}`, 5 as unknown as string]) {
      await expect(fetchTokenPools(mint, fetcher as unknown as Fetcher), String(mint)).rejects.toThrow();
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("fetchPoolCandles", () => {
  it("asks for the pool's candles in US dollars, priced for the token", async () => {
    const fetcher = vi.fn(async () => answer({ data: { attributes: { ohlcv_list: [] } } }));
    await fetchPoolCandles(POOL_A, MINT, HOURLY, fetcher as unknown as Fetcher);
    await fetchPoolCandles(POOL_A, MINT, candlePlan(NOW - 3600, NOW), fetcher as unknown as Fetcher);
    const urls = fetcher.mock.calls.map((c) => (c as unknown as [string])[0]);
    expect(urls).toEqual([
      `${BASE}/pools/${POOL_A}/ohlcv/hour?aggregate=1&limit=168&currency=usd&token=${MINT}`,
      `${BASE}/pools/${POOL_A}/ohlcv/minute?aggregate=5&limit=96&currency=usd&token=${MINT}`,
    ]);
  });

  it("answers null for a pool the source does not know", async () => {
    expect(await fetchPoolCandles(POOL_A, MINT, HOURLY, (async () => answer({ errors: [] }, 404)) as unknown as Fetcher)).toBeNull();
  });

  it("says so when the source answers that it is asked too often, and takes any other status for a failure", async () => {
    await expect(fetchPoolCandles(POOL_A, MINT, HOURLY, (async () => answer({}, 429)) as unknown as Fetcher)).rejects.toBeInstanceOf(SourceLimitError);
    for (const status of [301, 400, 500]) {
      await expect(fetchPoolCandles(POOL_A, MINT, HOURLY, (async () => answer({}, status)) as unknown as Fetcher), String(status)).rejects.toThrow(/status/);
    }
  });

  it("refuses addresses and candle plans it could not mean, before anything is sent", async () => {
    const fetcher = vi.fn(async () => answer({ data: {} }));
    const f = fetcher as unknown as Fetcher;
    for (const bad of ["", "abc", `${POOL_A}/../x`, `${POOL_A}?x=1`]) {
      await expect(fetchPoolCandles(bad, MINT, HOURLY, f), `pool ${bad}`).rejects.toThrow();
      await expect(fetchPoolCandles(POOL_A, bad, HOURLY, f), `mint ${bad}`).rejects.toThrow();
    }
    const plans = [
      { ...HOURLY, timeframe: "week" },
      { ...HOURLY, timeframe: "hour&currency=token" },
      { ...HOURLY, aggregate: 7 },
      { ...HOURLY, aggregate: "1&x=1" },
      { ...HOURLY, limit: 0 },
      { ...HOURLY, limit: 1001 },
      { ...HOURLY, limit: 1.5 },
      { ...HOURLY, limit: "10&x=1" },
    ];
    for (const plan of plans) await expect(fetchPoolCandles(POOL_A, MINT, plan as unknown as typeof HOURLY, f), JSON.stringify(plan)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
