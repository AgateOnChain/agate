import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { NotFoundError, type SignatureRow } from "@/lib/solana/fetch";
import { readLaunch, type FoundBlock, type LaunchLimits, type LaunchSource } from "@/lib/solana/launch";
import { parseTransaction, type RawTransaction } from "@/lib/solana/parse";
import { RpcError } from "@/lib/solana/rpc";
import type { AccountSummary, ParsedTx } from "@/lib/solana/types";

const dir = fileURLToPath(new URL("./fixtures/launch/", import.meta.url));
const recorded = (name: string): ParsedTx => {
  const { signature, ...raw } = JSON.parse(readFileSync(dir + name + ".json", "utf8"));
  return parseTransaction(signature, raw as RawTransaction);
};

const MINT = "Gbu7JAKhTVtGyRryg8cYPiKNhonXpUqbrZuCDjfUpump";
const CURVE = "CbSJFM2zayShD982jS3Cw22YkXRtQF4taxUoj2MF8hY7";
const PUMP = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
const SYSTEM = "11111111111111111111111111111111";
const SUPPLY = "939129589000000";

const creation = recorded("creation");
const buy = recorded("buy-in-creation-block");
const failedBuy = recorded("failed-buy-in-creation-block");
const secondBuy = recorded("second-buy-in-creation-block");
const laterBuy = recorded("buy-two-blocks-later");

const CREATOR = creation.feePayer;
const FIRST = buy.feePayer;
const SECOND = secondBuy.feePayer;
const accountOf = (tx: ParsedTx, owner: string) => Object.entries(tx.tokenAccounts).find(([, a]) => a.mint === MINT && a.owner === owner)![0];

const row = (tx: ParsedTx): SignatureRow => ({ signature: tx.sig, slot: tx.slot, blockTime: tx.blockTime, failed: tx.status === "failed" });
/** As a node lists them: newest first. */
const HISTORY = [laterBuy, secondBuy, failedBuy, buy, creation];

const unfunded = (address: string): AccountSummary => ({ address, kind: "unfunded", ownerProgram: null, lamports: "0", executable: false });
const mintAccount: AccountSummary = {
  address: MINT,
  kind: "mint",
  ownerProgram: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  lamports: "1461600",
  executable: false,
  mint: { address: MINT, program: "spl-token", decimals: 6, supply: SUPPLY, mintAuthority: null, freezeAuthority: null, extensions: [], rules: [] },
};
const curveAccount: AccountSummary = { address: CURVE, kind: "program-account", ownerProgram: PUMP, lamports: "1941840", executable: false };
const holding = (account: string, owner: string, amount: string): AccountSummary => ({
  address: account,
  kind: "token-account",
  ownerProgram: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  lamports: "2039280",
  executable: false,
  tokenAccount: { mint: MINT, owner, amount, decimals: 6 },
});

interface Fake extends LaunchSource {
  calls: { accounts: string[][]; signatures: number; tx: string[] };
}

function fake(opts: { history?: ParsedTx[]; accounts?: AccountSummary[]; failBalances?: boolean } = {}): Fake {
  const history = opts.history ?? HISTORY;
  const table = new Map<string, AccountSummary>([mintAccount, curveAccount, ...(opts.accounts ?? [])].map((a) => [a.address, a]));
  const calls: Fake["calls"] = { accounts: [], signatures: 0, tx: [] };
  return {
    calls,
    async accounts(addresses) {
      calls.accounts.push(addresses);
      if (opts.failBalances && calls.accounts.length > 1) throw new RpcError("PROVIDER_LIMIT", "busy");
      return Object.fromEntries(addresses.map((a) => [a, table.get(a) ?? unfunded(a)]));
    },
    async signatures(address, limit, before) {
      calls.signatures += 1;
      expect(address).toBe(CURVE);
      const rows = history.map(row);
      const start = before ? rows.findIndex((r) => r.signature === before) + 1 : 0;
      return rows.slice(start, start + limit);
    },
    async tx(sig) {
      calls.tx.push(sig);
      const hit = history.find((t) => t.sig === sig);
      if (!hit) throw new NotFoundError("not recorded");
      return hit;
    },
  };
}

const LIMITS: LaunchLimits = { pageSize: 1000, pages: 14, txs: 60 };

describe("readLaunch", () => {
  it("reads the creation block of a pump.fun token from the oldest signatures of its bonding-curve account", async () => {
    const source = fake();
    const reading = await readLaunch(MINT, source, LIMITS);
    expect(reading.status).toBe("found");
    expect(reading.curve).toBe(CURVE);
    expect(reading.signaturesRead).toBe(5);
    expect(reading.block!.creation).toBe(creation.sig);
    expect(reading.block!.buyers.map((b) => b.address)).toEqual([FIRST, SECOND, CREATOR]);
    expect(reading.supply).toBe(SUPPLY);
    expect(reading.decimals).toBe(6);
    expect(reading.capped).toBe(false);
  });

  it("asks for the successful transactions of the first block only, and still counts the failed one", async () => {
    const source = fake();
    const reading = await readLaunch(MINT, source, LIMITS);
    expect([...source.calls.tx].sort()).toEqual([creation.sig, buy.sig, secondBuy.sig].sort());
    expect(reading.block!.txs).toBe(4);
    expect(reading.block!.failed).toBe(1);
  });

  it("does not count a pool that was filled in the same block as a buyer", async () => {
    const intoPool = { ...buy, programs: [...buy.programs, "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA"] };
    const pool: AccountSummary = { address: FIRST, kind: "program-account", ownerProgram: "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA", lamports: "1", executable: false };
    const all = (await readLaunch(MINT, fake(), LIMITS)).block!;
    const { block } = await readLaunch(MINT, fake({ history: [laterBuy, secondBuy, failedBuy, intoPool, creation], accounts: [pool] }), LIMITS);
    expect(block!.buyers.map((b) => b.address)).toEqual([SECOND, CREATOR]);
    expect(BigInt(block!.bought)).toBe(BigInt(all.bought) - BigInt(all.buyers[0].bought));
  });

  it("follows the list of signatures page by page to its end, also when the first block is longer than a page", async () => {
    const source = fake();
    const reading = await readLaunch(MINT, source, { ...LIMITS, pageSize: 2 });
    expect(source.calls.signatures).toBe(3);
    expect(reading.signaturesRead).toBe(5);
    expect(reading.block!.buyers.map((b) => b.address)).toEqual([FIRST, SECOND, CREATOR]);
    expect(reading.block!.txs).toBe(4);
  });

  it("asks once more when the last page was exactly full, since only an empty page ends the list", async () => {
    const source = fake();
    const reading = await readLaunch(MINT, source, { ...LIMITS, pageSize: 5 });
    expect(source.calls.signatures).toBe(2);
    expect(reading.status).toBe("found");
  });

  it("stops at the page limit and says the history is too long, without reading a transaction", async () => {
    const source = fake();
    const reading = await readLaunch(MINT, source, { ...LIMITS, pageSize: 2, pages: 2 });
    expect(reading.status).toBe("too-much-history");
    expect(reading.signaturesRead).toBe(4);
    expect(reading.block).toBeNull();
    expect(source.calls.tx).toEqual([]);
  });

  it("reports a mint that has no bonding-curve account, and reads no history for it", async () => {
    const source = fake({ accounts: [unfunded(CURVE)] });
    const reading = await readLaunch(MINT, source, LIMITS);
    expect(reading.status).toBe("no-curve");
    expect(reading.supply).toBe(SUPPLY);
    expect(source.calls.signatures).toBe(0);
  });

  it("does not take SOL someone sent to the derived address for a bonding curve", async () => {
    const source = fake({ accounts: [{ address: CURVE, kind: "pda", ownerProgram: SYSTEM, lamports: "1000000", executable: false }] });
    expect((await readLaunch(MINT, source, LIMITS)).status).toBe("no-curve");
  });

  it("says so when the oldest block of the curve does not create the token", async () => {
    const reading = await readLaunch(MINT, fake({ history: [laterBuy, buy] }), LIMITS);
    expect(reading.status).toBe("no-creation");
    expect(reading.block).toBeNull();
    expect(reading.signaturesRead).toBe(2);
  });

  it("refuses an address that is not a token mint", async () => {
    const source = fake({ accounts: [{ address: MINT, kind: "wallet", ownerProgram: SYSTEM, lamports: "5", executable: false }] });
    await expect(readLaunch(MINT, source, LIMITS)).rejects.toBeInstanceOf(NotFoundError);
    expect(source.calls.signatures).toBe(0);
  });

  it("reads at most the given number of transactions from a crowded first block, oldest first, and says it stopped", async () => {
    const source = fake();
    const reading = await readLaunch(MINT, source, { ...LIMITS, txs: 2 });
    expect([...source.calls.tx].sort()).toEqual([creation.sig, buy.sig].sort());
    expect(reading.capped).toBe(true);
    expect(reading.block!.buyers.map((b) => b.address)).toEqual([FIRST, CREATOR]);
    expect(reading.block!.txs).toBe(4);
  });

  it("adds what the accounts the buyers received into hold now", async () => {
    const kept = holding(accountOf(creation, CREATOR), CREATOR, "5000000");
    const sold = holding(accountOf(buy, FIRST), FIRST, "0");
    // The second buyer's account is not in the table: the node answers that it no longer exists.
    const source = fake({ accounts: [kept, sold] });
    const reading = await readLaunch(MINT, source, LIMITS);
    expect(reading.held).toEqual({ [CREATOR]: "5000000", [FIRST]: "0", [SECOND]: "0" });
    expect(reading.heldTotal).toBe("5000000");
    expect(reading.heldRead).toBe(3);
    expect(source.calls.accounts).toHaveLength(2);
    expect([...source.calls.accounts[1]].sort()).toEqual([accountOf(creation, CREATOR), accountOf(buy, FIRST), accountOf(secondBuy, SECOND)].sort());
  });

  it("keeps the creation block when the balances cannot be read, and leaves them unknown", async () => {
    const reading = await readLaunch(MINT, fake({ failBalances: true }), LIMITS);
    expect(reading.status).toBe("found");
    expect(reading.block!.buyers).toHaveLength(3);
    expect(reading.held).toEqual({});
    expect(reading.heldTotal).toBeNull();
    expect(reading.heldRead).toBe(0);
  });

  it("reads a creation once: a second reading takes the block from the memo and only reads the balances again", async () => {
    const store = new Map<string, FoundBlock>();
    const memo = { get: (mint: string) => store.get(mint), set: (mint: string, found: FoundBlock) => void store.set(mint, found) };
    const first = await readLaunch(MINT, fake(), LIMITS, memo);
    const source = fake({ accounts: [holding(accountOf(buy, FIRST), FIRST, "42")] });
    const second = await readLaunch(MINT, source, LIMITS, memo);
    expect(source.calls.signatures).toBe(0);
    expect(source.calls.tx).toEqual([]);
    expect(second.block).toEqual(first.block);
    expect(second.signaturesRead).toBe(5);
    expect(second.held[FIRST]).toBe("42");
  });

  it("does not remember a history that was too long, so a later reading with more room can succeed", async () => {
    const store = new Map<string, FoundBlock>();
    const memo = { get: (mint: string) => store.get(mint), set: (mint: string, found: FoundBlock) => void store.set(mint, found) };
    await readLaunch(MINT, fake(), { ...LIMITS, pageSize: 2, pages: 2 }, memo);
    expect((await readLaunch(MINT, fake(), LIMITS, memo)).status).toBe("found");
  });
});
