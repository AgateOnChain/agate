import { afterEach, describe, expect, it, vi } from "vitest";
import { LAUNCHED } from "./fixtures/launched";

/**
 * The hours after the launch: the token exists, its wallets are not published yet.
 * The address then comes from the build setting, and the site shows it without any figure.
 */

/** A real mint, standing in for the one that does not exist yet. */
const MINT = LAUNCHED.mint;

async function builtWith(mint: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_AGATE_MINT", mint);
  const agate = await import("@/lib/registry/agate");
  const official = await import("@/lib/registry/official");
  return { ...agate, ...official };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("the contract address a build is given", () => {
  it("is not there while the setting is empty", async () => {
    const site = await builtWith("");
    expect(site.agateMint()).toBeNull();
    expect(site.officialPlaces().contract.value).toBeNull();
  });

  it("reaches the pages whole, with a way to its network", async () => {
    const site = await builtWith(` ${MINT} `);
    expect(site.agateMint()).toBe(MINT);
    expect(site.officialPlaces().contract).toMatchObject({ value: MINT, href: `/roots/open#${MINT}` });
  });

  it("brings no wallets and no figures with it", async () => {
    const site = await builtWith(MINT);
    expect(site.AGATE_TOKEN.launch).toBeNull();
    expect(site.ownProject()).toBeNull();
  });

  it("gives way to the registry once the wallets are published", async () => {
    const site = await builtWith("So11111111111111111111111111111111111111112");
    site.AGATE_TOKEN.launch = LAUNCHED;
    expect(site.agateMint()).toBe(MINT);
  });

  it("stops the build when it is not an address", async () => {
    await expect(builtWith("AGATE")).rejects.toThrow("NEXT_PUBLIC_AGATE_MINT");
    // An address has no checksum, so a wrong character can still make another address. One that base58 leaves out cannot.
    await expect(builtWith(`${MINT.slice(0, -1)}0`)).rejects.toThrow("NEXT_PUBLIC_AGATE_MINT");
  });
});
