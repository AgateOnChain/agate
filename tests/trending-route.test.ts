import { beforeEach, describe, expect, it, vi } from "vitest";
import { MarketError } from "@/lib/market/reader";
import type { TrendingToken } from "@/lib/market/trending";

const getTrending = vi.fn();
vi.mock("@/lib/market/geckoterminal", () => ({ getTrending: () => getTrending() }));

const { GET } = await import("@/app/api/trending/route");
const { REQUEST_LIMITS } = await import("@/lib/server/respond");

const token = { rank: 1, mint: "A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS", name: "Zcash", symbol: "ZEC" } as TrendingToken;
let n = 0;
/** Every test asks from an address of its own, so one test's requests do not count against another's limit. */
const ask = (ip = `10.1.0.${++n}`) => GET(new Request("http://localhost/api/trending", { headers: { "x-forwarded-for": ip } }));

beforeEach(() => {
  getTrending.mockReset();
  vi.restoreAllMocks();
});

describe("GET /api/trending", () => {
  it("answers with the list, when it was read and where it is from", async () => {
    getTrending.mockResolvedValue({ tokens: [token], fetchedAt: 1_766_000_000_000 });
    const res = await ask();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ tokens: [token], fetchedAt: 1_766_000_000_000, source: { name: "GeckoTerminal", url: "https://www.geckoterminal.com/solana/pools" }, window: "1h" });
  });

  it("lets shared caches keep the answer for five minutes", async () => {
    getTrending.mockResolvedValue({ tokens: [token], fetchedAt: 1 });
    expect((await ask()).headers.get("cache-control")).toBe("public, s-maxage=300, stale-while-revalidate=900");
  });

  it("answers a failing source with a structured error that is not cached and says when to try again", async () => {
    getTrending.mockRejectedValue(new MarketError());
    const res = await ask();
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("retry-after")).toBe("30");
    expect(await res.json()).toEqual({ error: { code: "PROVIDER_ERROR", message: "The trending list could not be read from GeckoTerminal just now.", retryAfter: 30 } });
  });

  it("does not let an unexpected error's text reach the visitor", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getTrending.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.5:443 with key abc123"));
    const res = await ask();
    const text = JSON.stringify(await res.json());
    expect(res.status).toBe(502);
    expect(text).not.toContain("10.0.0.5");
    expect(text).not.toContain("abc123");
    expect(text).toContain("GeckoTerminal");
  });

  it("gives one connection a budget per minute and leaves other connections alone", async () => {
    getTrending.mockResolvedValue({ tokens: [token], fetchedAt: 1 });
    for (let i = 0; i < REQUEST_LIMITS.trending; i += 1) expect((await ask("10.9.9.9")).status).toBe(200);
    const over = await ask("10.9.9.9");
    expect(over.status).toBe(429);
    expect((await over.json()).error.code).toBe("RATE_LIMITED");
    expect(getTrending).toHaveBeenCalledTimes(REQUEST_LIMITS.trending);
    expect((await ask("10.9.9.10")).status).toBe(200);
  });
});
