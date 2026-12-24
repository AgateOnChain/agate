import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { bondingCurveOf, derivedAccounts, derivedLabels, WALLET_DERIVATIONS } from "@/lib/solana/derived";
import { PROJECTS } from "@/lib/registry/projects";
import { parseTransaction, type RawTransaction } from "@/lib/solana/parse";

vi.mock("@/lib/registry/agate", async () => (await import("./support/launched")).launchedRegistry());

const dir = fileURLToPath(new URL("./fixtures/", import.meta.url));
const fixture = (name: string) => {
  const { signature, ...raw } = JSON.parse(readFileSync(dir + name + ".json", "utf8"));
  return parseTransaction(signature, raw as RawTransaction);
};

const FEE = "HqUTDp1k1kp4cXJzi4xfobfE2dcbV8kH1PHefTGwWmfT";
const BOT = "GcjEaR2uUEubZEGqW2WoqMg1AmbVuL5DnXmMeLsFLQo4";
const PUMP = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
const PUMPSWAP = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA";
/** A wallet nobody has published: the signer of the recorded failed swap. */
const STRANGER = fixture("failed-swap").feePayer;

describe("accounts a program derives for a wallet", () => {
  it("finds the account a real claim was paid from", async () => {
    const claim = fixture("fee-claim-split");
    // In the recorded claim the fee wallet is paid by one account. It is the one pump.fun derives for that wallet.
    const paidFrom = claim.movements.find((m) => m.to === FEE && m.kind === "transfer")!.from!;
    const vaults = await derivedAccounts(FEE);
    const pump = vaults.find((v) => v.program === PUMP)!;
    expect(pump.address).toBe(paidFrom);
    expect(pump.address).toBe("HEXHQrxzsPTGUvzUd9vZfrSSaJj9xizYw1eTrYA6iNgR");
    expect(pump.of).toBe(FEE);
  });

  it("finds the account the exchange program paid that claim into first", async () => {
    const claim = fixture("fee-claim-split");
    const vaults = await derivedAccounts(FEE);
    const swap = vaults.find((v) => v.program === PUMPSWAP)!;
    // The same transaction moves the fees through this account before they reach the pump.fun one.
    expect(claim.movements.some((m) => m.to === swap.address)).toBe(true);
    expect(claim.movements.some((m) => m.from === swap.address)).toBe(true);
    expect(swap.address).toBe("3xaeYR3KpXTMZwVCxaV8gaCWy35QCc8YGnjh6ucmKJdu");
  });

  it("derives one account per rule, each off the curve and different from the wallet", async () => {
    const vaults = await derivedAccounts(STRANGER);
    expect(vaults).toHaveLength(WALLET_DERIVATIONS.length);
    expect(new Set(vaults.map((v) => v.address)).size).toBe(vaults.length);
    for (const v of vaults) {
      expect(v.address).not.toBe(STRANGER);
      // A derived address has no key, so nothing is derived from it in turn.
      expect(await derivedAccounts(v.address)).toEqual([]);
    }
  });

  it("gives the same answer every time", async () => {
    expect(await derivedAccounts(BOT)).toEqual(await derivedAccounts(BOT));
  });

  it("derives nothing from text that is not an address", async () => {
    expect(await derivedAccounts("not an address")).toEqual([]);
    expect(await derivedAccounts("")).toEqual([]);
  });
});

describe("labels for derived accounts", () => {
  it("uses a wallet that is not a published one as the unknown one", () => {
    expect(PROJECTS).toHaveLength(1);
    expect(STRANGER).not.toBe(FEE);
    expect(PROJECTS.some((p) => p.wallets?.some((w) => w.address === STRANGER))).toBe(false);
  });

  it("labels only the addresses that were asked for", async () => {
    const [pump, swap] = await derivedAccounts(STRANGER);
    const labels = await derivedLabels([STRANGER], [pump.address, FEE]);
    expect(Object.keys(labels)).toEqual([pump.address]);
    expect(labels[swap.address]).toBeUndefined();
  });

  it("names the program, the text and the wallet the address was derived from", async () => {
    const [pump] = await derivedAccounts(STRANGER);
    const label = (await derivedLabels([STRANGER], [pump.address]))[pump.address];
    expect(label.name).toBe("pump.fun creator vault");
    expect(label.kind).toBe("vault");
    expect(label.derived).toEqual({ wallet: STRANGER, program: PUMP, programName: "pump.fun", seed: "creator-vault" });
    expect(label.source).toContain("pump.fun");
    expect(label.source).toContain('"creator-vault"');
    expect(label.source).toContain(STRANGER);
  });

  it("recognises the accounts of a published wallet without being given the wallet", async () => {
    const labels = await derivedLabels([], ["HEXHQrxzsPTGUvzUd9vZfrSSaJj9xizYw1eTrYA6iNgR", "3xaeYR3KpXTMZwVCxaV8gaCWy35QCc8YGnjh6ucmKJdu"]);
    expect(labels["HEXHQrxzsPTGUvzUd9vZfrSSaJj9xizYw1eTrYA6iNgR"].derived?.wallet).toBe(FEE);
    expect(labels["3xaeYR3KpXTMZwVCxaV8gaCWy35QCc8YGnjh6ucmKJdu"].name).toBe("PumpSwap creator vault");
  });

  it("does not label an address derived for a wallet it was not given", async () => {
    const [pump] = await derivedAccounts(STRANGER);
    expect(await derivedLabels([BOT], [pump.address])).toEqual({});
  });

  it("returns nothing when no address is asked for", async () => {
    expect(await derivedLabels([STRANGER], [])).toEqual({});
  });
});

describe("the bonding-curve account pump.fun derives for a mint", () => {
  const SNOWBALL = "Gbu7JAKhTVtGyRryg8cYPiKNhonXpUqbrZuCDjfUpump";

  it("is the account the supply was minted into in the recorded creation", async () => {
    const creation = fixture("launch/creation");
    const mintedTo = creation.movements.find((m) => m.kind === "mint" && m.asset === SNOWBALL)!.to;
    expect(await bondingCurveOf(SNOWBALL)).toBe(mintedTo);
    expect(mintedTo).toBe("CbSJFM2zayShD982jS3Cw22YkXRtQF4taxUoj2MF8hY7");
  });

  it("differs from mint to mint", async () => {
    expect(await bondingCurveOf("So11111111111111111111111111111111111111112")).not.toBe(await bondingCurveOf(SNOWBALL));
  });

  it("is nothing for text that is not an address", async () => {
    expect(await bondingCurveOf("not an address")).toBeNull();
  });
});
