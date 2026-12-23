import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseTransaction, type RawTransaction } from "@/lib/solana/parse";
import type { ParsedTx } from "@/lib/solana/types";
import { firstBlock, heldNow, readLaunchBlock, type LaunchBlock } from "@/lib/token/launch";

const dir = fileURLToPath(new URL("./fixtures/launch/", import.meta.url));

function recorded(name: string): ParsedTx {
  const { signature, ...raw } = JSON.parse(readFileSync(dir + name + ".json", "utf8"));
  return parseTransaction(signature, raw as RawTransaction);
}

/** The Snowball mint and the pump.fun bonding-curve account its first trades went through. */
const MINT = "Gbu7JAKhTVtGyRryg8cYPiKNhonXpUqbrZuCDjfUpump";
const CURVE = "CbSJFM2zayShD982jS3Cw22YkXRtQF4taxUoj2MF8hY7";

const creation = recorded("creation");
const buy = recorded("buy-in-creation-block");
const secondBuy = recorded("second-buy-in-creation-block");
const failedBuy = recorded("failed-buy-in-creation-block");
const laterBuy = recorded("buy-two-blocks-later");

/** The wallet that signed the creation next to the new mint, and the two that bought in the same block. */
const CREATOR = creation.signers.find((s) => s !== MINT)!;
const FIRST = buy.feePayer;
const SECOND = secondBuy.feePayer;

const big = (v: string | number) => BigInt(v);

/** A transaction with only what the launch reading looks at. */
function tx(over: Partial<ParsedTx> & { sig: string; slot: number }): ParsedTx {
  return {
    blockTime: 1_700_000_000,
    status: "success",
    fee: "5000",
    feePayer: "payer",
    signers: ["payer"],
    programs: [],
    category: "swap",
    movements: [],
    solChanges: {},
    tokenChanges: {},
    mintDecimals: {},
    tokenAccounts: {},
    ...over,
  };
}

/** A creation that mints `supply` of token "M" to the curve "C" in block 10. */
const created = (supply = "1000"): ParsedTx =>
  tx({
    sig: "create",
    slot: 10,
    signers: ["dev", "M"],
    feePayer: "dev",
    movements: [{ sig: "create", ix: "0", kind: "mint", basis: "instruction", asset: "M", decimals: 6, amount: supply, from: null, to: "C", program: "token" }],
    tokenChanges: { "C:M": supply },
    tokenAccounts: { cAcc: { mint: "M", owner: "C" } },
  });

const trade = (sig: string, owner: string, change: string, slot = 10): ParsedTx =>
  tx({ sig, slot, signers: [owner], feePayer: owner, tokenChanges: { [`${owner}:M`]: change, "C:M": String(-big(change)) }, tokenAccounts: { [`${owner}Acc`]: { mint: "M", owner }, cAcc: { mint: "M", owner: "C" } } });

describe("readLaunchBlock on the recorded creation of a pump.fun token", () => {
  const block = readLaunchBlock([creation, buy, failedBuy, secondBuy, laterBuy], MINT, CURVE)!;

  it("finds the transaction that minted the supply and the block it is in", () => {
    expect(block).not.toBeNull();
    expect(block.creation).toBe(creation.sig);
    expect(block.slot).toBe(387553412);
    expect(block.blockTime).toBe(creation.blockTime);
    expect(block.minted).toBe("1000000000000000");
  });

  it("names who signed the creation and leaves out the new mint, which signs its own creation", () => {
    expect(creation.signers).toContain(MINT);
    expect(block.signers).toEqual([CREATOR]);
  });

  it("counts what the signer of the creation bought inside the creation transaction", () => {
    const own = block.buyers.find((b) => b.address === CREATOR)!;
    expect(own.bought).toBe("15664233526476");
    expect(own.signedCreation).toBe(true);
  });

  it("lists everyone the block left with more of the token, largest first", () => {
    expect(block.buyers.map((b) => [b.address, b.bought])).toEqual([
      [FIRST, "56852290930454"],
      [SECOND, "38499205067294"],
      [CREATOR, "15664233526476"],
    ]);
    expect(block.buyers.filter((b) => b.signedCreation).map((b) => b.address)).toEqual([CREATOR]);
    expect(block.bought).toBe("111015729524224");
  });

  it("does not count the bonding-curve account, which received the minted supply", () => {
    expect(big(creation.tokenChanges[`${CURVE}:${MINT}`])).toBeGreaterThan(big(0));
    expect(block.buyers.some((b) => b.address === CURVE)).toBe(false);
  });

  it("leaves out a purchase from a later block", () => {
    expect(laterBuy.slot).toBe(block.slot + 2);
    expect(block.buyers.some((b) => b.address === laterBuy.feePayer)).toBe(false);
  });

  it("counts a failed transaction of the block and lets it move nothing", () => {
    expect(block.txs).toBe(4);
    expect(block.failed).toBe(1);
    expect(block.buyers.some((b) => b.address === failedBuy.feePayer)).toBe(false);
  });

  it("names the token account each buyer received into", () => {
    const account = Object.entries(buy.tokenAccounts).find(([, a]) => a.mint === MINT && a.owner === FIRST)![0];
    expect(block.buyers.find((b) => b.address === FIRST)!.accounts).toEqual([account]);
  });
});

describe("readLaunchBlock", () => {
  it("finds nothing when none of the transactions created the token", () => {
    expect(readLaunchBlock([buy, secondBuy], MINT, CURVE)).toBeNull();
    expect(readLaunchBlock([], MINT, CURVE)).toBeNull();
  });

  it("does not take a failed creation for the creation", () => {
    expect(readLaunchBlock([{ ...created(), status: "failed" }, trade("a", "w1", "100")], "M", "C")).toBeNull();
  });

  it("does not take the creation of another token for it", () => {
    expect(readLaunchBlock([created()], "OTHER", "C")).toBeNull();
  });

  it("counts an address that bought and sold in the block with what it was left with", () => {
    const block = readLaunchBlock([created(), trade("a", "w1", "100"), trade("b", "w1", "-40"), trade("c", "w2", "50"), trade("d", "w2", "-50")], "M", "C")!;
    expect(block.buyers.map((b) => [b.address, b.bought])).toEqual([["w1", "60"]]);
    expect(block.bought).toBe("60");
  });

  it("orders buyers of the same amount by address, so the list does not jump between two reads", () => {
    const block = readLaunchBlock([created(), trade("a", "w2", "70"), trade("b", "w1", "70")], "M", "C")!;
    expect(block.buyers.map((b) => b.address)).toEqual(["w1", "w2"]);
  });

  it("ignores what happened to other tokens in the block", () => {
    const other = tx({ sig: "o", slot: 10, tokenChanges: { "w9:OTHER": "500" }, tokenAccounts: { w9Acc: { mint: "OTHER", owner: "w9" } } });
    expect(readLaunchBlock([created(), other], "M", "C")!.buyers).toEqual([]);
  });

  it("adds up to the total for any set of trades, and never lists an address the block left with nothing", async () => {
    const owner = fc.constantFrom("w1", "w2", "w3", "w4", "w5");
    const change = fc.integer({ min: -900, max: 900 }).filter((n) => n !== 0);
    await fc.assert(
      fc.property(fc.array(fc.tuple(owner, change, fc.boolean()), { maxLength: 24 }), (rows) => {
        const txs = rows.map(([o, c, inBlock], i) => trade("t" + i, o, String(c), inBlock ? 10 : 11));
        const block = readLaunchBlock([created(), ...txs], "M", "C")!;
        const expected = new Map<string, bigint>();
        for (const [o, c, inBlock] of rows) if (inBlock) expected.set(o, (expected.get(o) ?? big(0)) + big(c));
        const positive = [...expected].filter(([, v]) => v > big(0));
        expect(new Map(block.buyers.map((b) => [b.address, big(b.bought)]))).toEqual(new Map(positive));
        expect(big(block.bought)).toBe(positive.reduce((sum, [, v]) => sum + v, big(0)));
        expect(block.txs).toBe(1 + rows.filter(([, , inBlock]) => inBlock).length);
      }),
    );
  });
});

describe("firstBlock", () => {
  it("takes the rows of the oldest block and nothing after it", () => {
    const rows = [{ slot: 5, n: 1 }, { slot: 5, n: 2 }, { slot: 7, n: 3 }, { slot: 5, n: 4 }];
    expect(firstBlock(rows)).toEqual([{ slot: 5, n: 1 }, { slot: 5, n: 2 }]);
    expect(firstBlock([])).toEqual([]);
  });
});

describe("heldNow", () => {
  const block: LaunchBlock = {
    mint: "M",
    slot: 10,
    blockTime: null,
    creation: "create",
    signers: ["dev"],
    minted: "1000",
    buyers: [
      { address: "w1", bought: "100", accounts: ["a1", "a1b"], signedCreation: false },
      { address: "w2", bought: "60", accounts: ["a2"], signedCreation: false },
      { address: "w3", bought: "30", accounts: ["a3"], signedCreation: true },
    ],
    bought: "190",
    txs: 4,
    failed: 0,
  };

  it("adds up what the accounts a buyer received into hold now", () => {
    const now = heldNow(block, { a1: { owner: "w1", amount: "70", state: "open" }, a1b: { owner: "w1", amount: "5", state: "open" }, a2: { owner: "w2", amount: "0", state: "open" }, a3: { owner: "w3", amount: "30", state: "open" } });
    expect(now.byBuyer).toEqual({ w1: big(75), w2: big(0), w3: big(30) });
    expect(now.total).toBe(big(105));
    expect(now.read).toBe(3);
  });

  it("takes a closed account for an empty one", () => {
    const now = heldNow(block, { a2: { owner: null, amount: "0", state: "closed" } });
    expect(now.byBuyer).toEqual({ w2: big(0) });
    expect(now.read).toBe(1);
  });

  it("leaves a buyer out when none of its accounts was answered, instead of calling it empty", () => {
    const now = heldNow(block, { a1: { owner: "w1", amount: "70", state: "open" } });
    expect(now.byBuyer).toEqual({ w1: big(70) });
    expect(now.total).toBe(big(70));
    expect(now.read).toBe(1);
  });

  it("does not count an account that has passed to another owner", () => {
    const now = heldNow(block, { a2: { owner: "someone-else", amount: "60", state: "open" } });
    expect(now.byBuyer).toEqual({ w2: big(0) });
  });

  it("knows no total when nothing was read", () => {
    expect(heldNow(block, {})).toEqual({ byBuyer: {}, total: null, read: 0 });
  });
});
