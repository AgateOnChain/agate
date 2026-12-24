import { getAddressDecoder } from "@solana/kit";
import { describe, expect, it } from "vitest";
import type { ActivityTx } from "@/lib/solana/fetch";
import type { AccountSummary } from "@/lib/solana/types";
import { accountsDue, accountsToRead, balancesByOwner, BALANCE_ACCOUNTS_MAX, parseAccountList, readBalances } from "@/lib/token/balances";
import { buildTokenNetwork } from "@/lib/token/network";

const MINT = "So11111111111111111111111111111111111111112";
const OTHER = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const A = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const B = "4KfHWqcSJWsrTq19FLzFYm3cGN4oASAj7ZCiUoFx16KS";
const C = "Gbu7JAKhTVtGyRryg8cYPiKNhonXpUqbrZuCDjfUpump";

const transfer = (i: number, from: string, to: string, amount: number, asset = MINT): ActivityTx => ({
  sig: `sig${i}`,
  slot: 1000 + i,
  blockTime: 1_700_000_000 + i,
  status: "success",
  fee: "5000",
  feePayer: to,
  signers: [to],
  programs: [],
  category: "swap",
  movements: [
    { sig: `sig${i}`, ix: "0", kind: "transfer", basis: "instruction", asset, decimals: 6, amount: String(amount), from, to, fromAccount: `${from}-acc`, toAccount: `${to}-acc`, program: "p" },
  ],
  net: {},
});

const network = (txs: ActivityTx[], cap = 60) => buildTokenNetwork({ mint: MINT, txs, kinds: { pool: "program-account" }, holders: null, balances: {}, cap });

const tokenAccount = (address: string, owner: string, amount: string, mint = MINT): AccountSummary => ({
  address,
  kind: "token-account",
  ownerProgram: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  lamports: "2039280",
  executable: false,
  tokenAccount: { mint, owner, amount, decimals: 6 },
});
const missing = (address: string): AccountSummary => ({ address, kind: "unfunded", ownerProgram: null, lamports: "0", executable: false });

describe("accountsToRead", () => {
  it("lists the token account of every address in the picture, once", () => {
    const txs = [transfer(1, "pool", "w1", 100), transfer(2, "pool", "w1", 50), transfer(3, "w2", "pool", 10)];
    const list = accountsToRead(network(txs), txs, 50);
    expect(list).toHaveLength(3);
    // Each with the slot of the latest loaded transfer that touched it.
    expect(list).toContainEqual({ account: "w1-acc", owner: "w1", moved: 1002 });
    expect(list).toContainEqual({ account: "w2-acc", owner: "w2", moved: 1003 });
    expect(list).toContainEqual({ account: "pool-acc", owner: "pool", moved: 1003 });
  });

  it("leaves out accounts of other tokens and of addresses that are not drawn", () => {
    const txs = [transfer(1, "pool", "w1", 100), transfer(2, "pool", "w2", 1), transfer(3, "x", "y", 5, OTHER)];
    const list = accountsToRead(network(txs, 1), txs, 50);
    expect(list.map((r) => r.owner).sort()).toEqual(["pool", "w1"]);
  });

  it("reads the addresses that moved the most first when there is a limit", () => {
    const txs = [transfer(1, "pool", "small", 1), transfer(2, "pool", "large", 900), transfer(3, "pool", "middle", 50)];
    const list = accountsToRead(network(txs), txs, 3);
    expect(list.map((r) => r.owner)).toEqual(["pool", "large", "middle"]);
  });
});

describe("accountsDue", () => {
  const wanted = [
    { account: "a", owner: "w1", moved: 10 },
    { account: "b", owner: "w2", moved: 20 },
  ];

  it("asks for accounts that were never read", () => {
    expect(accountsDue(wanted, new Map())).toEqual(["a", "b"]);
    expect(accountsDue(wanted, new Map([["a", 10]]))).toEqual(["b"]);
  });

  it("asks again for an account that moved the token after it was read, and only for that one", () => {
    const read = new Map([
      ["a", 10],
      ["b", 20],
    ]);
    expect(accountsDue(wanted, read)).toEqual([]);
    expect(accountsDue([{ ...wanted[0], moved: 11 }, wanted[1]], read)).toEqual(["a"]);
  });

  it("does not ask again when older history is loaded", () => {
    const txs = [transfer(5, "pool", "w1", 100)];
    const read = new Map(accountsToRead(network(txs), txs, 50).map((r) => [r.account, r.moved]));
    const more = [...txs, transfer(1, "pool", "w1", 50)];
    expect(accountsDue(accountsToRead(network(more), more, 50), read)).toEqual([]);
  });
});

describe("readBalances", () => {
  it("reports what each token account of this mint holds", () => {
    const answer = readBalances(MINT, { "w1-acc": tokenAccount("w1-acc", "w1", "250"), "gone-acc": missing("gone-acc") });
    expect(answer).toEqual({
      "w1-acc": { owner: "w1", amount: "250", state: "open" },
      // An account that no longer exists holds nothing. Its owner cannot be read any more.
      "gone-acc": { owner: null, amount: "0", state: "closed" },
    });
  });

  it("takes a closed associated token account for an empty one", () => {
    // Most token accounts sit at an address derived from the wallet, which no key can sign for.
    // A node has nothing at that address once the account is closed, and the summary of nothing
    // at such an address is a derived address without an owner, not an unfunded wallet.
    const closed: AccountSummary = { address: "ata", kind: "pda", ownerProgram: null, lamports: "0", executable: false };
    expect(readBalances(MINT, { ata: closed })).toEqual({ ata: { owner: null, amount: "0", state: "closed" } });
  });

  it("does not take a derived address that holds SOL for a closed token account", () => {
    const funded: AccountSummary = { address: "pda", kind: "pda", ownerProgram: "11111111111111111111111111111111", lamports: "890880", executable: false };
    expect(readBalances(MINT, { pda: funded })).toEqual({});
  });

  it("does not answer for an account of another token, or for something that is not a token account", () => {
    const wallet: AccountSummary = { address: "w", kind: "wallet", ownerProgram: "11111111111111111111111111111111", lamports: "5", executable: false };
    expect(readBalances(MINT, { "o-acc": tokenAccount("o-acc", "w1", "9", OTHER), w: wallet })).toEqual({});
  });
});

describe("balancesByOwner", () => {
  it("adds up the accounts of one owner", () => {
    const wanted = [
      { account: "a1", owner: "w1" },
      { account: "a2", owner: "w1" },
      { account: "b1", owner: "w2" },
    ];
    const out = balancesByOwner(wanted, {
      a1: { owner: "w1", amount: "100", state: "open" },
      a2: { owner: "w1", amount: "23", state: "open" },
      b1: { owner: null, amount: "0", state: "closed" },
    });
    expect(out).toEqual({ w1: BigInt(123), w2: BigInt(0) });
  });

  it("says nothing about an owner whose account was not answered", () => {
    expect(balancesByOwner([{ account: "a1", owner: "w1" }], {})).toEqual({});
  });

  it("believes the chain when an account has changed hands", () => {
    const out = balancesByOwner([{ account: "a1", owner: "w1" }], { a1: { owner: "w9", amount: "5", state: "open" } });
    expect(out).toEqual({ w9: BigInt(5) });
  });
});

describe("parseAccountList", () => {
  it("accepts addresses separated by commas and drops repeats", () => {
    expect(parseAccountList(`${A},${B},${A}`)).toEqual({ accounts: [A, B] });
  });

  it("refuses an empty list, anything that is not an address, and more than the limit", () => {
    expect(parseAccountList(null)).toHaveProperty("error");
    expect(parseAccountList("")).toHaveProperty("error");
    expect(parseAccountList(`${A},not-an-address`)).toHaveProperty("error");
    // Repeats are dropped first, so the same address many times over is still one.
    expect(parseAccountList(Array.from({ length: BALANCE_ACCOUNTS_MAX + 1 }, () => C).join(","))).toEqual({ accounts: [C] });
    const decode = getAddressDecoder();
    const distinct = Array.from({ length: BALANCE_ACCOUNTS_MAX + 1 }, (_, i) => decode.decode(new Uint8Array(32).fill(7).map((v, j) => (j === 0 ? i + 1 : v))));
    expect(new Set(distinct).size).toBe(BALANCE_ACCOUNTS_MAX + 1);
    expect(parseAccountList(distinct.slice(0, BALANCE_ACCOUNTS_MAX).join(","))).toEqual({ accounts: distinct.slice(0, BALANCE_ACCOUNTS_MAX) });
    expect(parseAccountList(distinct.join(","))).toHaveProperty("error");
    // One request to a node answers for at most 100 accounts.
    expect(BALANCE_ACCOUNTS_MAX).toBeLessThanOrEqual(100);
  });
});
