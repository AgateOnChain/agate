import { describe, expect, it, vi } from "vitest";
import { marketAccess, marketWays, type MarketAccess } from "@/lib/market/access";
import { SOURCE_PAUSE_MS, SourceLimitError, SourceRefusedError } from "@/lib/market/budget";
import { createWays, LONGEST_KEY_PAUSE_MS } from "@/lib/market/ways";

/** Which of the two ways to the market source a question takes, and what happens when one of them is closed. */

const KEYED = { COINGECKO_API_KEY: "CG-made-up" };
const name = (access: MarketAccess) => (access.keyed ? "key" : "open");

function setup(env: Record<string, string>) {
  let t = 1_000_000;
  const report = vi.fn();
  const ask = createWays(marketWays(env), { now: () => t, report });
  /** What the source answers on each way. */
  const answers: Record<string, () => string> = { open: () => "open", key: () => "key" };
  const taken: string[] = [];
  const send = async (access: MarketAccess) => {
    taken.push(name(access));
    return answers[name(access)]();
  };
  return { ask: () => ask(send), answers, taken, report, pass: (ms: number) => (t += ms) };
}
const tooOften = () => {
  throw new SourceLimitError();
};

describe("marketWays", () => {
  it("is the open interface alone without a key, and the open interface before the key with one", () => {
    expect(marketWays({}).map(name)).toEqual(["open"]);
    expect(marketWays(KEYED).map(name)).toEqual(["open", "key"]);
    expect(marketWays(KEYED)[0]).toEqual(marketAccess({}));
    expect(marketWays(KEYED)[1]).toEqual(marketAccess(KEYED));
  });

  it("asks with nothing but the key when the key is of a paid plan", () => {
    expect(marketWays({ ...KEYED, COINGECKO_API_PLAN: "pro" }).map(name)).toEqual(["key"]);
  });
});

describe("a question to the market source", () => {
  it("spends nothing of the key while the open interface answers", async () => {
    const s = setup(KEYED);
    expect(await s.ask()).toBe("open");
    expect(s.taken).toEqual(["open"]);
  });

  it("goes on with the key when the open interface has had its five calls of the minute", async () => {
    const s = setup(KEYED);
    for (let i = 0; i < 7; i += 1) await s.ask();
    expect(s.taken).toEqual(["open", "open", "open", "open", "open", "key", "key"]);
    s.pass(60_000);
    expect(await s.ask()).toBe("open");
  });

  it("goes on with the key at once when the open interface says it is asked too often, and leaves that alone for a minute", async () => {
    const s = setup(KEYED);
    s.answers.open = tooOften;
    expect(await s.ask()).toBe("key");
    expect(await s.ask()).toBe("key");
    expect(s.taken).toEqual(["open", "key", "key"]);
    s.pass(SOURCE_PAUSE_MS);
    s.answers.open = () => "open";
    expect(await s.ask()).toBe("open");
  });

  it("goes on with the key when the open interface turns the server away", async () => {
    const s = setup(KEYED);
    s.answers.open = () => {
      throw new SourceRefusedError("price pools", 403);
    };
    expect(await s.ask()).toBe("key");
    expect(s.report).toHaveBeenCalledOnce();
  });

  it("still answers from the open interface when the key's month is used up", async () => {
    const s = setup(KEYED);
    s.answers.key = tooOften;
    for (let i = 0; i < 5; i += 1) expect(await s.ask()).toBe("open");
    await expect(s.ask()).rejects.toBeInstanceOf(SourceLimitError);
    s.pass(60_000);
    expect(await s.ask()).toBe("open");
  });

  it("asks a refused key again after a minute, then after two, and never waits longer than an hour", async () => {
    const s = setup(KEYED);
    s.answers.open = tooOften;
    s.answers.key = tooOften;
    const tries = () => s.taken.filter((way) => way === "key").length;
    await expect(s.ask()).rejects.toBeInstanceOf(SourceLimitError);
    expect(tries()).toBe(1);
    s.pass(SOURCE_PAUSE_MS);
    await expect(s.ask()).rejects.toBeInstanceOf(SourceLimitError);
    expect(tries()).toBe(2);
    s.pass(SOURCE_PAUSE_MS);
    await expect(s.ask()).rejects.toBeInstanceOf(SourceLimitError);
    expect(tries()).toBe(2);
    s.pass(SOURCE_PAUSE_MS);
    await expect(s.ask()).rejects.toBeInstanceOf(SourceLimitError);
    expect(tries()).toBe(3);
    for (let i = 0; i < 10; i += 1) {
      s.pass(LONGEST_KEY_PAUSE_MS);
      await expect(s.ask()).rejects.toBeInstanceOf(SourceLimitError);
    }
    expect(tries()).toBe(13);
    // One answer, and the next refusal costs a minute again.
    s.pass(LONGEST_KEY_PAUSE_MS);
    s.answers.key = () => "key";
    expect(await s.ask()).toBe("key");
    s.answers.key = tooOften;
    await expect(s.ask()).rejects.toBeInstanceOf(SourceLimitError);
    const before = tries();
    s.pass(SOURCE_PAUSE_MS);
    await expect(s.ask()).rejects.toBeInstanceOf(SourceLimitError);
    expect(tries()).toBe(before + 1);
  });

  it("never makes the open interface wait longer than a minute, with or without a key", async () => {
    const s = setup({});
    s.answers.open = tooOften;
    for (let i = 0; i < 4; i += 1) {
      await expect(s.ask()).rejects.toBeInstanceOf(SourceLimitError);
      s.pass(SOURCE_PAUSE_MS);
    }
    expect(s.taken).toHaveLength(4);
  });

  it("does not spend the key on a source that is down", async () => {
    const s = setup(KEYED);
    s.answers.open = () => {
      throw new Error("trending: status 503");
    };
    await expect(s.ask()).rejects.toThrow("503");
    expect(s.taken).toEqual(["open"]);
  });
});
