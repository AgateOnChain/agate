import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { address, getProgramDerivedAddress } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { labelFor } from "@/lib/solana/labels";
import { readLaunch, type LaunchLimits, type LaunchSource } from "@/lib/solana/launch";
import { parseTransaction, type RawTransaction } from "@/lib/solana/parse";
import type { AccountSummary, ParsedTx } from "@/lib/solana/types";
import {
  BOND_PROGRAM,
  curveAt,
  DBC_AUTHORITY,
  DBC_PROGRAM,
  LAUNCHLAB_AUTHORITY,
  LAUNCHLAB_PROGRAM,
  launchCandidates,
  PUMP_PROGRAM,
  readBondLaunch,
} from "@/lib/solana/venues";

const dir = fileURLToPath(new URL("./fixtures/launch/", import.meta.url));
const recorded = (name: string): ParsedTx => {
  const { signature, ...raw } = JSON.parse(readFileSync(dir + name + ".json", "utf8"));
  return parseTransaction(signature, raw as RawTransaction);
};
const accounts: Record<string, string> = JSON.parse(readFileSync(dir + "bond-accounts.json", "utf8"));
const bytes = (mint: string) => new Uint8Array(Buffer.from(accounts[mint], "base64"));

/** Launched on bond.rip on 23 December 2026, on a curve of Raydium LaunchLab. */
const ON_RAYDIUM = "GA8v1o5FMpfBmxReMVN9X4suiE99YGkSbTwqCwiZCASH";
/** Launched on bond.rip on 7 December 2026, on a curve of Meteora. */
const ON_METEORA = "C2A448QC7tWqjn2XPSkaWVfaLPFnVEfJa4PYMkSjnoir";
const SNOWBALL = "Gbu7JAKhTVtGyRryg8cYPiKNhonXpUqbrZuCDjfUpump";

const mintedTo = (tx: ParsedTx, mint: string) => tx.movements.find((m) => m.kind === "mint" && m.asset === mint)!.to;

describe("the accounts a launch of a mint could have", () => {
  it("contain the curve pump.fun minted into in the recorded creation", async () => {
    const at = (await launchCandidates(SNOWBALL))!;
    expect(at.pump).toBe("CbSJFM2zayShD982jS3Cw22YkXRtQF4taxUoj2MF8hY7");
    expect(mintedTo(recorded("creation"), SNOWBALL)).toBe(at.pump);
  });

  it("contain the Raydium pool bond.rip's own account names", async () => {
    const at = (await launchCandidates(ON_RAYDIUM))!;
    expect(at.launchLab).toContain(readBondLaunch(bytes(ON_RAYDIUM))!.pool);
  });

  it("differ from mint to mint, and are nothing for text that is not an address", async () => {
    const [a, b] = [(await launchCandidates(ON_RAYDIUM))!, (await launchCandidates(ON_METEORA))!];
    const all = [a, b].flatMap((c) => [c.pump, c.bond, ...c.launchLab]);
    expect(new Set(all).size).toBe(all.length);
    expect(await launchCandidates("not an address")).toBeNull();
  });
});

describe("bond.rip's account of a launch", () => {
  it("names its mint and the account of its curve", () => {
    expect(readBondLaunch(bytes(ON_RAYDIUM))).toEqual({ mint: ON_RAYDIUM, pool: "BX245TadDZk85pKNDJXwZWxwK6mie1aWvmDWV4DhMPsd" });
    expect(readBondLaunch(bytes(ON_METEORA))).toEqual({ mint: ON_METEORA, pool: "CMzUHTX4SyNoJcM9sRVkS4urjzf3NMved6uDefiUgaj8" });
  });

  it("is not read out of other bytes", () => {
    const other = bytes(ON_RAYDIUM);
    other[0] ^= 1;
    expect(readBondLaunch(other)).toBeNull();
    expect(readBondLaunch(bytes(ON_RAYDIUM).subarray(0, 252))).toBeNull();
    expect(readBondLaunch(new Uint8Array())).toBeNull();
  });
});

describe("who holds what a curve has not sold", () => {
  it("is the address the recorded creation minted the supply to", () => {
    expect(mintedTo(recorded("bond-creation"), ON_RAYDIUM)).toBe(curveAt("pool", LAUNCHLAB_PROGRAM)!.holder);
    expect(mintedTo(recorded("bond-meteora-creation"), ON_METEORA)).toBe(curveAt("pool", DBC_PROGRAM)!.holder);
  });

  it("is unknown for a program Agate cannot read", () => {
    expect(curveAt("pool", BOND_PROGRAM)).toBeNull();
    expect(curveAt("pool", null)).toBeNull();
  });
});

describe("the shared accounts Agate names", () => {
  const SEEDS: [string, string, string][] = [
    ["675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8", "amm authority", "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1"],
    ["CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C", "vault_and_lp_mint_auth_seed", "GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL"],
    [LAUNCHLAB_PROGRAM, "vault_auth_seed", LAUNCHLAB_AUTHORITY],
    [LAUNCHLAB_PROGRAM, "creator_fee_vault_auth_seed", "9sHpTfmVpCfP2zexRNK6j38NBchMv1RWpdXPK5NEcZan"],
    [LAUNCHLAB_PROGRAM, "platform_fee_vault_auth_seed", "56XVRVAsgWv6ADaxzoNnbL38LMoWKM5WiSAhrAWUbd2p"],
    [DBC_PROGRAM, "pool_authority", DBC_AUTHORITY],
    ["cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG", "pool_authority", "HLnpSz9h2S4hiLQ43rnSD9XkcUThA7B8hQMKmDaiTLcC"],
    [BOND_PROGRAM, "collector", "DVadcWUfC4M55qea7Zfev2zHCnNrWbXsLBt7Ptbx95h4"],
    [BOND_PROGRAM, "buyback", "2m6HpBHqfc4nAqe9LXDCVeHdAJke1ysSCsaLKK4dGxe1"],
  ];

  it.each(SEEDS)("%s derives from “%s” the address %s", async (program, seed, expected) => {
    const [found] = await getProgramDerivedAddress({ programAddress: address(program), seeds: [new TextEncoder().encode(seed)] });
    expect(found).toBe(expected);
    const label = labelFor(expected)!;
    expect(label.kind).toBe("vault");
    expect(label.source).toContain(`"${seed}"`);
    expect(label.source).toContain(labelFor(program)!.name);
  });
});

describe("readLaunch for a token from bond.rip", () => {
  const LIMITS: LaunchLimits = { pageSize: 1000, pages: 14, txs: 60 };
  const account = (a: string, kind: AccountSummary["kind"], ownerProgram: string | null, more: Partial<AccountSummary> = {}): AccountSummary => ({
    address: a,
    kind,
    ownerProgram,
    lamports: "1",
    executable: false,
    ...more,
  });
  const mint = (a: string) =>
    account(a, "mint", "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", {
      mint: { address: a, program: "spl-token", decimals: 6, supply: "1000000000000000", mintAuthority: null, freezeAuthority: null, extensions: [], rules: [] },
    });

  /** A chain that knows the given accounts and transactions, newest first. */
  function chain(known: AccountSummary[], history: ParsedTx[]) {
    const asked: { accounts: string[][]; signatures: string[] } = { accounts: [], signatures: [] };
    const source: LaunchSource = {
      async accounts(addresses) {
        asked.accounts.push(addresses);
        return Object.fromEntries(addresses.map((a) => [a, known.find((k) => k.address === a) ?? account(a, "unfunded", null)]));
      },
      async signatures(a) {
        asked.signatures.push(a);
        return history.map((tx) => ({ signature: tx.sig, slot: tx.slot, blockTime: tx.blockTime, failed: tx.status === "failed" }));
      },
      tx: async (sig) => history.find((t) => t.sig === sig)!,
    };
    return { source, asked };
  }

  const bondAccount = async (of: string, says = readBondLaunch(bytes(of))!) => account((await launchCandidates(of))!.bond, "program-account", BOND_PROGRAM, { bond: says });

  it("reads the first block of a curve at Raydium with one question for the accounts", async () => {
    const { pool } = readBondLaunch(bytes(ON_RAYDIUM))!;
    const creation = recorded("bond-creation");
    const buy = recorded("bond-buy-in-creation-block");
    const { source, asked } = chain([mint(ON_RAYDIUM), await bondAccount(ON_RAYDIUM), account(pool, "program-account", LAUNCHLAB_PROGRAM)], [buy, creation]);
    const reading = await readLaunch(ON_RAYDIUM, source, LIMITS);
    expect(reading.status).toBe("found");
    expect(reading.venue).toBe("bond.rip");
    expect(reading.curve).toBe(pool);
    expect(asked.signatures).toEqual([pool]);
    // The mint with every candidate, then the balances of the buyers.
    expect(asked.accounts).toHaveLength(2);
    // The program's vault is not a buyer. The creator bought in the creation itself.
    expect(reading.block!.buyers.map((b) => [b.address, b.bought, b.signedCreation])).toEqual([
      [creation.feePayer, "65172638878818", true],
      [buy.feePayer, "54233650008137", false],
    ]);
    expect(reading.block!.minted).toBe("1000000000000000");
  });

  it("follows bond.rip's account to a curve at Meteora, whose address the mint alone does not give", async () => {
    const { pool } = readBondLaunch(bytes(ON_METEORA))!;
    const creation = recorded("bond-meteora-creation");
    const { source, asked } = chain([mint(ON_METEORA), await bondAccount(ON_METEORA), account(pool, "program-account", DBC_PROGRAM)], [creation]);
    const reading = await readLaunch(ON_METEORA, source, LIMITS);
    expect(reading.status).toBe("found");
    expect(reading.venue).toBe("bond.rip");
    expect(asked.accounts[1]).toEqual([pool]);
    expect(reading.block!.buyers).toEqual([expect.objectContaining({ address: creation.feePayer, bought: "17070784451848", signedCreation: true })]);
  });

  it("names Raydium when a curve there does not belong to a launch of bond.rip", async () => {
    const { pool } = readBondLaunch(bytes(ON_RAYDIUM))!;
    const { source } = chain([mint(ON_RAYDIUM), account(pool, "program-account", LAUNCHLAB_PROGRAM)], [recorded("bond-creation")]);
    const reading = await readLaunch(ON_RAYDIUM, source, LIMITS);
    expect(reading.venue).toBe("Raydium LaunchLab");
    expect(reading.status).toBe("found");
  });

  it("finds no curve when the account names another mint, or a pool of a program Agate cannot read", async () => {
    const wrong = await bondAccount(ON_RAYDIUM, readBondLaunch(bytes(ON_METEORA))!);
    expect((await readLaunch(ON_RAYDIUM, chain([mint(ON_RAYDIUM), wrong], []).source, LIMITS)).status).toBe("no-curve");
    const { source, asked } = chain([mint(ON_RAYDIUM), await bondAccount(ON_RAYDIUM), account(readBondLaunch(bytes(ON_RAYDIUM))!.pool, "program-account", PUMP_PROGRAM + "x")], []);
    const reading = await readLaunch(ON_RAYDIUM, source, LIMITS);
    expect(reading).toMatchObject({ status: "no-curve", venue: null, curve: null, block: null });
    expect(asked.signatures).toEqual([]);
  });
});
