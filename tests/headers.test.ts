import { afterEach, describe, expect, it, vi } from "vitest";

/** What every answer of the site carries, read from the build configuration itself. */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** The headers of the one rule in next.config.ts, as the build would see them with this environment. */
async function headersWith(env: Record<string, string>): Promise<Map<string, string>> {
  vi.resetModules();
  vi.stubEnv("AGATE_ALLOW_INDEXING", "");
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  const config = (await import("../next.config")).default;
  const rules = await config.headers!();
  expect(rules).toHaveLength(1);
  expect(rules[0].source).toBe("/:path*");
  return new Map(rules[0].headers.map((h) => [h.key, h.value]));
}

describe("search engines", () => {
  it("are asked not to list a copy that was not switched on", async () => {
    const headers = await headersWith({});
    expect(headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });

  it("are let in by AGATE_ALLOW_INDEXING=1 and by nothing else", async () => {
    expect((await headersWith({ AGATE_ALLOW_INDEXING: "1" })).has("X-Robots-Tag")).toBe(false);
    expect((await headersWith({ AGATE_ALLOW_INDEXING: " 1 " })).has("X-Robots-Tag")).toBe(false);
    for (const value of ["0", "true", "yes", "on", "11", "1,0"]) {
      const headers = await headersWith({ AGATE_ALLOW_INDEXING: value });
      expect(headers.get("X-Robots-Tag"), value).toBe("noindex, nofollow");
    }
  });
});

describe("what a page may load", () => {
  it("is this server only, in every environment the site is served from", async () => {
    const environments: Record<string, string>[] = [{}, { AGATE_ALLOW_INDEXING: "1" }];
    for (const env of environments) {
      const headers = await headersWith(env);
      const policy = headers.get("Content-Security-Policy") ?? "";
      const directives = new Map(
        policy.split("; ").map((d) => [d.split(" ")[0], d.split(" ").slice(1)] as const),
      );
      expect(directives.get("default-src")).toEqual(["'self'"]);
      expect(directives.get("connect-src")).toEqual(["'self'"]);
      expect(directives.get("font-src")).toEqual(["'self'"]);
      expect(directives.get("img-src")).toEqual(["'self'", "blob:", "data:"]);
      expect(directives.get("frame-ancestors")).toEqual(["'none'"]);
      expect(directives.get("object-src")).toEqual(["'none'"]);
      // Outside development nothing may be evaluated from a string.
      expect(directives.get("script-src")).not.toContain("'unsafe-eval'");
      expect(headers.get("Referrer-Policy")).toBe("same-origin");
      expect(headers.get("X-Frame-Options")).toBe("DENY");
      expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    }
  });
});
