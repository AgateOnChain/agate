import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { firstFunding, MAX_TRACE_STEPS, nextStep, type FundingHop } from "@/lib/roots/funding";
import { parseTransaction, type RawTransaction } from "@/lib/solana/parse";
import { SOL_ASSET, type Movement, type ParsedTx } from "@/lib/solana/types";

const dir = fileURLToPath(new URL("./fixtures/", import.meta.url));
function load(name: string): ParsedTx {
  const { signature, ...raw } = JSON.parse(readFileSync(dir + name + ".json", "utf8"));
  return parseTransaction(signature, raw as RawTransaction);
}

const FEE_WALLET = "HqUTDp1k1kp4cXJzi4xfobfE2dcbV8kH1PHefTGwWmfT";
const BOT = "GcjEaR2uUEubZEGqW2WoqMg1AmbVuL5DnXmMeLsFLQo4";
const TEAM = "AZ8A7mXcfuTR9WenYaMiU8po67qEc3eURuE4Q1adNQy5";
const SYSTEM = "11111111111111111111111111111111";

const move = (from: string | null, to: string | null, amount: number, extra: Partial<Movement> = {}): Movement => ({
  sig: "s",
  ix: "0",
  kind: "transfer",
  basis: "instruction",
  asset: SOL_ASSET,
  decimals: 9,
  amount: String(amount),
  from,
  to,
  program: SYSTEM,
  ...extra,
});
const tx = (sig: string, movements: Movement[], status: ParsedTx["status"] = "success", solChanges: Record<string, string> = {}): ParsedTx => ({
  sig,
  slot: 1,
  blockTime: 1,
  status,
  fee: "5000",
  feePayer: "payer",
  signers: ["payer"],
  programs: [SYSTEM],
  category: "transfer",
  movements,
  solChanges,
  tokenChanges: {},
  mintDecimals: {},
  tokenAccounts: {},
});

describe("first funding of an address", () => {
  it("reads the senders of a real fee split, for each wallet that received a share", () => {
    const split = load("fee-claim-split");
    const bot = firstFunding([split], BOT);
    const team = firstFunding([split], TEAM);
    expect(bot?.sources.map((s) => s.address)).toEqual([FEE_WALLET]);
    expect(team?.sources.map((s) => s.address)).toEqual([FEE_WALLET]);
    expect(bot?.sources[0]).toMatchObject({ basis: "instruction", program: SYSTEM });
    // The amounts are the ones the parser test reads from the same transaction by hand.
    expect(bot?.received).toBe("34826000");
    expect(team?.received).toBe("28306000");
    // What the fee wallet received in this transaction came out of a program account, not from the wallets it paid.
    const fee = firstFunding([split], FEE_WALLET);
    expect(fee?.sources.map((s) => [s.address, s.lamports])).toEqual([["HEXHQrxzsPTGUvzUd9vZfrSSaJj9xizYw1eTrYA6iNgR", "87077471"]]);
  });

  it("takes the first transaction in which SOL arrives, not the first transaction", () => {
    const list = [tx("a", [move("me", "other", 5)]), tx("b", [move("x", "me", 0)]), tx("c", [move("funder", "me", 700), move("second", "me", 300)]), tx("d", [move("late", "me", 9000)])];
    const f = firstFunding(list, "me");
    expect(f?.sig).toBe("c");
    expect(f?.sources.map((s) => [s.address, s.lamports])).toEqual([
      ["funder", "700"],
      ["second", "300"],
    ]);
    expect(f?.received).toBe("1000");
    expect(f?.unattributed).toBe("0");
  });

  it("adds up several transfers from one sender and orders senders by amount", () => {
    const f = firstFunding([tx("a", [move("small", "me", 10), move("big", "me", 40), move("small", "me", 15), move("big", "me", 1)])], "me");
    expect(f?.sources.map((s) => [s.address, s.lamports])).toEqual([
      ["big", "41"],
      ["small", "25"],
    ]);
  });

  it("skips failed transactions, other assets and SOL the address sent to itself", () => {
    const list = [tx("failed", [move("x", "me", 5)], "failed"), tx("token", [move("x", "me", 5, { asset: "SomeMint", decimals: 6 })]), tx("self", [move("me", "me", 5)])];
    expect(firstFunding(list, "me")).toBeNull();
  });

  it("reports SOL that arrived without a named sender as such", () => {
    const settled = move(null, "me", 123, { kind: "program-settled", basis: "balance-change", ix: "bal" });
    const f = firstFunding([tx("a", [settled], "success", { me: "123" })], "me");
    expect(f?.sources).toEqual([]);
    expect(f?.unattributed).toBe("123");
    expect(f?.received).toBe("0");
  });

  it("does not count rent that someone paid into a token account of the address", () => {
    // A stranger sends a token to a fresh address and pays for the token account. The address itself still has no SOL.
    const rent = move("stranger", "me", 2039280, { kind: "account-funding", toAccount: "my-token-account" });
    const later = tx("b", [move("funder", "me", 5000000)], "success", { me: "5000000" });
    const f = firstFunding([tx("a", [rent], "success", { "my-token-account": "2039280", stranger: "-2044280" }), later], "me");
    expect(f?.sig).toBe("b");
    expect(f?.sources.map((s) => s.address)).toEqual(["funder"]);
  });

  it("ignores a balance-derived row when the address's own balance did not go up", () => {
    const settled = move("pool", "me", 900, { kind: "program-settled", basis: "balance-change", ix: "bal" });
    expect(firstFunding([tx("a", [settled], "success", { "my-token-account": "900", pool: "-900" })], "me")).toBeNull();
    expect(firstFunding([tx("a", [settled], "success", { me: "900", pool: "-900" })], "me")?.sources[0]).toMatchObject({ address: "pool", basis: "balance-change" });
  });
});

describe("where a trace goes next", () => {
  const hop = (over: Partial<FundingHop> = {}): FundingHop => ({
    address: "me",
    status: "found",
    signaturesRead: 12,
    firstSeen: { sig: "a", blockTime: 1 },
    funding: { sig: "a", slot: 1, blockTime: 1, sources: [{ address: "funder", lamports: "5", basis: "instruction", program: SYSTEM }], received: "5", unattributed: "0" },
    accounts: { funder: { kind: "wallet", ownerProgram: SYSTEM } },
    labels: {},
    ...over,
  });

  it("follows the largest sender when it is a wallet", () => {
    expect(nextStep(hop(), new Set(["me"]), 1)).toEqual({ next: "funder" });
  });

  it("ends with the reason the reading gives", () => {
    expect(nextStep(hop({ status: "no-history", funding: null }), new Set(), 1)).toEqual({ end: { reason: "no-history" } });
    expect(nextStep(hop({ status: "no-incoming", funding: null }), new Set(), 1)).toEqual({ end: { reason: "no-incoming" } });
    expect(nextStep(hop({ status: "too-much-history", funding: null, signaturesRead: 4000 }), new Set(), 1)).toEqual({ end: { reason: "too-much-history", read: 4000 } });
    expect(nextStep(hop({ funding: { ...hop().funding!, sources: [], unattributed: "9" } }), new Set(), 1)).toEqual({ end: { reason: "no-sender" } });
  });

  it("does not walk in a circle", () => {
    expect(nextStep(hop(), new Set(["me", "funder"]), 2)).toEqual({ end: { reason: "loop" } });
  });

  it("stops at an account only a program can move", () => {
    expect(nextStep(hop({ accounts: { funder: { kind: "pda", ownerProgram: "prog" } } }), new Set(["me"]), 1)).toEqual({ end: { reason: "program-held", program: "prog" } });
  });

  it("stops after the step limit", () => {
    expect(nextStep(hop(), new Set(["me"]), MAX_TRACE_STEPS)).toEqual({ end: { reason: "depth" } });
    expect(nextStep(hop(), new Set(["me"]), MAX_TRACE_STEPS - 1)).toEqual({ next: "funder" });
  });
});
