import { describe, expect, it, vi } from "vitest";
import { assetName, assetSymbol, nameOf, nodeTitle } from "@/components/roots/naming";
import type { Meta } from "@/components/roots/useRoots";
import type { GNode } from "@/lib/graph/model";
import { PROJECTS } from "@/lib/registry/projects";
import { SOL_ASSET } from "@/lib/solana/types";

vi.mock("@/lib/registry/agate", async () => (await import("./support/launched")).launchedRegistry());

/**
 * What Agate prints for a token or an address it knows nothing about.
 * A token without metadata and an address without a label are the normal case, not an error:
 * they are shown by their own characters, never by a guessed name.
 */

const NOTHING: Meta = { kinds: {}, ownerPrograms: {}, labels: {}, tokens: {} };
const MINT = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const WALLET = "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T";
const PROGRAM = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA";

describe("a token without metadata", () => {
  it("is shown by the ends of its mint address, not by an invented ticker", () => {
    expect(assetSymbol(MINT, NOTHING)).toBe("9xQe…VFin");
    expect(assetName(MINT, NOTHING)).toBe("Unnamed token");
  });

  it("is shown the same way when its metadata exists but is empty", () => {
    const meta: Meta = { ...NOTHING, tokens: { [MINT]: { mint: MINT, name: null, symbol: null, uri: null, image: null, source: "none", decimals: 6 } } };
    expect(assetSymbol(MINT, meta)).toBe("9xQe…VFin");
    expect(assetName(MINT, meta)).toBe("Unnamed token");
  });

  it("uses the name and symbol the chain gives when there are any", () => {
    const meta: Meta = { ...NOTHING, tokens: { [MINT]: { mint: MINT, name: "Example", symbol: "EXM", uri: null, image: null, source: "metaplex", decimals: 6 } } };
    expect(assetSymbol(MINT, meta)).toBe("EXM");
    expect(assetName(MINT, meta)).toBe("Example");
  });

  it("names SOL and its own token without asking the chain", () => {
    expect(assetSymbol(SOL_ASSET, NOTHING)).toBe("SOL");
    expect(assetName(SOL_ASSET, NOTHING)).toBe("Solana");
    const listed = PROJECTS[0];
    expect(assetSymbol(listed.mint, NOTHING)).toBe(listed.symbol);
    expect(assetName(listed.mint, NOTHING)).toBe(listed.name);
  });

  it("titles a burn of an unnamed token by its mint", () => {
    const burned = { id: "burn", kind: "burned", mint: MINT, depth: 1 } as unknown as GNode;
    expect(nodeTitle(burned, NOTHING)).toBe("Burned 9xQe…VFin");
  });
});

describe("an address without a label", () => {
  it("is shown by its ends and marked as not named", () => {
    expect(nameOf(WALLET, NOTHING)).toEqual({ title: "4Nd1…DB4T", named: false });
  });

  it("takes a label with its source when there is one", () => {
    const meta: Meta = { ...NOTHING, labels: { [PROGRAM]: { name: "PumpSwap AMM", kind: "dex", source: "pump.fun documentation" } } };
    expect(nameOf(PROGRAM, meta)).toEqual({ title: "PumpSwap AMM", source: "pump.fun documentation", named: true });
  });

  it("names an account by the labelled program that owns it, and says that this is why", () => {
    const meta: Meta = {
      ...NOTHING,
      kinds: { [WALLET]: "program-account" },
      ownerPrograms: { [WALLET]: PROGRAM },
      labels: { [PROGRAM]: { name: "PumpSwap AMM", kind: "dex", source: "pump.fun documentation" } },
    };
    expect(nameOf(WALLET, meta)).toEqual({ title: "PumpSwap AMM account", source: "Owned by the PumpSwap AMM program", named: true });
  });

  it("does not take the owner's name for an ordinary wallet, whose owner is the System Program", () => {
    const meta: Meta = { ...NOTHING, kinds: { [WALLET]: "wallet" }, ownerPrograms: { [WALLET]: PROGRAM }, labels: { [PROGRAM]: { name: "PumpSwap AMM", kind: "dex", source: "pump.fun documentation" } } };
    expect(nameOf(WALLET, meta).named).toBe(false);
  });

  it("names a wallet published for its own token by its stated role, with the source", () => {
    const project = PROJECTS.find((p) => p.wallets?.length)!;
    const wallet = project.wallets![0];
    const naming = nameOf(wallet.address, NOTHING);
    expect(naming.named).toBe(true);
    expect(naming.title).toBe(`${project.name} ${wallet.role.toLowerCase()}`);
    expect(naming.source).toContain(wallet.provenance.source);
    expect(naming.source).toMatch(/stated by the project/);
  });

  it("shows more characters when two addresses in view agree at both ends", () => {
    const twin = "4Nd1XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXDB4T";
    const meta: Meta = { ...NOTHING, twins: new Map([[WALLET, [twin]], [twin, [WALLET]]]) };
    const a = nameOf(WALLET, meta).title;
    const b = nameOf(twin, meta).title;
    expect(a).not.toBe(b);
    expect(a).not.toBe("4Nd1…DB4T");
  });
});
