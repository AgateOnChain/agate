import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { movementsFor, parseTransaction, roleOf, type RawTransaction } from "@/lib/solana/parse";
import { SOL_ASSET, WSOL_MINT, type ParsedTx } from "@/lib/solana/types";

/**
 * Every fixture is a real mainnet transaction, saved as returned by
 * `getTransaction` with encoding "jsonParsed". The expected values below were
 * read by hand from the raw instructions and balance lists and can be checked
 * against any explorer using the signature in the file.
 */
const dir = fileURLToPath(new URL("./fixtures/", import.meta.url));

function load(name: string): { sig: string; raw: RawTransaction; tx: ParsedTx } {
  const json = JSON.parse(readFileSync(dir + name + ".json", "utf8"));
  const { signature, ...raw } = json;
  return { sig: signature, raw, tx: parseTransaction(signature, raw as RawTransaction) };
}

const FEE_WALLET = "HqUTDp1k1kp4cXJzi4xfobfE2dcbV8kH1PHefTGwWmfT";
const BOT = "GcjEaR2uUEubZEGqW2WoqMg1AmbVuL5DnXmMeLsFLQo4";
const TEAM = "AZ8A7mXcfuTR9WenYaMiU8po67qEc3eURuE4Q1adNQy5";
const POOL = "4KfHWqcSJWsrTq19FLzFYm3cGN4oASAj7ZCiUoFx16KS";
const SNOWBALL = "Gbu7JAKhTVtGyRryg8cYPiKNhonXpUqbrZuCDjfUpump";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const JUPITER_LOCK = "LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn";

describe("native SOL transfer", () => {
  const { tx } = load("sol-transfer");

  it("reads one transfer with the exact lamport amount and direction", () => {
    expect(tx.status).toBe("success");
    expect(tx.category).toBe("transfer");
    expect(tx.movements).toHaveLength(1);
    const m = tx.movements[0];
    expect(m).toMatchObject({
      kind: "transfer",
      basis: "instruction",
      asset: SOL_ASSET,
      decimals: 9,
      amount: "1000000000",
      from: FEE_WALLET,
      to: "Fkd5xjVzzvPKPQvx3UEJgFiFPHuz3hxcAhFxseTxD9gD",
    });
  });

  it("keeps the network fee apart from the transferred amount", () => {
    expect(tx.fee).toBe("79934");
    expect(tx.feePayer).toBe(FEE_WALLET);
    expect(tx.solChanges[FEE_WALLET]).toBe("-1000079934");
  });

  it("reports direction from each side", () => {
    expect(movementsFor(tx, FEE_WALLET).map((m) => m.direction)).toEqual(["out"]);
    expect(movementsFor(tx, "Fkd5xjVzzvPKPQvx3UEJgFiFPHuz3hxcAhFxseTxD9gD").map((m) => m.direction)).toEqual(["in"]);
  });
});

describe("SPL token transfers paid for by a third party", () => {
  const { tx } = load("usdc-payment");
  const PAYER = "mGrEwYbMo98b6koTfy9pSfFJA1FZoxFxY7kjcsKf9C5";

  it("resolves token accounts to their owners", () => {
    expect(tx.movements).toHaveLength(2);
    expect(tx.movements[0]).toMatchObject({
      asset: USDC,
      decimals: 6,
      amount: "112500",
      from: FEE_WALLET,
      to: "KfHbT5Jrr5SV3CDkQVCLiSNWyVv5DmuVaCzbAHrzMFQ",
      fromAccount: "6jbARF3XQD33J34RAtvnFfm6AVTRn6BaN98e2WCzWGpk",
    });
  });

  it("finds the mint of an unchecked transfer from the balance lists", () => {
    // Instruction 5 is a plain `transfer`, which names neither mint nor decimals.
    expect(tx.movements[1]).toMatchObject({
      ix: "4",
      asset: USDC,
      decimals: 6,
      amount: "25000000",
      from: FEE_WALLET,
      to: "62Q9eeDY3eM8A5CnprBGYMPShdBjAzdpBdr71QHsS8dS",
    });
  });

  it("does not treat the fee payer as an asset owner", () => {
    expect(tx.feePayer).toBe(PAYER);
    expect(movementsFor(tx, PAYER)).toEqual([]);
    expect(roleOf(tx, PAYER)).toBe("fee-payer");
    expect(roleOf(tx, FEE_WALLET)).toBe("sender");
  });

  it("keeps the memo", () => {
    expect(tx.memo).toMatch(/^pumpfun-/);
  });
});

describe("buyback followed by a burn (Token-2022, inner instructions, wrapped SOL)", () => {
  const { tx } = load("buyback-burn");

  it("counts each inner transfer once and drops the wallet's own wrapping steps", () => {
    const summary = tx.movements.map((m) => `${m.ix} ${m.kind} ${m.asset === WSOL_MINT ? "WSOL" : m.asset === SNOWBALL ? "SNOW" : m.asset} ${m.amount}`);
    expect(summary).toEqual([
      "5.1 transfer SNOW 6619160427",
      "5.2 transfer WSOL 21927840",
      "5.3 transfer WSOL 5472",
      "5.4 transfer WSOL 186015",
      "5.5 transfer WSOL 5471",
      "7 burn SNOW 6649960155",
    ]);
  });

  it("attributes the purchase to the pool and the wallet", () => {
    const bought = tx.movements[0];
    expect(bought).toMatchObject({ from: POOL, to: BOT, decimals: 6, program: TOKEN_2022 });
    const paid = tx.movements[1];
    expect(paid).toMatchObject({ from: BOT, to: POOL, decimals: 9 });
  });

  it("recognises the burn by its instruction, with no destination", () => {
    const burn = tx.movements.find((m) => m.kind === "burn")!;
    expect(burn).toMatchObject({ from: BOT, to: null, asset: SNOWBALL, amount: "6649960155", program: TOKEN_2022 });
    expect(tx.category).toBe("burn");
  });

  it("burned more than it bought in this transaction, and the balance list agrees", () => {
    // 6,619.160427 bought, 6,649.960155 burned: the difference came out of the existing balance.
    expect(tx.tokenChanges[`${BOT}:${SNOWBALL}`]).toBe((BigInt("6619160427") - BigInt("6649960155")).toString());
  });

  it("needs no balance-derived rows, because the instructions explain every lamport", () => {
    expect(tx.movements.filter((m) => m.basis === "balance-change")).toEqual([]);
  });
});

describe("fee claim routed through program accounts, then split", () => {
  const { tx } = load("fee-claim-split");

  it("follows the SOL from the program account to the fee wallet and on to both recipients", () => {
    const sol = tx.movements.filter((m) => m.asset === SOL_ASSET).map((m) => [m.ix, m.from, m.to, m.amount]);
    expect(sol).toEqual([
      ["3.6", "3xaeYR3KpXTMZwVCxaV8gaCWy35QCc8YGnjh6ucmKJdu", "HEXHQrxzsPTGUvzUd9vZfrSSaJj9xizYw1eTrYA6iNgR", "87077471"],
      ["4.0", "HEXHQrxzsPTGUvzUd9vZfrSSaJj9xizYw1eTrYA6iNgR", FEE_WALLET, "87077471"],
      ["5", FEE_WALLET, BOT, "34826000"],
      ["6", FEE_WALLET, TEAM, "28306000"],
    ]);
  });

  it("drops rent paid into the program's own token account", () => {
    expect(tx.movements.some((m) => m.kind === "account-funding")).toBe(false);
  });

  it("shows the fee wallet as both receiver and sender", () => {
    expect(roleOf(tx, FEE_WALLET)).toBe("both");
    const mine = movementsFor(tx, FEE_WALLET);
    expect(mine.filter((m) => m.direction === "in")).toHaveLength(1);
    expect(mine.filter((m) => m.direction === "out")).toHaveLength(2);
  });
});

describe("tokens put into a lock program", () => {
  const { tx } = load("token-lock");
  const CREATOR = "6WhSJapvuhmrpG3ZF1aR5kebBWGHfRBDxNnDUpHToDip";
  const SECOND_SIGNER = "5yqfjkhRF9sEc5pMAvoLgXrDeVSkZiXADPaXHY4rxqsc";
  const ESCROW = "6cao71zc1g4Bw1G2jrc9fie92yHL3Y4JvF2TXTHsWdBF";
  const MINT = "DhWU397D9j8BeBhVudrQr5cmJX2VMHABW1gXG6dbT6GH";

  it("is recognised by the lock program it calls", () => {
    expect(tx.status).toBe("success");
    expect(tx.category).toBe("lock");
    expect(tx.programs).toContain(JUPITER_LOCK);
  });

  it("moves the whole amount from the creator to the account the program opened for it", () => {
    const tokens = tx.movements.filter((m) => m.asset === MINT);
    expect(tokens).toHaveLength(1);
    expect(tokens[0]).toMatchObject({
      kind: "transfer",
      basis: "instruction",
      decimals: 6,
      amount: "17070784260185",
      from: CREATOR,
      to: ESCROW,
    });
    expect(tx.tokenChanges[`${CREATOR}:${MINT}`]).toBe("-17070784260185");
    expect(tx.tokenChanges[`${ESCROW}:${MINT}`]).toBe("17070784260185");
  });

  it("lists the rent for the three new accounts as account funding, not as payments", () => {
    const sol = tx.movements.filter((m) => m.asset === SOL_ASSET);
    expect(sol.map((m) => [m.kind, m.amount, m.from])).toEqual([
      ["account-funding", "754475", CREATOR],
      ["account-funding", "1091800", CREATOR],
      ["account-funding", "522725", CREATOR],
    ]);
    expect(tx.movements.filter((m) => m.kind === "transfer")).toHaveLength(1);
  });

  it("does not make a wallet a sender because it signed", () => {
    expect(tx.signers).toEqual([CREATOR, SECOND_SIGNER]);
    expect(roleOf(tx, SECOND_SIGNER)).toBe("signer");
    expect(roleOf(tx, CREATOR)).toBe("sender");
    expect(roleOf(tx, ESCROW)).toBe("receiver");
  });
});

describe("tokens paid out of a lock program", () => {
  const { tx } = load("lock-claim");
  const RECIPIENT = "BK9jm6t8WLxeJgjjc89UU644Z6io3ppLL261zmwEEsUa";
  const ESCROW = "Gjwxmz8M83WZdKH2Z3R2hxrek5UK76oKJXcy3VeZh7aE";
  const MINT = "BCTeiaPTa5hGw2UB8Cb54zTvApqkJknuYDhUQ1nfzu7x";

  it("is recognised by the lock program it calls", () => {
    expect(tx.status).toBe("success");
    expect(tx.category).toBe("lock");
    expect(tx.programs).toContain(JUPITER_LOCK);
  });

  it("moves the paid amount from the program's account to the wallet that asked for it", () => {
    expect(tx.movements).toHaveLength(1);
    expect(tx.movements[0]).toMatchObject({
      kind: "transfer",
      basis: "instruction",
      asset: MINT,
      decimals: 9,
      amount: "3000000000000000",
      from: ESCROW,
      to: RECIPIENT,
    });
    // The account paid out although it did not sign: the program moved its tokens.
    expect(tx.signers).toEqual([RECIPIENT]);
    expect(roleOf(tx, ESCROW)).toBe("sender");
    expect(roleOf(tx, RECIPIENT)).toBe("receiver");
  });

  it("leaves the rest where it was: only the paid part shows as a change", () => {
    expect(tx.tokenChanges[`${ESCROW}:${MINT}`]).toBe("-3000000000000000");
    expect(tx.tokenChanges[`${RECIPIENT}:${MINT}`]).toBe("3000000000000000");
    expect(tx.solChanges[RECIPIENT]).toBe("-5000");
    expect(tx.fee).toBe("5000");
  });
});

describe("failed transaction", () => {
  const { tx } = load("failed-swap");

  it("moves nothing but the fee", () => {
    expect(tx.status).toBe("failed");
    expect(tx.movements).toEqual([]);
    expect(tx.fee).toBe("7295");
    expect(tx.error).toMatch(/Instruction 1 failed/);
    expect(tx.solChanges[tx.feePayer]).toBe("-7295");
  });
});

describe("conservation across every fixture", () => {
  const names = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/, ""));

  it.each(names)("%s: movements add up to the recorded balance changes", (name) => {
    const { tx, raw } = load(name);
    if (tx.status === "failed") return;
    const ownerOf = (address: string) => {
      const t = tx.tokenAccounts[address];
      return t ? (t.owner ?? address) : address;
    };
    // Recorded lamport change per owner (own account plus the token accounts it owns).
    const recorded = new Map<string, bigint>();
    raw.transaction.message.accountKeys.forEach((k, i) => {
      const delta = BigInt(raw.meta!.postBalances[i]) - BigInt(raw.meta!.preBalances[i]);
      const o = ownerOf(k.pubkey);
      recorded.set(o, (recorded.get(o) ?? BigInt(0)) + delta);
    });
    // What the movements say, counting SOL and wrapped SOL.
    const told = new Map<string, bigint>();
    const add = (o: string | null, v: bigint) => {
      if (o) told.set(o, (told.get(o) ?? BigInt(0)) + v);
    };
    for (const m of tx.movements) {
      if (m.asset !== SOL_ASSET && m.asset !== WSOL_MINT) continue;
      add(m.from, -BigInt(m.amount));
      add(m.to, BigInt(m.amount));
    }
    add(tx.feePayer, -BigInt(tx.fee));
    for (const owner of new Set([...recorded.keys(), ...told.keys()])) {
      expect(`${owner} ${told.get(owner) ?? BigInt(0)}`).toBe(`${owner} ${recorded.get(owner) ?? BigInt(0)}`);
    }
  });

  it.each(names)("%s: no movement is listed twice", (name) => {
    const { tx } = load(name);
    const ids = tx.movements.filter((m) => m.basis === "instruction").map((m) => m.ix);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
