import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A copy of Agate that answers lookups itself. The setting is read when the site is built, so every test
 * loads the code anew with the setting it is about.
 */
const WALLET = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const KEY = "AQAQAAAA";
const answer = vi.fn();
let n = 0;

beforeEach(() => {
  vi.resetModules();
  vi.doMock("@/partner/routes", () => ({ answer }));
  answer.mockReset().mockImplementation(async (question: string) => ({ status: 200, body: { hello: question } }));
  vi.stubEnv("NEXT_PUBLIC_OPEN_LOOKUPS", "1");
  vi.stubEnv("NEXT_PUBLIC_PARTNER_KEY", "");
  vi.stubEnv("PARTNER_URL", "");
});
afterEach(() => {
  vi.doUnmock("@/partner/routes");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const post = async (body: BodyInit, type = "text/plain") => {
  const { POST } = await import("@/app/ask/route");
  return POST(new Request("https://agate.example/ask", { method: "POST", headers: { "content-type": type, "x-forwarded-for": `10.6.0.${++n}` }, body }));
};

describe("the setting", () => {
  it("has to be switched on, and a partner's key wins over it", async () => {
    expect((await import("@/lib/private/mode")).OPEN_LOOKUPS).toBe(true);
    for (const [open, key] of [["", ""], ["0", ""], ["1", KEY], ["", KEY]]) {
      vi.resetModules();
      vi.stubEnv("NEXT_PUBLIC_OPEN_LOOKUPS", open);
      vi.stubEnv("NEXT_PUBLIC_PARTNER_KEY", key);
      expect((await import("@/lib/private/mode")).OPEN_LOOKUPS, `${open} ${key}`).toBe(false);
    }
  });

  it("is the only way to an open answer", async () => {
    vi.stubEnv("NEXT_PUBLIC_OPEN_LOOKUPS", "");
    expect((await post(`/api/account/${WALLET}`)).status).toBe(400);
    expect(answer).not.toHaveBeenCalled();
  });

  it("takes the promise of privacy out of the description of the site", async () => {
    expect((await import("@/lib/site")).SITE_DESCRIPTION).not.toMatch(/without anyone learning/);
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_OPEN_LOOKUPS", "");
    expect((await import("@/lib/site")).SITE_DESCRIPTION).toMatch(/without anyone learning/);
  });
});

describe("an open lookup", () => {
  it("goes the whole way, with the wallet in the body and in no address", async () => {
    const sent: { url: string; type: string | null }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const type = new Headers(init.headers).get("content-type");
      sent.push({ url, type });
      return post(init.body as string, type ?? "");
    });
    const { getJson } = await import("@/lib/client/api");
    expect(await getJson(`/api/account/${WALLET}`)).toEqual({ hello: `/api/account/${WALLET}` });
    expect(sent).toEqual([{ url: "/ask", type: "text/plain" }]);
  });

  it("carries a refusal back as it is, pause included", async () => {
    const body = { error: { code: "PROVIDER_LIMIT", message: "Busy.", retryAfter: 12 } };
    answer.mockResolvedValue({ status: 503, body });
    const res = await post(`/api/account/${WALLET}`);
    expect([res.status, res.headers.get("cache-control"), await res.json()]).toEqual([503, "no-store", body]);
  });

  it("answers nothing that is not a question", async () => {
    expect((await post("")).status).toBe(400);
    expect((await post("x".repeat(20_000))).status).toBe(400);
    expect((await post(`/api/account/${WALLET}`, "message/ohttp-req")).status).toBe(400);
    expect(answer).not.toHaveBeenCalled();
  });

  it("writes a failure down without the wallet", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    answer.mockRejectedValue(new Error(`no answer about ${WALLET}`));
    expect((await post(`/api/account/${WALLET}`)).status).toBe(502);
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain(WALLET);
  });
});
