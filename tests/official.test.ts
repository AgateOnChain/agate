import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AGATE_ACCOUNTS, officialPlaces } from "@/lib/registry/official";
import { LAUNCHED } from "./fixtures/launched";

describe("the places that speak for Agate", () => {
  it("names no GitHub account before it is chosen", () => {
    const { github } = officialPlaces({ github: { owner: null, repository: null }, x: { handle: null } }, null);
    expect(github.value).toBeNull();
    expect(github.href).toBeNull();
  });

  it("leads to the account while the repository is not public", () => {
    const { github } = officialPlaces({ github: { owner: "example-owner", repository: null }, x: { handle: null } }, null);
    expect(github.value).toBe("example-owner");
    expect(github.href).toBe("https://github.com/example-owner");
  });

  it("leads to the repository once it is public", () => {
    const { github } = officialPlaces({ github: { owner: "example-owner", repository: "agate" }, x: { handle: null } }, null);
    expect(github.value).toBe("example-owner/agate");
    expect(github.href).toBe("https://github.com/example-owner/agate");
  });

  it("names no X account and no contract address before they exist", () => {
    const { x, contract } = officialPlaces({ github: { owner: "example-owner", repository: null }, x: { handle: null } }, null);
    expect(x.value).toBeNull();
    expect(x.href).toBeNull();
    expect(contract.value).toBeNull();
    expect(contract.href).toBeNull();
  });

  it("shows both once they are filled in, the address whole", () => {
    const { x, contract } = officialPlaces({ github: { owner: "example-owner", repository: null }, x: { handle: "AgateOnchain" } }, LAUNCHED.mint);
    expect(x.value).toBe("@AgateOnchain");
    expect(x.href).toBe("https://x.com/AgateOnchain");
    expect(contract.value).toBe(LAUNCHED.mint);
    expect(contract.href).toBe(`/roots/${LAUNCHED.mint}`);
  });

  it("publishes the accounts opened under Agate's own name", () => {
    expect(officialPlaces().github.href).toMatch(/^https:\/\/github\.com\/AgateOnChain(\/agate)?$/);
    expect(officialPlaces().x.href).toBe("https://x.com/AgateOnChain");
  });

  it("keeps the published accounts well formed", () => {
    if (AGATE_ACCOUNTS.github.owner !== null) expect(AGATE_ACCOUNTS.github.owner).toMatch(/^[A-Za-z0-9-]{1,39}$/);
    if (AGATE_ACCOUNTS.x.handle !== null) expect(AGATE_ACCOUNTS.x.handle).toMatch(/^[A-Za-z0-9_]{1,15}$/);
  });
});

describe("before the token exists", () => {
  it("names no place of launch, because none is decided", () => {
    const pages = ["src/components/treasury/OwnTreasury.tsx", "src/lib/registry/agate.ts", "README.md", "docs/decisions.md"];
    for (const page of pages) expect(readFileSync(page, "utf8"), page).not.toMatch(/planned launch|plannedLaunch|launch is planned/i);
  });
});
