import { afterEach, describe, expect, it, vi } from "vitest";
import { KEYED_CALLS_PER_MINUTE, marketAccess } from "@/lib/market/access";
import { fetchTrendingPage } from "@/lib/market/geckoterminal";

/** Whether the market source is asked without a key or with the server's own. */

describe("marketAccess", () => {
  it("asks GeckoTerminal without a key: five calls a minute, three of them for price histories", () => {
    expect(marketAccess({})).toEqual({ base: "https://api.geckoterminal.com/api/v2/networks/solana", headers: {}, keyed: false, callsPerMinute: 5, priceCallsPerMinute: 3 });
    expect(marketAccess({ COINGECKO_API_KEY: "  " }).keyed).toBe(false);
  });

  it("asks CoinGecko with a key, in a header and never in the address", () => {
    const access = marketAccess({ COINGECKO_API_KEY: " CG-made-up \n" });
    expect(access).toEqual({
      base: "https://api.coingecko.com/api/v3/onchain/networks/solana",
      headers: { "x-cg-demo-api-key": "CG-made-up" },
      keyed: true,
      callsPerMinute: KEYED_CALLS_PER_MINUTE,
      priceCallsPerMinute: KEYED_CALLS_PER_MINUTE - 2,
    });
    expect(access.base).not.toContain("CG-made-up");
  });

  it("goes to the paid host with a paid key", () => {
    const access = marketAccess({ COINGECKO_API_KEY: "CG-made-up", COINGECKO_API_PLAN: "Pro" });
    expect(access.base).toBe("https://pro-api.coingecko.com/api/v3/onchain/networks/solana");
    expect(access.headers).toEqual({ "x-cg-pro-api-key": "CG-made-up" });
  });

  it("takes the plan's own limit, and nothing that is not a sensible number", () => {
    const calls = (n: string) => marketAccess({ COINGECKO_API_KEY: "k", COINGECKO_CALLS_PER_MINUTE: n }).callsPerMinute;
    expect(calls("250")).toBe(250);
    expect(calls("100000")).toBe(500);
    for (const odd of ["0", "-5", "2.5", "many", ""]) expect(calls(odd), odd).toBe(KEYED_CALLS_PER_MINUTE);
    // A setting without a key changes nothing: the keyless limit is the source's, not Agate's.
    expect(marketAccess({ COINGECKO_CALLS_PER_MINUTE: "250" }).callsPerMinute).toBe(5);
    expect(marketAccess({ COINGECKO_API_KEY: "k", COINGECKO_CALLS_PER_MINUTE: "1" }).priceCallsPerMinute).toBe(1);
  });
});

describe("a request with a key", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("asks the same question of CoinGecko and sends the key as a header", async () => {
    vi.stubEnv("COINGECKO_API_KEY", "CG-made-up");
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ data: [] }), { headers: { "content-type": "application/json" } }));
    await fetchTrendingPage(2, fetcher as unknown as typeof fetch);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.coingecko.com/api/v3/onchain/networks/solana/trending_pools?duration=1h&include=base_token&page=2");
    const headers = new Headers(init.headers);
    expect([...headers.keys()].sort()).toEqual(["accept", "x-cg-demo-api-key"]);
    expect(headers.get("x-cg-demo-api-key")).toBe("CG-made-up");
    expect(init.credentials).toBe("omit");
    expect(init.referrerPolicy).toBe("no-referrer");
  });
});
