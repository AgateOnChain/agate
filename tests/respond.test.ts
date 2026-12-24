import { afterEach, describe, expect, it, vi } from "vitest";
import { NotFoundError } from "@/lib/solana/fetch";
import { RpcError } from "@/lib/solana/rpc";
import { fail, failFrom, guard, ok, REQUEST_LIMITS } from "@/lib/server/respond";

/** What the API answers when something goes wrong, and what it never lets out. */

afterEach(() => vi.restoreAllMocks());

const from = (ip: string) => new Request("http://localhost/api/tx/x", { headers: { "x-forwarded-for": ip } });

describe("errors", () => {
  it("gives every kind of failure its own status and the same shape", async () => {
    const cases = [
      ["INVALID_INPUT", 400],
      ["NOT_FOUND", 404],
      ["RATE_LIMITED", 429],
      ["PROVIDER_ERROR", 502],
      ["PROVIDER_LIMIT", 503],
      ["TIMEOUT", 504],
    ] as const;
    for (const [code, status] of cases) {
      const res = fail(code, "What happened.");
      expect(res.status, code).toBe(status);
      expect(res.headers.get("cache-control"), code).toBe("no-store");
      expect(await res.json(), code).toEqual({ error: { code, message: "What happened." } });
    }
  });

  it("says how long to wait, in the body and in the header", async () => {
    const res = fail("PROVIDER_LIMIT", "Busy.", 5);
    expect(res.headers.get("retry-after")).toBe("5");
    expect((await res.json()).error.retryAfter).toBe(5);
    expect(fail("PROVIDER_LIMIT", "Busy.").headers.has("retry-after")).toBe(false);
  });

  it("passes on the message written for the visitor and logs the provider's own words", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = failFrom(new RpcError("PROVIDER_ERROR", "The provider could not answer.", undefined, "helius on getSlot: shard 7 at 10.0.0.5 unavailable"));
    const text = JSON.stringify(await res.json());
    expect(res.status).toBe(502);
    expect(text).toContain("The provider could not answer.");
    expect(text).not.toContain("10.0.0.5");
    expect(text).not.toContain("helius");
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0][1])).toContain("10.0.0.5");
  });

  it("maps a missing record, a limit and a cancelled request", async () => {
    expect(failFrom(new NotFoundError("No finalized transaction with this signature.")).status).toBe(404);
    const limit = failFrom(new RpcError("PROVIDER_LIMIT", "Busy.", 5));
    expect(limit.status).toBe(503);
    expect(limit.headers.get("retry-after")).toBe("5");
    const cancelled = failFrom(new DOMException("The operation was aborted.", "AbortError"));
    expect(cancelled.status).toBe(504);
    expect((await cancelled.json()).error.message).toBe("The request was cancelled.");
  });

  it("does not let an unexpected error's text reach the visitor", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = failFrom(new TypeError("Cannot read properties of undefined (reading 'secretField')"));
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain("secretField");
    expect(log).toHaveBeenCalledOnce();
  });
});

describe("answers", () => {
  it("lets a shared cache keep an answer for its lifetime and serve it while refreshing", () => {
    expect(ok({ a: 1 }, 20).headers.get("cache-control")).toBe("public, s-maxage=20, stale-while-revalidate=60");
    expect(ok({ a: 1 }, 0).headers.get("cache-control")).toBe("no-store");
  });

  it("can forbid serving an answer past its lifetime, so the live view never gets the last look's answer", () => {
    expect(ok({ a: 1 }, 15, 0).headers.get("cache-control")).toBe("public, s-maxage=15");
  });
});

describe("request limits", () => {
  it("lets one connection make as many requests a minute as the docs state, then tells it how long to wait", async () => {
    for (let i = 0; i < REQUEST_LIMITS.token; i++) expect(guard(from("203.0.113.7"), "token"), `request ${i + 1}`).toBeNull();
    const refused = guard(from("203.0.113.7"), "token");
    expect(refused?.status).toBe(429);
    const wait = Number(refused?.headers.get("retry-after"));
    expect(wait).toBeGreaterThanOrEqual(1);
    expect(wait).toBeLessThanOrEqual(60);
    expect((await refused!.json()).error.code).toBe("RATE_LIMITED");
  });

  it("counts each connection and each kind of request on its own", () => {
    for (let i = 0; i <= REQUEST_LIMITS.token; i++) guard(from("203.0.113.8"), "token");
    expect(guard(from("203.0.113.8"), "token")?.status).toBe(429);
    expect(guard(from("203.0.113.9"), "token")).toBeNull();
    expect(guard(from("203.0.113.8"), "tx")).toBeNull();
  });

  it("gives a launch reading, which costs many provider requests, a smaller budget of its own", () => {
    expect(REQUEST_LIMITS.launch).toBeLessThan(REQUEST_LIMITS.token);
    for (let i = 0; i < REQUEST_LIMITS.launch; i++) expect(guard(from("203.0.113.20"), "launch"), `request ${i + 1}`).toBeNull();
    expect(guard(from("203.0.113.20"), "launch")?.status).toBe(429);
    expect(guard(from("203.0.113.20"), "token")).toBeNull();
  });

  it("takes the first address of a forwarded chain as the connection", () => {
    for (let i = 0; i <= REQUEST_LIMITS.token; i++) guard(from("203.0.113.10, 10.0.0.1"), "token");
    expect(guard(from("203.0.113.10, 10.9.9.9"), "token")?.status).toBe(429);
  });
});
