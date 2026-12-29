import { afterEach, describe, expect, it, vi } from "vitest";
import recorded from "@/content/build-log.json";

const ask = async (ip: string) => {
  const { GET } = await import("@/app/api/commits/route");
  return GET(new Request("http://localhost/api/commits", { headers: { "x-forwarded-for": ip } }));
};

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/commits", () => {
  it("asks GitHub for what came after the recorded commit and lets shared caches keep the answer for ten minutes", async () => {
    vi.stubEnv("GITHUB_TOKEN", "");
    const fetched = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({ status: "identical", total_commits: 0, commits: [] }));
    vi.stubGlobal("fetch", fetched);
    const res = await ask("10.2.0.1");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, s-maxage=600, stale-while-revalidate=1800");
    expect((await res.json()).total).toBe(recorded.total);
    const [url, init] = fetched.mock.calls[0];
    expect(url).toBe(`https://api.github.com/repos/AgateOnChain/agate/compare/${recorded.at}...main?per_page=100&page=1`);
    expect(init.headers).not.toHaveProperty("authorization");
  });

  it("answers a refusal by GitHub with an error that is not cached and repeats nothing of it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => Response.json({ message: "API rate limit exceeded for 10.0.0.5" }, { status: 403 }));
    const res = await ask("10.2.0.2");
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).not.toMatch(/10\.0\.0\.5|rate limit/);
  });
});
