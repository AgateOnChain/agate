import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as fc from "fast-check";
import { AccountScan, ScanCut } from "@/lib/solana/account-scan";

/**
 * Reading every token account of a mint from a node's own answer, piece by piece.
 * The accounts and nodes here are made up; nothing leaves the machine.
 */

const base64 = (amount: bigint) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(amount);
  return b.toString("base64");
};
const row = (address: string, amount: bigint) => ({ pubkey: address, account: { lamports: 767350, data: [base64(amount), "base64"], owner: "TokenProgram", executable: false, rentEpoch: 0, space: 165 } });
const answer = (rows: unknown[]) => JSON.stringify({ jsonrpc: "2.0", result: rows, id: 1 });

const scan = (text: string, keep: number, size = text.length) => {
  const s = new AccountScan(keep);
  for (let i = 0; i < text.length; i += size) s.push(Buffer.from(text.slice(i, i + size)));
  return s.end();
};

describe("scanning the token accounts of a mint", () => {
  it("keeps the largest and counts those that hold something", () => {
    const res = scan(answer([row("a", BigInt(5)), row("b", BigInt(0)), row("c", BigInt(900)), row("d", BigInt(40))]), 2);
    expect(res).toEqual({
      largest: [
        { address: "c", amount: "900" },
        { address: "d", amount: "40" },
      ],
      holding: 3,
      accounts: 4,
    });
  });

  it("finds the same whatever pieces the answer arrives in, and whichever field comes first", async () => {
    const amounts = fc.array(fc.bigInt({ min: BigInt(0), max: BigInt("18446744073709551615") }), { maxLength: 30 });
    await fc.assert(
      fc.property(amounts, fc.integer({ min: 1, max: 400 }), fc.integer({ min: 1, max: 12 }), fc.boolean(), (list, size, keep, turned) => {
        const rows = list.map((a, i) => {
          const r = row(`address${i}`, a);
          return turned ? { account: r.account, pubkey: r.pubkey } : r;
        });
        const res = scan(answer(rows), keep, size);
        const want = list
          .map((a, i) => ({ address: `address${i}`, a }))
          .filter((x) => x.a > BigInt(0))
          .sort((x, y) => (x.a === y.a ? 0 : x.a > y.a ? -1 : 1));
        expect(res.accounts).toBe(list.length);
        expect(res.holding).toBe(want.length);
        expect(res.largest.map((l) => l.amount)).toEqual(want.slice(0, keep).map((x) => x.a.toString()));
      }),
      { numRuns: 150 },
    );
  });

  it("never passes off an answer that broke off as the whole list", () => {
    const whole = answer([row("a", BigInt(5)), row("b", BigInt(7))]);
    expect(() => scan(whole.slice(0, whole.indexOf('{"pubkey":"b"')), 5)).toThrow(ScanCut);
    for (let length = 0; length < whole.indexOf("]", whole.lastIndexOf("165")); length++) expect(() => scan(whole.slice(0, length), 5), String(length)).toThrow(ScanCut);
    expect(scan(whole, 5).accounts).toBe(2);
    expect(scan(answer([]), 5)).toEqual({ largest: [], holding: 0, accounts: 0 });
  });

  it("hands over what a node says when it refuses", () => {
    const s = new AccountScan(5);
    s.push(Buffer.from(JSON.stringify({ jsonrpc: "2.0", error: { code: -32010, message: "excluded from account secondary indexes" }, id: 1 })));
    expect(s.refusal()).toEqual({ code: -32010, message: "excluded from account secondary indexes" });
  });
});

const KEYED = "https://rpc.example.test";
const PUBLIC = "https://api.mainnet-beta.solana.com";
const MINT = "So11111111111111111111111111111111111111112";

describe("the largest accounts of a token", () => {
  let calls: { url: string; method: string }[];
  let reply: (url: string, method: string) => { status?: number; text: string };

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("HELIUS_API_KEY", "");
    vi.stubEnv("SOLANA_RPC_URL", "");
    vi.stubEnv("AGATE_DISABLE_PUBLIC_RPC", "");
    calls = [];
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      const method = JSON.parse(String(init.body)).method as string;
      calls.push({ url, method });
      const a = reply(url, method);
      return Promise.resolve(new Response(a.text, { status: a.status ?? 200 }));
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("are read from all accounts of the mint when no keyed provider is there, one time for several visitors", async () => {
    reply = () => ({ text: answer([row("small", BigInt(3)), row("large", BigInt(80))]) });
    const { largestTokenAccounts } = await import("@/lib/solana/rpc");
    const [a, b] = await Promise.all([largestTokenAccounts(MINT, "TokenProgram"), largestTokenAccounts(MINT, "TokenProgram")]);
    expect(a).toEqual({ rows: [{ address: "large", amount: "80" }, { address: "small", amount: "3" }], holding: 2 });
    expect(b).toEqual(a);
    await largestTokenAccounts(MINT, "TokenProgram");
    // The method the public endpoints refuse is not even tried: a refusal would make them rest for everyone.
    expect(calls).toEqual([{ url: PUBLIC, method: "getProgramAccounts" }]);
  });

  it("come from the keyed provider's own list when there is one", async () => {
    vi.stubEnv("SOLANA_RPC_URL", KEYED);
    reply = () => ({ text: JSON.stringify({ jsonrpc: "2.0", id: 1, result: { value: [{ address: "x", amount: "9" }] } }) });
    const { largestTokenAccounts } = await import("@/lib/solana/rpc");
    expect(await largestTokenAccounts(MINT, "TokenProgram")).toEqual({ rows: [{ address: "x", amount: "9" }], holding: null });
    expect(calls).toEqual([{ url: KEYED, method: "getTokenLargestAccounts" }]);
  });

  it("fall back to reading all accounts when the keyed provider refuses its list", async () => {
    vi.stubEnv("SOLANA_RPC_URL", KEYED);
    reply = (url) => (url === KEYED ? { status: 500, text: "{}" } : { text: answer([row("only", BigInt(1))]) });
    const { largestTokenAccounts } = await import("@/lib/solana/rpc");
    expect((await largestTokenAccounts(MINT, "TokenProgram")).rows).toEqual([{ address: "only", amount: "1" }]);
  });

  it("are not read past the limit of a host, and asking again does not read them again", async () => {
    reply = () => ({ text: answer([1, 2, 3, 4, 5].map((n) => row(`a${n}`, BigInt(n)))) });
    const { largestTokenAccounts, scanLimit } = await import("@/lib/solana/rpc");
    scanLimit.accounts = 3;
    for (let i = 0; i < 2; i++) await expect(largestTokenAccounts(MINT, "TokenProgram")).rejects.toMatchObject({ code: "PROVIDER_ERROR", message: expect.stringContaining("too many accounts") });
    expect(calls).toHaveLength(1);
  });

  it("are not guessed: a refusal and a broken answer both end in an error, and the next visitor asks again", async () => {
    reply = () => ({ status: 429, text: "{}" });
    const { largestTokenAccounts } = await import("@/lib/solana/rpc");
    await expect(largestTokenAccounts(MINT, "TokenProgram")).rejects.toMatchObject({ code: "PROVIDER_LIMIT" });
    reply = () => ({ text: answer([row("a", BigInt(5))]).slice(0, 60) });
    await expect(largestTokenAccounts(MINT, "TokenProgram")).rejects.toMatchObject({ code: "PROVIDER_ERROR" });
    reply = () => ({ text: answer([row("a", BigInt(5))]) });
    await expect(largestTokenAccounts(MINT, "TokenProgram")).resolves.toMatchObject({ holding: 1 });
  });
});
