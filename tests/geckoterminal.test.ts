import { describe, expect, it, vi } from "vitest";
import { fetchTrendingPage } from "@/lib/market/geckoterminal";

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

  it("takes any status but success for a failure", async () => {
    for (const status of [301, 404, 429, 500, 503]) {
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
