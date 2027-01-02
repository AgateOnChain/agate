import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * How Agate behaves when a Solana RPC provider is slow, limited, wrong or gone.
 * The providers are two made-up hosts answered by a stand-in for `fetch`; nothing leaves the machine.
 */

const KEY = "test-key-not-real";
const FIRST = `https://mainnet.helius-rpc.com/?api-key=${KEY}`;
const SECOND = "https://rpc.example.test";

type Answer = { status?: number; body?: unknown; hang?: true };
type Rule = (method: string) => Answer;

let rules: Record<string, Rule>;
let calls: { url: string; method: string }[];

const result = (value: unknown): Answer => ({ body: { jsonrpc: "2.0", id: 1, result: value } });
const rpcError = (code: number, message: string): Answer => ({ body: { jsonrpc: "2.0", id: 1, error: { code, message } } });
const limited: Answer = { status: 429, body: {} };
const asked = (url: string, method?: string) => calls.filter((c) => c.url === url && (!method || c.method === method)).length;

async function load() {
  return import("@/lib/solana/rpc");
}

interface Failure {
  name: string;
  message: string;
  code?: string;
  retryAfter?: number;
  detail?: string;
}

/** The error a call ends in. A call that succeeds fails the test. */
function failure(call: Promise<unknown>): Promise<Failure> {
  return call.then(
    (value) => {
      throw new Error(`Expected a failure, got ${JSON.stringify(value)}`);
    },
    (error) => error as Failure,
  );
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("HELIUS_API_KEY", KEY);
  vi.stubEnv("SOLANA_RPC_URL", SECOND);
  vi.stubEnv("AGATE_DISABLE_PUBLIC_RPC", "1");
  rules = {};
  calls = [];
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    const method = JSON.parse(String(init.body)).method as string;
    calls.push({ url, method });
    const answer = rules[url]?.(method) ?? { status: 500, body: {} };
    if (answer.hang) {
      return new Promise<Response>((_, reject) => {
        const signal = init.signal as AbortSignal;
        const stop = () => reject(new DOMException("The operation was aborted.", "AbortError"));
        if (signal.aborted) stop();
        else signal.addEventListener("abort", stop, { once: true });
      });
    }
    return Promise.resolve(new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 }));
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("choosing a provider", () => {
  it("names the configured providers without their keys", async () => {
    const { providerNames, hasKeyedProvider } = await load();
    expect(providerNames().map((p) => p.name)).toEqual(["helius", "custom"]);
    expect(JSON.stringify(providerNames())).not.toContain(KEY);
    expect(hasKeyedProvider()).toBe(true);
  });

  it("uses the public endpoints only while they are not switched off", async () => {
    vi.stubEnv("HELIUS_API_KEY", "");
    vi.stubEnv("SOLANA_RPC_URL", "");
    const off = await load();
    expect(off.providerNames()).toEqual([]);
    await expect(off.rpc("getSlot", [])).rejects.toMatchObject({ code: "PROVIDER_ERROR", message: "No Solana RPC provider is configured." });
    expect(calls).toHaveLength(0);

    vi.resetModules();
    vi.stubEnv("AGATE_DISABLE_PUBLIC_RPC", "");
    const on = await load();
    expect(on.providerNames().every((p) => !p.keyed)).toBe(true);
    expect(on.providerNames().length).toBeGreaterThan(0);
    expect(on.hasKeyedProvider()).toBe(false);
  });
});

describe("an answer of any size", () => {
  /** A provider that would go on sending for ever, and says nothing about the size. */
  const endless = (state: { sent: number; stopped: boolean }) => () =>
    Promise.resolve(
      new Response(
        new ReadableStream<Uint8Array>({
          pull(c) {
            state.sent += 1_000;
            c.enqueue(new Uint8Array(1_000).fill(32));
          },
          cancel() {
            state.stopped = true;
          },
        }),
      ),
    );

  it("stops reading at the limit and asks nobody else", async () => {
    const state = { sent: 0, stopped: false };
    let asks = 0;
    vi.stubGlobal("fetch", () => ((asks += 1), endless(state)()));
    const { rpc, TooLargeError } = await load();
    const error = await failure(rpc("getProgramAccounts", [], { maxBytes: 10_000 }));
    expect(error).toBeInstanceOf(TooLargeError);
    expect(error.message).not.toContain("helius");
    expect(state.stopped).toBe(true);
    expect(state.sent).toBeLessThan(15_000);
    expect(asks).toBe(1);
  });

  it("reads an answer below the limit as always, also with letters that take several bytes", async () => {
    rules[FIRST] = () => result("Köln ◎");
    const { rpc } = await load();
    await expect(rpc("getProgramAccounts", [], { maxBytes: 10_000 })).resolves.toBe("Köln ◎");
  });

  it("still asks the next provider when one is busy", async () => {
    rules[FIRST] = () => limited;
    rules[SECOND] = () => result(7);
    const { rpc } = await load();
    await expect(rpc("getProgramAccounts", [], { maxBytes: 10_000 })).resolves.toBe(7);
  });
});

describe("a provider that limits or fails", () => {
  it("asks the next provider when one is rate limited, and lets the limited one rest", async () => {
    rules[FIRST] = () => limited;
    rules[SECOND] = () => result(7);
    const { rpc } = await load();
    await expect(rpc("getSlot", [])).resolves.toBe(7);
    expect(asked(FIRST)).toBe(1);
    expect(asked(SECOND)).toBe(1);
    // Straight afterwards the limited provider is not asked again.
    await expect(rpc("getSlot", [])).resolves.toBe(7);
    expect(asked(FIRST)).toBe(1);
    expect(asked(SECOND)).toBe(2);
  });

  it("recognises a rate limit that arrives as a JSON-RPC error", async () => {
    rules[FIRST] = () => rpcError(-32005, "Too many requests for a specific RPC call");
    rules[SECOND] = () => result("ok");
    const { rpc } = await load();
    await expect(rpc("getSlot", [])).resolves.toBe("ok");
    await expect(rpc("getSlot", [])).resolves.toBe("ok");
    expect(asked(FIRST)).toBe(1);
  });

  it("says so, with a pause to wait, when every provider is rate limited", async () => {
    rules[FIRST] = () => limited;
    rules[SECOND] = () => limited;
    const { rpc } = await load();
    const err = await failure(rpc("getSlot", []));
    expect(err).toMatchObject({ name: "RpcError", code: "PROVIDER_LIMIT", retryAfter: 5 });
    expect(err.message).not.toMatch(/helius|example\.test|api-key/i);
    // Each provider got a second chance after resting.
    expect(asked(FIRST)).toBe(2);
    expect(asked(SECOND)).toBe(2);
  });

  it("keeps a provider's own words out of the message a visitor sees", async () => {
    const theirs = "internal: shard 7 at 10.0.0.5 unavailable";
    rules[FIRST] = () => rpcError(-32000, theirs);
    rules[SECOND] = () => rpcError(-32000, theirs);
    const { rpc } = await load();
    const err = await failure(rpc("getSlot", []));
    expect(err).toMatchObject({ name: "RpcError", code: "PROVIDER_ERROR" });
    expect(err.message).not.toContain("10.0.0.5");
    expect(err.message).not.toContain(KEY);
    expect(err.detail).toContain("10.0.0.5");
    expect(err.detail).not.toContain(KEY);
  });

  it("moves on from a provider that answers with an error page", async () => {
    rules[FIRST] = () => ({ status: 502, body: "<html>Bad gateway</html>" });
    rules[SECOND] = () => result(1);
    const { rpc } = await load();
    await expect(rpc("getSlot", [])).resolves.toBe(1);
  });

  it("does not repeat a request the node calls invalid", async () => {
    rules[FIRST] = () => rpcError(-32602, "Invalid param: WrongSize");
    rules[SECOND] = () => result(1);
    const { rpc } = await load();
    const err = await failure(rpc("getAccountInfo", ["not-an-address"]));
    expect(err).toMatchObject({ code: "INVALID_INPUT" });
    expect(err.message).not.toContain("WrongSize");
    expect(calls).toHaveLength(1);
  });

  it("gives up with a timeout when no provider answers in time", async () => {
    rules[FIRST] = () => ({ hang: true });
    rules[SECOND] = () => ({ hang: true });
    const { rpc } = await load();
    const err = await failure(rpc("getSlot", [], { timeout: 40 }));
    expect(err).toMatchObject({ name: "RpcError", code: "TIMEOUT" });
    expect(err.message).toContain("getSlot");
  });

  it("stops at once when the visitor cancels, and reports it as a cancellation, not as a provider fault", async () => {
    rules[FIRST] = () => ({ hang: true });
    rules[SECOND] = () => ({ hang: true });
    const { rpc } = await load();
    const controller = new AbortController();
    const pending = failure(rpc("getSlot", [], { signal: controller.signal }));
    setTimeout(() => controller.abort(), 10);
    const err = await pending;
    expect(err.name).toBe("AbortError");
    expect(calls).toHaveLength(1);
  });
});

describe("answers that differ between providers", () => {
  it("returns the first answer as it is, null included, unless told that null may mean missing history", async () => {
    rules[FIRST] = () => result(null);
    rules[SECOND] = () => result({ slot: 5 });
    const { rpc } = await load();
    await expect(rpc("getTransaction", ["sig"])).resolves.toBeNull();
    expect(calls).toHaveLength(1);
  });

  it("asks the next provider when one answers null for a record that may exist", async () => {
    rules[FIRST] = () => result(null);
    rules[SECOND] = () => result({ slot: 5 });
    const { rpc } = await load();
    await expect(rpc("getTransaction", ["sig"], { retryNull: true })).resolves.toEqual({ slot: 5 });
    expect(asked(FIRST)).toBe(1);
    expect(asked(SECOND)).toBe(1);
  });

  it("answers null only once every provider has said null", async () => {
    rules[FIRST] = () => result(null);
    rules[SECOND] = () => result(null);
    const { rpc } = await load();
    await expect(rpc("getTransaction", ["sig"], { retryNull: true })).resolves.toBeNull();
    expect(asked(FIRST)).toBe(1);
    expect(asked(SECOND)).toBe(1);
  });
});

describe("history", () => {
  const withFloors = (first: number | "down", second: number | "down") => {
    const rule =
      (floor: number | "down"): Rule =>
      (method) =>
        method === "getFirstAvailableBlock" ? (floor === "down" ? { status: 500, body: {} } : result(floor)) : result([method]);
    rules[FIRST] = rule(first);
    rules[SECOND] = rule(second);
  };

  it("sends a question about the whole history only to a provider that keeps the first block", async () => {
    withFloors(250_000_000, 0);
    const { rpc, providerHistory } = await load();
    await expect(rpc("getSignaturesForAddress", ["address"], { fullHistory: true })).resolves.toEqual(["getSignaturesForAddress"]);
    expect(asked(FIRST, "getSignaturesForAddress")).toBe(0);
    expect(asked(SECOND, "getSignaturesForAddress")).toBe(1);
    expect(providerHistory()).toEqual([
      { name: "helius", history: "partial" },
      { name: "custom", history: "full" },
    ]);
    // The floors are remembered: the next question does not ask for them again.
    await rpc("getSignaturesForAddress", ["other"], { fullHistory: true });
    expect(asked(FIRST, "getFirstAvailableBlock")).toBe(1);
    expect(asked(SECOND, "getFirstAvailableBlock")).toBe(1);
  });

  it("refuses to answer from partial history instead of presenting it as complete", async () => {
    withFloors(250_000_000, 31_000_000);
    const { rpc } = await load();
    const err = await failure(rpc("getSignaturesForAddress", ["address"], { fullHistory: true }));
    expect(err).toMatchObject({ code: "PROVIDER_ERROR" });
    expect(err.message).toMatch(/full transaction history/);
    expect(asked(FIRST, "getSignaturesForAddress") + asked(SECOND, "getSignaturesForAddress")).toBe(0);
  });

  it("asks the visitor to try again while it cannot tell how much history a provider keeps", async () => {
    withFloors("down", 250_000_000);
    const { rpc, providerHistory } = await load();
    const err = await failure(rpc("getSignaturesForAddress", ["address"], { fullHistory: true }));
    expect(err).toMatchObject({ code: "PROVIDER_LIMIT", retryAfter: 5 });
    expect(providerHistory()[0]).toEqual({ name: "helius", history: "unknown" });
  });

  it("does not ask about history for a question that does not depend on it", async () => {
    withFloors(250_000_000, 0);
    const { rpc } = await load();
    await rpc("getAccountInfo", ["address"]);
    expect(asked(FIRST, "getFirstAvailableBlock") + asked(SECOND, "getFirstAvailableBlock")).toBe(0);
  });
});

describe("caching", () => {
  it("answers a repeated question from memory for its lifetime, and only then", async () => {
    let n = 0;
    rules[FIRST] = () => result(++n);
    rules[SECOND] = () => result(++n);
    const { rpc } = await load();
    const a = await rpc("getSlot", ["x"], { ttl: 60_000 });
    const b = await rpc("getSlot", ["x"], { ttl: 60_000 });
    expect(b).toBe(a);
    expect(calls).toHaveLength(1);
    // Other parameters are another question, and a lifetime of zero is never remembered.
    await rpc("getSlot", ["y"], { ttl: 60_000 });
    expect(calls).toHaveLength(2);
    await rpc("getSlot", ["z"]);
    await rpc("getSlot", ["z"]);
    expect(calls).toHaveLength(4);
  });

  it("never remembers a failure", async () => {
    rules[FIRST] = () => rpcError(-32000, "down");
    rules[SECOND] = () => rpcError(-32000, "down");
    const { rpc } = await load();
    await rpc("getSlot", ["x"], { ttl: 60_000 }).catch(() => null);
    rules[FIRST] = () => result(3);
    rules[SECOND] = () => result(3);
    await expect(rpc("getSlot", ["x"], { ttl: 60_000 })).resolves.toBe(3);
  });
});

describe("mapLimit", () => {
  it("keeps the order of its input and never runs more at once than allowed", async () => {
    const { mapLimit } = await load();
    let running = 0;
    let most = 0;
    const out = await mapLimit([5, 1, 4, 2, 3, 0], 2, async (n) => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((r) => setTimeout(r, n));
      running -= 1;
      return n * 10;
    });
    expect(out).toEqual([50, 10, 40, 20, 30, 0]);
    expect(most).toBe(2);
  });
});

describe("the pace of the public endpoints", () => {
  const SOLANA = "https://api.mainnet-beta.solana.com";
  let started: { at: number; method: string }[];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("HELIUS_API_KEY", "");
    vi.stubEnv("SOLANA_RPC_URL", "");
    vi.stubEnv("AGATE_DISABLE_PUBLIC_RPC", "");
    started = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  /** Only Solana's own endpoint answers, as it does for everything that needs the whole history. */
  const answering = (refuse: (n: number) => boolean = () => false) => {
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const method = JSON.parse(String(init.body)).method as string;
      if (url !== SOLANA) return new Response(JSON.stringify({ result: 1 }));
      if (method === "getFirstAvailableBlock") return new Response(JSON.stringify({ result: 0 }));
      started.push({ at: Date.now(), method });
      return refuse(started.length) ? new Response("{}", { status: 429 }) : new Response(JSON.stringify({ result: "ok" }));
    });
  };
  const most = (ms: number, method?: string) => {
    const at = started.filter((c) => !method || c.method === method).map((c) => c.at);
    return Math.max(...at.map((t) => at.filter((x) => x >= t && x < t + ms).length));
  };

  it("sends the first calls together instead of one after the other", async () => {
    answering();
    const { rpc } = await load();
    const all = Promise.all(Array.from({ length: 10 }, (_, i) => rpc("getTransaction", [i], { fullHistory: true })));
    await vi.advanceTimersByTimeAsync(50);
    expect(started).toHaveLength(10);
    await all;
  });

  it("never asks for more than Solana allows, however many calls wait", async () => {
    answering();
    const { rpc } = await load();
    const ask = (method: string, n: number) => Array.from({ length: n }, (_, i) => rpc(method, [i], { fullHistory: true, timeout: 120_000 }));
    const all = Promise.all([...ask("getTransaction", 90), ...ask("getSignaturesForAddress", 60), ...ask("getAccountInfo", 40)]);
    await vi.advanceTimersByTimeAsync(60_000);
    await all;
    expect(started).toHaveLength(190);
    expect(most(10_000)).toBeLessThanOrEqual(100);
    for (const method of ["getTransaction", "getSignaturesForAddress", "getAccountInfo"]) expect(most(10_000, method)).toBeLessThanOrEqual(40);
  });

  it("sends a call again that one machine of the endpoint refused", async () => {
    answering((n) => n === 1);
    const { rpc } = await load();
    const one = rpc("getTransaction", ["sig"], { fullHistory: true });
    await vi.advanceTimersByTimeAsync(400);
    await expect(one).resolves.toBe("ok");
    expect(started).toHaveLength(2);
  });
});
