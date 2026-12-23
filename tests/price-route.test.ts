import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PriceHistory } from "@/lib/market/price";
import { PriceBusyError } from "@/lib/market/price";
import { MarketError } from "@/lib/market/reader";
import { climb, MINT, POOL_A } from "./support/market-answers";

const getPriceHistory = vi.fn();
vi.mock("@/lib/market/geckoterminal", () => ({ getPriceHistory: (mint: string) => getPriceHistory(mint) }));

const { GET } = await import("@/app/api/token/[mint]/price/route");
const { REQUEST_LIMITS } = await import("@/lib/server/respond");

const T = 1_766_000_000_000;
const history = (over: Partial<PriceHistory> = {}): PriceHistory => ({
  mint: MINT,
  status: "found",
  pool: { address: POOL_A, pair: "AMBR / SOL", dex: "Orca", createdAt: null },
  plan: { step: 3600, span: 168 * 3600, stepLabel: "1 hour", spanLabel: "7 days" },
  candles: climb(3).reverse(),
  dropped: 0,
  fetchedAt: T,
  ...over,
});

let n = 0;
/** Every test asks from an address of its own, so one test's requests do not count against another's limit. */
const ask = (mint: string = MINT, ip = `10.2.0.${++n}`) =>
  GET(new Request(`http://localhost/api/token/${mint}/price`, { headers: { "x-forwarded-for": ip } }) as never, { params: Promise.resolve({ mint }) } as never);

beforeEach(() => {
  getPriceHistory.mockReset();
  vi.restoreAllMocks();
  vi.spyOn(Date, "now").mockReturnValue(T);
});

describe("GET /api/token/[mint]/price", () => {
  it("answers with the history, the pool it is from, when it was read and whose figures they are", async () => {
    getPriceHistory.mockResolvedValue(history());
    const res = await ask();
    expect(res.status).toBe(200);
    expect(getPriceHistory).toHaveBeenCalledWith(MINT);
    expect(await res.json()).toEqual({ ...history(), source: { name: "GeckoTerminal", url: "https://www.geckoterminal.com" } });
  });

  it("refuses anything that is not an address without asking the source", async () => {
    for (const bad of ["abc", "0x52908400098527886E0F7030069857D2E4169EE7", `${MINT}x`]) {
      const res = await ask(bad);
      expect(res.status, bad).toBe(400);
      expect((await res.json()).error.code).toBe("INVALID_INPUT");
    }
    expect(getPriceHistory).not.toHaveBeenCalled();
  });

  it("lets shared caches keep a history until it is five minutes old", async () => {
    getPriceHistory.mockResolvedValue(history());
    expect((await ask()).headers.get("cache-control")).toBe("public, s-maxage=300, stale-while-revalidate=900");
    getPriceHistory.mockResolvedValue(history({ fetchedAt: T - 60_000 }));
    expect((await ask()).headers.get("cache-control")).toBe("public, s-maxage=240, stale-while-revalidate=720");
  });

  it("lets shared caches keep an older history, which stands in for a source that cannot be asked, for half a minute only", async () => {
    getPriceHistory.mockResolvedValue(history({ fetchedAt: T - 20 * 60_000 }));
    expect((await ask()).headers.get("cache-control")).toBe("public, s-maxage=30, stale-while-revalidate=90");
    getPriceHistory.mockResolvedValue(history({ fetchedAt: T - 299_000 }));
    expect((await ask()).headers.get("cache-control")).toBe("public, s-maxage=30, stale-while-revalidate=90");
  });

  it("answers that there is no pool as an answer, not as an error", async () => {
    getPriceHistory.mockResolvedValue(history({ status: "none", pool: null, plan: null, candles: [] }));
    const res = await ask();
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe("none");
  });

  it("tells a visitor to wait when the readings for the minute are used up, and for how long", async () => {
    getPriceHistory.mockRejectedValue(new PriceBusyError(40));
    const res = await ask();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("retry-after")).toBe("40");
    expect(await res.json()).toEqual({ error: { code: "PROVIDER_LIMIT", message: "GeckoTerminal allows only a few readings a minute, and they are used up for the moment.", retryAfter: 40 } });
  });

  it("answers a failing source with a structured error that is not cached and says when to try again", async () => {
    getPriceHistory.mockRejectedValue(new MarketError("The price history could not be read from GeckoTerminal just now."));
    const res = await ask();
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("retry-after")).toBe("30");
    expect(await res.json()).toEqual({ error: { code: "PROVIDER_ERROR", message: "The price history could not be read from GeckoTerminal just now.", retryAfter: 30 } });
  });

  it("does not let an unexpected error's text reach the visitor", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getPriceHistory.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.5:443 with key abc123"));
    const res = await ask();
    const text = JSON.stringify(await res.json());
    expect(res.status).toBe(502);
    expect(text).not.toContain("10.0.0.5");
    expect(text).not.toContain("abc123");
    expect(text).toContain("GeckoTerminal");
  });

  it("gives one connection a budget per minute and leaves other connections alone", async () => {
    getPriceHistory.mockResolvedValue(history());
    for (let i = 0; i < REQUEST_LIMITS.price; i += 1) expect((await ask(MINT, "10.8.8.8")).status).toBe(200);
    const over = await ask(MINT, "10.8.8.8");
    expect(over.status).toBe(429);
    expect((await over.json()).error.code).toBe("RATE_LIMITED");
    expect(getPriceHistory).toHaveBeenCalledTimes(REQUEST_LIMITS.price);
    expect((await ask(MINT, "10.8.8.9")).status).toBe(200);
  });
});
