import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { detectInput, isSolanaAddress, isTxSignature } from "@/lib/solana/validate";

const WALLET = "HqUTDp1k1kp4cXJzi4xfobfE2dcbV8kH1PHefTGwWmfT";
const SIG = "4VCKpoAAFvMQww1sBc2hAsQrG6gNda5hutxrS7ubdaua1kCicqsLCSTv4zu4GEybNZJs2JHckbw3pd1U41cSmwMJ";

describe("detectInput", () => {
  it("recognises addresses and signatures", () => {
    expect(detectInput(WALLET)).toEqual({ kind: "address", value: WALLET });
    expect(detectInput(`  ${WALLET}\n`)).toEqual({ kind: "address", value: WALLET });
    expect(detectInput(SIG)).toEqual({ kind: "signature", value: SIG });
    expect(detectInput("11111111111111111111111111111111").kind).toBe("address");
  });

  it("accepts pasted explorer links", () => {
    expect(detectInput(`https://solscan.io/account/${WALLET}`)).toEqual({ kind: "address", value: WALLET });
    expect(detectInput(`https://solscan.io/tx/${SIG}?cluster=mainnet`)).toEqual({ kind: "signature", value: SIG });
  });

  it("accepts links from the sites people copy a token from", () => {
    const MINT = "A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS";
    for (const link of [
      `https://pump.fun/coin/${MINT}`,
      `https://dexscreener.com/solana/${MINT}`,
      `https://gmgn.ai/sol/token/ref_${MINT}?tab=holders`,
      `https://birdeye.so/token/${MINT}?chain=solana`,
      `https://jup.ag/swap/SOL-${MINT}`,
      `https://explorer.solana.com/address/${MINT}/`,
    ]) {
      expect(detectInput(link), link).toEqual({ kind: "address", value: MINT });
    }
    expect(detectInput(`https://explorer.solana.com/tx/${SIG}`)).toEqual({ kind: "signature", value: SIG });
    // A link without an address stays what it is, and a host is never read as one.
    expect(detectInput("https://pump.fun/board").kind).toBe("invalid");
    expect(detectInput(`https://${MINT}.example/coin`).kind).toBe("invalid");
  });

  it("treats short text as a project name", () => {
    expect(detectInput("$TECH")).toEqual({ kind: "name", value: "tech" });
    expect(detectInput("Snowball")).toEqual({ kind: "name", value: "snowball" });
  });

  it("explains what is wrong with unusable input", () => {
    expect(detectInput("").kind).toBe("empty");
    expect(detectInput("0x0B551573D731090B3F57129c11B0A4A9e4D0A69c")).toMatchObject({ kind: "invalid" });
    expect(detectInput("0x0B551573D731090B3F57129c11B0A4A9e4D0A69c").reason).toMatch(/EVM/);
    // right alphabet and length, wrong byte count
    expect(detectInput("1".repeat(44)).kind).toBe("invalid");
    expect(detectInput("<script>alert(1)</script>").kind).toBe("invalid");
  });

  it("never throws and never calls arbitrary text an address", async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (s) => {
        const d = detectInput(s);
        if (d.kind === "address") expect(isSolanaAddress(d.value)).toBe(true);
        if (d.kind === "signature") expect(isTxSignature(d.value)).toBe(true);
      }),
    );
  });
});
