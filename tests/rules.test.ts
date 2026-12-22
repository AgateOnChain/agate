import { describe, expect, it } from "vitest";
import { basisPoints, mintRules, type RawMint } from "@/lib/solana/rules";
import pyusd from "./fixtures/accounts/pyusd-mint.json";

const A = "DRXA1H9SjZPyPCEeuAWpfwk8GqVW6dZsKFAtdfpFwApX";
const B = "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk";
const plain: RawMint = { decimals: 6, mintAuthority: null, freezeAuthority: null, extensions: [] };
const byKey = (mint: RawMint) => Object.fromEntries(mintRules(mint).map((r) => [r.key, r]));

describe("token rules", () => {
  it("reports a token with both authorities removed as closed on both counts", () => {
    const rules = mintRules(plain);
    expect(rules.map((r) => [r.key, r.state, r.answer])).toEqual([
      ["mint", "closed", "No"],
      ["freeze", "closed", "No"],
    ]);
    expect(rules.every((r) => r.holders.length === 0)).toBe(true);
  });

  it("names who can mint and who can freeze", () => {
    const r = byKey({ ...plain, mintAuthority: A, freezeAuthority: B });
    expect(r.mint.state).toBe("open");
    expect(r.mint.holders).toEqual([{ role: "Mint authority", address: A }]);
    expect(r.freeze.state).toBe("open");
    expect(r.freeze.holders).toEqual([{ role: "Freeze authority", address: B }]);
  });

  it("reads a real Token-2022 mint with its extensions", () => {
    const r = byKey(pyusd as RawMint);
    expect(r.mint.holders[0].address).toBe(A);
    expect(r.freeze.holders[0].address).toBe(B);
    // A permanent delegate is set: tokens can be moved without the holder.
    expect(r.permanentDelegate.state).toBe("open");
    expect(r.permanentDelegate.holders).toEqual([{ role: "Permanent delegate", address: B }]);
    // The fee is zero in both schedules, but an authority can still change it.
    expect(r.transferFee.answer).toBe("0%");
    expect(r.transferFee.state).toBe("open");
    expect(r.transferFee.text).toContain("No fee is charged at present. The fee can be changed.");
    expect(r.transferFee.holders.map((h) => h.role)).toEqual(["Can change the fee", "Can collect withheld fees"]);
    // No hook program is set, but the authority could set one.
    expect(r.transferHook.answer).toBe("Not at present");
    expect(r.transferHook.holders).toEqual([{ role: "Can change the program", address: B }]);
    expect(r.metadata.state).toBe("note");
    expect(r.mintClose.answer).toBe("Only when the supply is zero");
    expect(r.confidential.text).not.toContain("auditor");
    // What only stores settings is listed, not interpreted as a power.
    expect(r.structural.answer).toBe("confidentialTransferFeeConfig, metadataPointer");
    expect(r.unknown).toBeUndefined();
  });

  it("states a transfer fee exactly, and both schedules when they differ", () => {
    const fee = (bps: number, max: number, epoch: number) => ({ epoch, maximumFee: max, transferFeeBasisPoints: bps });
    const same = byKey({ ...plain, extensions: [{ extension: "transferFeeConfig", state: { olderTransferFee: fee(125, 5000000, 600), newerTransferFee: fee(125, 5000000, 600), transferFeeConfigAuthority: null, withdrawWithheldAuthority: B } }] });
    expect(same.transferFee.answer).toBe("1.25% of each transfer, at most 5 tokens");
    expect(same.transferFee.state).toBe("open");
    expect(same.transferFee.text).toContain("The fee can no longer be changed.");
    const changing = byKey({ ...plain, extensions: [{ extension: "transferFeeConfig", state: { olderTransferFee: fee(0, 0, 600), newerTransferFee: fee(300, 1000000, 700), transferFeeConfigAuthority: A, withdrawWithheldAuthority: B } }] });
    expect(changing.transferFee.answer).toBe("0% before epoch 700, 3% of each transfer, at most 1 tokens from then on");
    const none = byKey({ ...plain, extensions: [{ extension: "transferFeeConfig", state: { olderTransferFee: fee(0, 0, 1), newerTransferFee: fee(0, 0, 1), transferFeeConfigAuthority: null, withdrawWithheldAuthority: null } }] });
    expect(none.transferFee.state).toBe("closed");
  });

  it("covers the remaining powers", () => {
    const r = byKey({
      ...plain,
      extensions: [
        { extension: "transferHook", state: { programId: A, authority: null } },
        { extension: "defaultAccountState", state: { accountState: "frozen" } },
        { extension: "nonTransferable" },
        { extension: "pausableConfig", state: { authority: B, paused: true } },
        { extension: "interestBearingConfig", state: { rateAuthority: B, currentRate: 250 } },
        { extension: "scaledUiAmountConfig", state: { authority: null, multiplier: "1.05" } },
        { extension: "somethingNew", state: { x: 1 } },
      ],
    });
    expect(r.transferHook.answer).toBe("Yes");
    expect(r.transferHook.holders).toEqual([{ role: "Hook program", address: A }]);
    expect(r.defaultAccountState.state).toBe("open");
    expect(r.nonTransferable.state).toBe("open");
    expect(r.pausable.answer).toBe("Paused now");
    expect(r.interest.answer).toBe("2.5% a year");
    expect(r.scaled.answer).toBe("Times 1.05");
    expect(r.unknown.answer).toBe("somethingNew");
  });

  it("does not pass on values that are not addresses or numbers", () => {
    const r = byKey({
      decimals: 6,
      mintAuthority: "<script>alert(1)</script>" as unknown as string,
      freezeAuthority: null,
      extensions: [
        { extension: "permanentDelegate", state: { delegate: "not an address" } },
        { extension: "transferFeeConfig", state: { olderTransferFee: "x", newerTransferFee: null, transferFeeConfigAuthority: 7, withdrawWithheldAuthority: {} } },
        { extension: "weird<b>name</b>", state: null },
      ],
    });
    expect(r.mint.state).toBe("closed");
    expect(r.permanentDelegate.state).toBe("closed");
    expect(r.transferFee.answer).toBe("Not readable");
    expect(r.transferFee.holders).toEqual([]);
    expect(r.unknown.answer).toBe("weirdbnameb");
  });

  it("writes basis points as an exact percentage", () => {
    expect(basisPoints(BigInt(0))).toBe("0%");
    expect(basisPoints(BigInt(5))).toBe("0.05%");
    expect(basisPoints(BigInt(50))).toBe("0.5%");
    expect(basisPoints(BigInt(125))).toBe("1.25%");
    expect(basisPoints(BigInt(10000))).toBe("100%");
  });
});
