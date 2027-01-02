import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { address, getProgramDerivedAddress } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { labelFor } from "@/lib/solana/labels";
import { readLaunch, type LaunchLimits, type LaunchSource } from "@/lib/solana/launch";
import { parseTransaction, type RawTransaction } from "@/lib/solana/parse";
import type { AccountSummary, ParsedTx } from "@/lib/solana/types";
import {
  curveAt,
  DBC_AUTHORITY,
  DBC_PROGRAM,
  LAUNCHLAB_AUTHORITY,
  LAUNCHLAB_PROGRAM,
  launchCandidates,
  PUMP_PROGRAM,
} from "@/lib/solana/venues";

const dir = fileURLToPath(new URL("./fixtures/launch/", import.meta.url));
const recorded = (name: string): ParsedTx => {
  const { signature, ...raw } = JSON.parse(readFileSync(dir + name + ".json", "utf8"));
  return parseTransaction(signature, raw as RawTransaction);
};

/** Launched on a curve of Raydium LaunchLab, with a purchase by somebody else in the same block. */
const LAB = "7QwiSPgYmrGPNhrQfFs5iYvyYagFzvprYPKhfWNyVtXR";
const LAB_POOL = "87aQrFxJoShz1VFVDHH4WDrhhCPGq35kok8ELezVtNCh";
const SNOWBALL = "Gbu7JAKhTVtGyRryg8cYPiKNhonXpUqbrZuCDjfUpump";

const mintedTo = (tx: ParsedTx, mint: string) => tx.movements.find((m) => m.kind === "mint" && m.asset === mint)!.to;

describe("the accounts a launch of a mint could have", () => {
  it("contain the curve pump.fun minted into in the recorded creation", async () => {
    const at = (await launchCandidates(SNOWBALL))!;
    expect(at.pump).toBe("CbSJFM2zayShD982jS3Cw22YkXRtQF4taxUoj2MF8hY7");
    expect(mintedTo(recorded("creation"), SNOWBALL)).toBe(at.pump);
  });

  it("contain the pool Raydium LaunchLab opened in the recorded creation", async () => {
    expect((await launchCandidates(LAB))!.launchLab).toContain(LAB_POOL);
    expect(readFileSync(dir + "launchlab-creation.json", "utf8")).toContain(LAB_POOL);
  });

  it("differ from mint to mint, and are nothing for text that is not an address", async () => {
    const [a, b] = [(await launchCandidates(LAB))!, (await launchCandidates(SNOWBALL))!];
    const all = [a, b].flatMap((c) => [c.pump, ...c.launchLab]);
    expect(new Set(all).size).toBe(all.length);
    expect(await launchCandidates("not an address")).toBeNull();
  });
});

describe("who holds what a curve has not sold", () => {
  it("is the address the recorded creation minted the supply to", () => {
    expect(mintedTo(recorded("launchlab-creation"), LAB)).toBe(curveAt("pool", LAUNCHLAB_PROGRAM)!.holder);
  });

  it("is unknown for a program whose curves the mint alone does not lead to", () => {
    expect(curveAt("pool", DBC_PROGRAM)).toBeNull();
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

describe("readLaunch for a token from Raydium LaunchLab", () => {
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

  it("reads the first block of the curve with one question for the accounts", async () => {
    const creation = recorded("launchlab-creation");
    const buy = recorded("launchlab-buy-in-creation-block");
    const { source, asked } = chain([mint(LAB), account(LAB_POOL, "program-account", LAUNCHLAB_PROGRAM)], [buy, creation]);
    const reading = await readLaunch(LAB, source, LIMITS);
    expect(reading.status).toBe("found");
    expect(reading.venue).toBe("Raydium LaunchLab");
    expect(reading.curve).toBe(LAB_POOL);
    expect(asked.signatures).toEqual([LAB_POOL]);
    // The mint with every candidate, then the balances of the buyers.
    expect(asked.accounts).toHaveLength(2);
    // The program's vault is not a buyer. The creator bought in the creation itself.
    expect(reading.block!.buyers.map((b) => [b.address, b.bought, b.signedCreation])).toEqual([
      [creation.feePayer, "31036982957838", true],
      [buy.feePayer, "1645820722077", false],
    ]);
    expect(reading.block!.minted).toBe("1000000000000000");
  });

  it("finds no curve when the account belongs to another program", async () => {
    const { source, asked } = chain([mint(LAB), account(LAB_POOL, "program-account", PUMP_PROGRAM)], []);
    expect(await readLaunch(LAB, source, LIMITS)).toMatchObject({ status: "no-curve", venue: null, curve: null, block: null });
    expect(asked.signatures).toEqual([]);
  });
});
