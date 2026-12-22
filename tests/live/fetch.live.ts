import { describe, expect, it } from "vitest";
import { getAccount, getActivity, getHoldings, getTokenInfo, getTx } from "@/lib/solana/fetch";

const FEE_WALLET = "HqUTDp1k1kp4cXJzi4xfobfE2dcbV8kH1PHefTGwWmfT";
const SNOWBALL = "Gbu7JAKhTVtGyRryg8cYPiKNhonXpUqbrZuCDjfUpump";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

describe("mainnet", () => {
  it("classifies accounts", async () => {
    const [wallet, mint, program, usdc] = await Promise.all([
      getAccount(FEE_WALLET),
      getAccount(SNOWBALL),
      getAccount("pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA"),
      getAccount(USDC),
    ]);
    expect(wallet.kind).toBe("wallet");
    expect(mint.kind).toBe("mint");
    expect(mint.mint?.program).toBe("token-2022");
    expect(mint.mint?.decimals).toBe(6);
    expect(program.kind).toBe("program");
    expect(usdc.mint?.program).toBe("spl-token");
    console.log(JSON.stringify(mint, null, 1));
  });

  it("reads token names from both metadata sources", async () => {
    const info = await getTokenInfo([SNOWBALL, USDC]);
    console.log(info);
    expect(info[USDC].symbol).toBe("USDC");
    expect(info[USDC].source).toBe("metaplex");
    expect(info[SNOWBALL].source).toBe("token-2022-extension");
  });

  it("reads holdings and a known transaction", async () => {
    const holdings = await getHoldings(FEE_WALLET);
    console.log("holdings", holdings.length, holdings.slice(0, 5));
    const tx = await getTx("4VCKpoAAFvMQww1sBc2hAsQrG6gNda5hutxrS7ubdaua1kCicqsLCSTv4zu4GEybNZJs2JHckbw3pd1U41cSmwMJ");
    expect(tx.movements[0].amount).toBe("1000000000");
  });

  it("pages through wallet activity without repeating a transaction", async () => {
    const t0 = Date.now();
    const first = await getActivity(FEE_WALLET, { limit: 12 });
    console.log("page 1", first.txs.length, "tx in", Date.now() - t0, "ms", first.coverage, Object.keys(first.accounts).length, "accounts", Object.keys(first.tokens).length, "tokens");
    expect(first.txs.length).toBeGreaterThan(0);
    expect(first.cursor).not.toBeNull();
    const second = await getActivity(FEE_WALLET, { limit: 12, cursor: first.cursor! });
    const a = new Set(first.txs.map((t) => t.sig));
    for (const t of second.txs) expect(a.has(t.sig)).toBe(false);
    const slots = [...first.txs, ...second.txs].map((t) => t.slot);
    expect([...slots].sort((x, y) => y - x)).toEqual(slots);
    console.log(first.txs.slice(0, 6).map((t) => `${t.category} ${t.status} ${JSON.stringify(t.net)} mv=${t.movements.length}`));
    console.log(JSON.stringify(first.accounts).slice(0, 600));
  });
});
