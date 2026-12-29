import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askPrivately } from "@/lib/client/private";
import { lastSent } from "@/lib/client/sent";
import { type Answer, ANSWER_SIZES, FrameError, OVERHEAD, pack, QUESTION_SIZES, squeeze, unpack, unsqueeze } from "@/lib/private/frame";
import { fingerprint, QUESTION_TYPE } from "@/lib/private/suite";
import { note } from "@/lib/server/log";
import { REQUEST_LIMITS } from "@/lib/server/respond";
import { openPartner } from "@/partner/handle";
import { partnerFromVault } from "@/partner/vault";
import { POST } from "@/app/ask/route";

/**
 * The whole way of a private lookup, with the network replaced by a function that writes down everything
 * that passes it: what the browser sends to Agate, and what Agate sends to the partner.
 */
const WALLET = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const OTHER = "2ojv9BAiHUrvsm9gxDe7fJSzbNZSJcxZvf8dqmWGHG8S";
const VISITOR = "203.0.113.77";
const BROWSER = "Mozilla/5.0 (a visitor's browser)";
const PARTNER = "https://partner.example/";
const seed = (n: number) => Buffer.alloc(32, n).toString("base64");

interface Seen {
  url: string;
  headers: Record<string, string>;
  body: Uint8Array;
}
let atAgate: Seen[] = [];
let atPartner: Seen[] = [];
let questions: string[] = [];
let visitor = VISITOR;

async function wire(options: { reply?: (question: string) => Answer; token?: string; seed?: string; partner?: (request: Request) => Promise<Response> } = {}) {
  const partner = await openPartner({
    seed: options.seed ?? seed(7),
    token: options.token,
    answer: async (question) => {
      questions.push(question);
      return (options.reply ?? (() => ({ status: 200, body: { hello: question } })))(question);
    },
  });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const toAgate = url.startsWith("/");
    const headers = new Headers(init.headers);
    // What a browser and the platform in front of Agate add by themselves.
    if (toAgate) for (const [k, v] of Object.entries({ "x-forwarded-for": visitor, "user-agent": BROWSER, cookie: "a=1", referer: "https://agate.example/roots/open" })) headers.set(k, v);
    const request = new Request(toAgate ? `https://agate.example${url}` : url, { method: init.method, headers, body: init.body, signal: init.signal });
    (toAgate ? atAgate : atPartner).push({ url: request.url, headers: Object.fromEntries(headers), body: new Uint8Array(await request.clone().arrayBuffer()) });
    if (toAgate) return POST(request);
    return (options.partner ?? partner.handle)(request);
  });
  return partner;
}

const everything = (seen: Seen[]) => seen.map((s) => s.url + JSON.stringify(s.headers) + Buffer.from(s.body).toString("latin1") + Buffer.from(s.body).toString("base64")).join("\n");
let n = 0;

beforeEach(() => {
  atAgate = [];
  atPartner = [];
  questions = [];
  visitor = `10.5.0.${++n}`;
  vi.stubEnv("PARTNER_URL", PARTNER);
  vi.stubEnv("PARTNER_TOKEN", "");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("a frame", () => {
  it("gives back what was put in, whatever its size", () => {
    for (const size of [0, 1, 507, 508, 509, 8188]) {
      const content = new Uint8Array(size).fill(65);
      const framed = pack(content, QUESTION_SIZES);
      expect(QUESTION_SIZES).toContain(framed.length);
      expect(unpack(framed)).toEqual(content);
    }
  });

  it("refuses what does not fit, and what was never a frame", () => {
    expect(() => pack(new Uint8Array(8189), QUESTION_SIZES)).toThrow(FrameError);
    expect(() => unpack(new Uint8Array([1, 2]))).toThrow(FrameError);
    expect(() => unpack(new Uint8Array([255, 255, 255, 255, 0]))).toThrow(FrameError);
  });

  it("survives being squeezed", async () => {
    const text = new TextEncoder().encode(JSON.stringify({ list: Array.from({ length: 500 }, (_, i) => WALLET + i) }));
    const small = await squeeze(text);
    expect(small.length).toBeLessThan(text.length / 4);
    expect(await unsqueeze(small)).toEqual(text);
  });
});

describe("a private lookup", () => {
  it("brings back the partner's answer", async () => {
    const partner = await wire();
    expect(await askPrivately(`/api/account/${WALLET}`, undefined, partner.publicKey)).toEqual({ status: 200, body: { hello: `/api/account/${WALLET}` } });
    expect(questions).toEqual([`/api/account/${WALLET}`]);
  });

  it("shows Agate who asks, and nothing of what is asked or answered", async () => {
    const partner = await wire({ reply: () => ({ status: 200, body: { owner: OTHER } }) });
    await askPrivately(`/api/account/${WALLET}/activity?limit=25`, undefined, partner.publicKey);
    expect(atAgate).toHaveLength(1);
    expect(atAgate[0].url).toBe("https://agate.example/ask");
    expect(atAgate[0].headers["x-forwarded-for"]).toBe(visitor);
    const seen = everything(atAgate) + everything(atPartner);
    for (const secret of [WALLET, WALLET.slice(0, 8), "/api/account", "activity", OTHER]) expect(seen, secret).not.toContain(secret);
  });

  it("tells the partner nothing about who asks", async () => {
    const partner = await wire();
    await askPrivately(`/api/account/${WALLET}`, undefined, partner.publicKey);
    expect(atPartner).toHaveLength(1);
    expect(atPartner[0].url).toBe(PARTNER);
    expect(Object.keys(atPartner[0].headers)).toEqual(["content-type"]);
    const seen = everything(atPartner);
    for (const secret of [visitor, "Mozilla", "a=1", "agate.example"]) expect(seen, secret).not.toContain(secret);
  });

  it("looks the same for every wallet, and never twice the same for one", async () => {
    const partner = await wire({ reply: (q) => ({ status: 200, body: { q, pad: "x".repeat(q.includes(WALLET) ? 40 : 900) } }) });
    for (const wallet of [WALLET, OTHER, WALLET]) await askPrivately(`/api/account/${wallet}`, undefined, partner.publicKey);
    expect(new Set(atAgate.map((s) => s.body.length)).size).toBe(1);
    expect(new Set(atAgate.map((s) => Buffer.from(s.body).toString("hex"))).size).toBe(3);
  });

  it("answers in one of a few sizes, so the size does not name the wallet", async () => {
    const partner = await wire({ reply: (q) => ({ status: 200, body: { pad: "x".repeat(q.length * 10) } }) });
    const sizes = new Set<number>();
    for (const wallet of [WALLET, WALLET + WALLET, "a"]) {
      const res = await partner.handle(await sealed(partner.publicKey, `/api/account/${wallet}`));
      sizes.add((await res.arrayBuffer()).byteLength);
    }
    expect(sizes.size).toBe(1);
    expect([...sizes][0]).toBeGreaterThan(ANSWER_SIZES[0]);
  });

  it("keeps the bytes that left the browser, so a page can show them", async () => {
    const partner = await wire();
    const before = lastSent()?.count ?? 0;
    await askPrivately(`/api/tx/${WALLET}`, undefined, partner.publicKey);
    expect(lastSent()!.count).toBe(before + 1);
    expect(Buffer.from(lastSent()!.bytes).equals(Buffer.from(atAgate[0].body))).toBe(true);
  });

  it("carries a refusal of the partner back as it is, pause included", async () => {
    const refusal = { status: 503, body: { error: { code: "PROVIDER_LIMIT", message: "Busy.", retryAfter: 12 } } };
    const partner = await wire({ reply: () => refusal });
    expect(await askPrivately("/api/token/x", undefined, partner.publicKey)).toEqual(refusal);
  });

  it("says so when this copy of Agate has no partner", async () => {
    const partner = await wire();
    expect((await askPrivately("/api/tx/x", undefined, "")).status).toBe(503);
    expect(atAgate).toHaveLength(0);
    vi.stubEnv("PARTNER_URL", "");
    const answer = await askPrivately("/api/tx/x", undefined, partner.publicKey);
    expect(answer.body).toEqual({ error: { code: "PROVIDER_ERROR", message: "This copy of Agate has no partner to answer private lookups." } });
    expect(atPartner).toHaveLength(0);
  });
});

/** One sealed question as Agate passes it on, taken off the wire. */
async function sealed(publicKey: string, question: string, headers: Record<string, string> = {}): Promise<Request> {
  let body: Uint8Array<ArrayBuffer> | undefined;
  const held = globalThis.fetch;
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    body = init.body as Uint8Array<ArrayBuffer>;
    return new Response(null, { status: 500 });
  });
  await askPrivately(question, undefined, publicKey);
  vi.stubGlobal("fetch", held);
  return new Request(PARTNER, { method: "POST", headers: { "content-type": QUESTION_TYPE, ...headers }, body });
}

describe("Agate in the middle", () => {
  const post = (body: BodyInit, type = QUESTION_TYPE) => POST(new Request("https://agate.example/ask", { method: "POST", headers: { "content-type": type, "x-forwarded-for": visitor }, body }));

  it("passes on nothing that is not a sealed question", async () => {
    await wire();
    expect((await post(JSON.stringify({ wallet: WALLET }), "application/json")).status).toBe(400);
    expect((await post("")).status).toBe(400);
    expect((await post(new Uint8Array(QUESTION_SIZES[2] + OVERHEAD + 1))).status).toBe(400);
    expect(atPartner).toHaveLength(0);
  });

  it("counts questions for each connection, without reading them", async () => {
    await wire({ partner: async () => new Response(null, { status: 500 }) });
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (let i = 0; i < REQUEST_LIMITS.ask; i++) expect((await post("x")).status).toBe(502);
    expect((await post("x")).status).toBe(429);
  });

  it("shows the partner its token, and never the visitor", async () => {
    const partner = await wire({ token: "let-me-in" });
    vi.stubEnv("PARTNER_TOKEN", "let-me-in");
    expect((await askPrivately("/api/tx/x", undefined, partner.publicKey)).status).toBe(200);
    expect(atPartner[0].headers.authorization).toBe("Bearer let-me-in");
    expect(JSON.stringify(await askPrivately("/api/tx/x", undefined, partner.publicKey))).not.toContain("let-me-in");
  });

  it("names the partner as the reason when it cannot be reached, and writes no address into the log", async () => {
    const partner = await wire({
      partner: async () => {
        throw new TypeError(`fetch failed for ${PARTNER}`);
      },
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const answer = await askPrivately(`/api/account/${WALLET}`, undefined, partner.publicKey);
    expect(answer).toEqual({ status: 502, body: { error: { code: "PROVIDER_ERROR", message: "The partner that answers private lookups cannot be reached right now." } } });
    expect(JSON.stringify(log.mock.calls)).not.toContain(visitor);
  });

  it("asks once more when the partner's host stopped it in the middle, and not a third time", async () => {
    let calls = 0;
    const real = await openPartner({ seed: seed(7), answer: async () => ({ status: 200, body: { ok: true } }) });
    await wire({ partner: async (request) => (++calls === 1 ? new Response("stopped", { status: 546 }) : real.handle(request)) });
    expect(await askPrivately("/api/tx/x", undefined, real.publicKey)).toEqual({ status: 200, body: { ok: true } });
    expect(calls).toBe(2);

    calls = 0;
    await wire({ partner: async () => (calls++, new Response(null, { status: 503 })) });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await askPrivately("/api/tx/x", undefined, real.publicKey)).status).toBe(502);
    expect(calls).toBe(2);
  });

  it("asks for a reload when the page was built for an older key", async () => {
    const old = await openPartner({ seed: seed(1) });
    await wire({ seed: seed(2) });
    const answer = await askPrivately(`/api/account/${WALLET}`, undefined, old.publicKey);
    expect(answer.status).toBe(400);
    expect(JSON.stringify(answer.body)).toContain("Reload");
  });
});

describe("the partner", () => {
  it("answers only sealed questions, and only from a caller with its token", async () => {
    const partner = await openPartner({ seed: seed(3), token: "right", answer: async () => ({ status: 200, body: {} }) });
    const ask = async (token?: string) => (await partner.handle(await sealed(partner.publicKey, "/api/tx/x", token ? { authorization: `Bearer ${token}` } : {}))).status;
    expect(await ask()).toBe(401);
    expect(await ask("wrong")).toBe(401);
    expect(await ask("right")).toBe(200);
    const open = await openPartner({ seed: seed(3) });
    expect((await open.handle(new Request(PARTNER))).status).toBe(405);
    expect((await open.handle(new Request(PARTNER, { method: "POST", body: "{}" }))).status).toBe(415);
    expect((await open.handle(new Request(PARTNER, { method: "POST", headers: { "content-type": QUESTION_TYPE }, body: "nonsense" }))).status).toBe(422);
  });

  it("takes its key from the vault of its own project, and knows its token only as a hash", async () => {
    const calls: Request[] = [];
    let settings: unknown = { partner_seed: seed(3), partner_key_id: "4", partner_token_sha256: createHash("sha256").update("right").digest("hex") };
    vi.stubEnv("SUPABASE_URL", "https://project.example");
    vi.stubEnv("SUPABASE_SECRET_KEYS", JSON.stringify({ default: "project-key" }));
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push(new Request(url, init));
      return settings ? Response.json(settings) : new Response(null, { status: 503 });
    });
    const partner = await partnerFromVault();
    expect(calls.map((c) => [c.url, c.headers.get("apikey")])).toEqual([["https://project.example/rest/v1/rpc/partner_settings", "project-key"]]);
    expect(partner.publicKey).toBe((await openPartner({ seed: seed(3), keyId: 4 })).publicKey);
    const ask = async (token: string) => (await partner.handle(new Request(PARTNER, { method: "POST", headers: { authorization: `Bearer ${token}` } }))).status;
    expect(await ask("wrong")).toBe(401);
    expect(await ask("right")).toBe(415);

    settings = null;
    await expect(partnerFromVault()).rejects.toThrow("503");
    vi.stubEnv("SUPABASE_SECRET_KEYS", "");
    await expect(partnerFromVault()).rejects.toThrow("PARTNER_SEED");
  });

  it("keeps the question out of its log when reading fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const partner = await wire();
    const failing = await openPartner({
      seed: seed(7),
      answer: async (q) => {
        throw new Error(`cannot read ${q}`);
      },
    });
    const quoted = `Invalid param: ${WALLET} is not a mint, see https://node.example/${WALLET}?x=1`;
    note("warn", "[api] provider:", quoted);
    expect(warned.mock.calls).toEqual([["[api] provider: Invalid param: [address] is not a mint, see https://node.example/[address]?x=1"]]);
    expect(failing.publicKey).toBe(partner.publicKey);
    expect((await failing.handle(await sealed(partner.publicKey, `/api/account/${WALLET}`))).status).toBe(200);
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.stringify(log.mock.calls)).not.toContain(WALLET);
  });

  it("needs a real secret, and gives the same key for the same one", async () => {
    await expect(openPartner({ seed: "" })).rejects.toThrow(/partner:key/);
    await expect(openPartner({ seed: "c2hvcnQ=" })).rejects.toThrow(/32 bytes/);
    const [a, b, c] = await Promise.all([seed(1), seed(1), seed(2)].map((s) => openPartner({ seed: s })));
    expect(a.publicKey).toBe(b.publicKey);
    expect(a.publicKey).not.toBe(c.publicKey);
    expect(await fingerprint(a.publicKey)).not.toBe(await fingerprint(c.publicKey));
  });
});

describe("the partner as a function", () => {
  it("shows its key, refuses what is no question and answers a sealed one", async () => {
    let handler!: (request: Request) => Promise<Response>;
    vi.stubGlobal("Deno", { serve: (given: typeof handler) => void (handler = given) });
    vi.stubEnv("PARTNER_SEED", seed(5));
    vi.stubEnv("PARTNER_KEY_ID", "5");
    vi.stubEnv("PARTNER_TOKEN", "right");
    await import("@/partner/edge");
    const at = "https://host.example/functions/v1/partner";

    const hello = await (await handler(new Request(at))).json();
    expect(hello.publicKey).toBe((await openPartner({ seed: seed(5), keyId: 5 })).publicKey);

    const send = (body: Uint8Array<ArrayBuffer> | string, length: number, token = "right") =>
      handler(new Request(at, { method: "POST", headers: { "content-type": QUESTION_TYPE, "content-length": String(length), authorization: `Bearer ${token}` }, body }));
    expect((await send("x", 1_000_000)).status).toBe(413);
    expect((await handler(new Request(at, { method: "POST", body: "x" }))).status).toBe(401);
    expect((await send("x", 1, "wrong")).status).toBe(401);
    expect((await send("x", 1)).status).toBe(422);

    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      const body = init.body as Uint8Array<ArrayBuffer>;
      return send(body, body.byteLength);
    });
    expect((await askPrivately("/api/nothing", undefined, hello.publicKey)).status).toBe(404);
  });
});

describe("the pages of Agate", () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
  const src = files(join(import.meta.dirname, "../src"));

  it("have no place for an address in their own address", () => {
    expect(src.filter((f) => f.includes("/src/app/") && f.includes("["))).toEqual([]);
  });

  it("link to an address only behind the #, which a browser never sends", () => {
    for (const file of src.filter((f) => !f.includes("/partner/"))) {
      const text = readFileSync(file, "utf8").replaceAll(/https:\/\/[^`"\s]+/g, "");
      expect(text, file).not.toMatch(/(?<!\/api)\/(roots|tx)\/\$\{/);
    }
  });

  it("ask openly only what is the same for every visitor, and for the game", () => {
    expect(src.filter((f) => f.includes("/src/app/") && f.endsWith("route.ts")).map((f) => f.slice(f.indexOf("/src/app/") + 8)).sort()).toEqual(["/api/commits/route.ts", "/api/play/board/route.ts", "/api/play/player/route.ts", "/api/play/run/route.ts", "/api/play/score/route.ts", "/api/trending/route.ts", "/ask/route.ts"]);
  });

  it("never let the game see a lookup", () => {
    const game = src.filter((f) => /\/play\//.test(f) || f.endsWith("/client/play.ts"));
    expect(game.length).toBeGreaterThan(15);
    for (const file of game) expect(readFileSync(file, "utf8"), file).not.toMatch(/getRecent|getWatchlist|askPrivately|getJson|location\.hash|document\.cookie|x-forwarded-for/);
  });
});
