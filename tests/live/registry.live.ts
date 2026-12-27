import { describe, expect, it } from "vitest";
import { getAccounts, getTokenInfo } from "@/lib/solana/fetch";
import { allBuiltInLabels } from "@/lib/solana/labels";
import { PROJECTS } from "@/lib/registry/projects";

/**
 * Every name Agate prints for an address, checked against Solana mainnet.
 *
 * A label that names a program must sit on an executable account and a label that names a mint
 * on a mint, and one that names a derived address on an address without a key, so a mistyped address cannot ship as a name. Once Agate's own token exists, its mint
 * must be a mint with the decimals, token program and symbol the registry states, and each wallet
 * published for it must be an account that holds funds, not a program or a mint.
 *
 * Run with `npm run test:live -- registry` after changing `src/lib/solana/labels.ts` or
 * `src/lib/registry/`, and move the registry's `checkedOn` date when it passes.
 */

describe("built-in labels", () => {
  it("name programs on executable accounts, mints on mints and derived addresses on addresses without a key", async () => {
    const labels = allBuiltInLabels();
    const accounts = await getAccounts(Object.keys(labels));
    const wrong: string[] = [];
    for (const [address, label] of Object.entries(labels)) {
      const expected = label.kind === "mint" ? "mint" : label.kind === "vault" ? "pda" : "program";
      const found = accounts[address]?.kind;
      if (found !== expected) wrong.push(`${label.name} (${address}): expected ${expected}, found ${found}`);
    }
    expect(wrong).toEqual([]);
    console.log(`${Object.keys(labels).length} labels checked`);
  });
});

describe.skipIf(PROJECTS.length === 0)("Agate's own token", () => {
  it("has the mint, decimals, token program and symbol the registry states", async () => {
    const mints = PROJECTS.map((p) => p.mint);
    const [accounts, info] = await Promise.all([getAccounts(mints), getTokenInfo(mints)]);
    const wrong: string[] = [];
    for (const p of PROJECTS) {
      const a = accounts[p.mint];
      if (a?.kind !== "mint") wrong.push(`${p.name}: ${p.mint} is ${a?.kind}, not a mint`);
      if (a?.mint && a.mint.decimals !== p.decimals) wrong.push(`${p.name}: decimals ${a.mint.decimals} on chain, ${p.decimals} listed`);
      if (a?.mint && a.mint.program !== p.tokenProgram) wrong.push(`${p.name}: ${a.mint.program} on chain, ${p.tokenProgram} listed`);
      const symbol = info[p.mint]?.symbol?.replace(/^\$/, "");
      if (symbol?.toUpperCase() !== p.symbol.toUpperCase()) wrong.push(`${p.name}: symbol ${symbol} on chain, ${p.symbol} listed`);
    }
    expect(wrong).toEqual([]);
    console.log(`${PROJECTS.length} projects checked`);
  });

  it("has wallets that are accounts holding funds, each listed once", async () => {
    const wallets = PROJECTS.flatMap((p) => (p.wallets ?? []).map((w) => ({ project: p.name, ...w })));
    const addresses = wallets.map((w) => w.address);
    expect(new Set(addresses).size).toBe(addresses.length);
    const accounts = await getAccounts(addresses);
    const wrong = wallets.filter((w) => !["wallet", "pda"].includes(accounts[w.address]?.kind)).map((w) => `${w.project} ${w.role} (${w.address}): ${accounts[w.address]?.kind}`);
    expect(wrong).toEqual([]);
    // What a project routes its income through has to be one of the wallets it published.
    for (const p of PROJECTS) {
      if (!p.treasury) continue;
      const own = new Set((p.wallets ?? []).map((w) => w.address));
      expect(own.has(p.treasury.income), `${p.name} income wallet`).toBe(true);
      for (const part of p.treasury.statedSplit) if (part.wallet) expect(own.has(part.wallet), `${p.name} ${part.label}`).toBe(true);
      if (p.treasury.statedBurn) expect(own.has(p.treasury.statedBurn.wallet), `${p.name} burn wallet`).toBe(true);
      expect(p.treasury.statedSplit.reduce((n, s) => n + s.percent, 0), `${p.name} stated split`).toBe(100);
    }
    console.log(`${wallets.length} published wallets checked`);
  });
});
