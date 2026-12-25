import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiFailure, getJson, waitFor } from "@/lib/client/api";

/** How the pages ask Agate's own routes. The network is replaced by a list of prepared answers. */
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const busy = (retryAfter?: number) => answer({ error: { code: "PROVIDER_LIMIT", message: "Busy.", ...(retryAfter ? { retryAfter } : {}) } }, 503);

let calls: string[] = [];
function serve(...answers: (Response | Error)[]) {
  calls = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    const next = answers.shift();
    if (!next) throw new Error("no answer prepared");
    if (next instanceof Error) throw next;
    return next;
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("getJson", () => {
  it("returns the answer of a route", async () => {
    serve(answer({ tokens: [1, 2] }));
    expect(await getJson("/api/trending")).toEqual({ tokens: [1, 2] });
    expect(calls).toEqual(["/api/trending"]);
  });

  it("turns a route's error into a failure with its code, its sentence and its pause", async () => {
    serve(answer({ error: { code: "RATE_LIMITED", message: "Too many requests.", retryAfter: 12 } }, 429));
    const err = (await getJson("/api/trending").catch((e: unknown) => e)) as ApiFailure;
    expect(err).toBeInstanceOf(ApiFailure);
    expect({ code: err.code, message: err.message, retryAfter: err.retryAfter }).toEqual({ code: "RATE_LIMITED", message: "Too many requests.", retryAfter: 12 });
    expect(calls).toHaveLength(1);
  });

  it("speaks for itself when the error has no readable body or the network is gone", async () => {
    serve(new Response("<html>502</html>", { status: 502 }));
    await expect(getJson("/api/trending")).rejects.toThrow("The request failed with status 502.");
    serve(new TypeError("fetch failed"));
    await expect(getJson("/api/trending")).rejects.toThrow(/connection to Agate was interrupted/);
  });

  it("asks a busy provider twice more by itself, after the pause the server names and then twice that", async () => {
    serve(busy(2), busy(2), answer({ ok: true }));
    const result = getJson("/api/trending");
    await vi.advanceTimersByTimeAsync(1999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(3999);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toEqual({ ok: true });
    expect(calls).toHaveLength(3);
  });

  it("waits three seconds when the server names no pause, and never more than eight for the first repeat", async () => {
    serve(busy(), answer({ ok: true }));
    const unnamed = getJson("/api/trending");
    await vi.advanceTimersByTimeAsync(2999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await unnamed).toEqual({ ok: true });

    serve(busy(40), answer({ ok: true }));
    const long = getJson("/api/trending");
    await vi.advanceTimersByTimeAsync(7999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await long).toEqual({ ok: true });
  });

  it("does not call a request the page itself gave up a broken connection", async () => {
    serve(new DOMException("The operation was aborted.", "AbortError"));
    const err = (await getJson("/api/trending").catch((e: unknown) => e)) as Error;
    expect(err.name).toBe("AbortError");
    expect(err).not.toBeInstanceOf(ApiFailure);
  });

  it("stops waiting when the page gives up the request", async () => {
    serve(busy(5), answer({ ok: true }));
    const stop = new AbortController();
    const result = getJson("/api/trending", stop.signal).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1000);
    stop.abort();
    expect(((await result) as Error).name).toBe("AbortError");
    await vi.advanceTimersByTimeAsync(10000);
    expect(calls).toHaveLength(1);
  });

  it("gives up after the second repeat", async () => {
    serve(busy(1), busy(1), busy(1));
    const result = getJson("/api/trending").catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await result).toBeInstanceOf(ApiFailure);
    expect(calls).toHaveLength(3);
  });

  it("does not repeat at all for a caller that handles the waiting itself", async () => {
    serve(busy(40));
    const err = (await getJson("/api/trending", undefined, 0).catch((e: unknown) => e)) as ApiFailure;
    expect(err).toBeInstanceOf(ApiFailure);
    expect(err.code).toBe("PROVIDER_LIMIT");
    expect(err.retryAfter).toBe(40);
    expect(calls).toHaveLength(1);
  });
});

describe("waitFor", () => {
  const failure = (code: ApiFailure["code"], retryAfter?: number) => new ApiFailure({ code, message: "Busy.", retryAfter });

  it("names the pause a busy provider asks for, with a second to spare", () => {
    expect(waitFor(failure("PROVIDER_LIMIT", 23), 0)).toBe(24);
    expect(waitFor(failure("RATE_LIMITED", 9), 0)).toBe(10);
  });

  it("waits twenty seconds when no pause is named, and holds any pause between five seconds and a minute and a half", () => {
    expect(waitFor(failure("PROVIDER_LIMIT"), 0)).toBe(21);
    expect(waitFor(failure("PROVIDER_LIMIT", 1), 0)).toBe(6);
    expect(waitFor(failure("PROVIDER_LIMIT", 3600), 0)).toBe(91);
  });

  it("stops asking by itself after the third time", () => {
    expect(waitFor(failure("PROVIDER_LIMIT", 10), 2)).toBe(11);
    expect(waitFor(failure("PROVIDER_LIMIT", 10), 3)).toBeNull();
  });

  it("does not wait for a failure that a later try would only repeat", () => {
    for (const code of ["PROVIDER_ERROR", "NOT_FOUND", "INVALID_INPUT", "TIMEOUT"] as const) expect(waitFor(failure(code, 30), 0)).toBeNull();
    expect(waitFor(new Error("something else"), 0)).toBeNull();
    expect(waitFor(null, 0)).toBeNull();
  });
});
