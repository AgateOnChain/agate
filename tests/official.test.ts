import { describe, expect, it } from "vitest";
import { AGATE_ACCOUNTS, officialPlaces } from "@/lib/registry/official";
import { LAUNCHED } from "./fixtures/launched";

describe("the places that speak for Agate", () => {
  it("leads to the developer's profile while the repository is not public", () => {
    const { github } = officialPlaces({ github: { owner: "AgateOnChain", repository: null }, x: { handle: null } }, null);
    expect(github.value).toBe("AgateOnChain");
    expect(github.href).toBe("https://github.com/AgateOnChain");
  });

  it("leads to the repository once it is public", () => {
    const { github } = officialPlaces({ github: { owner: "AgateOnChain", repository: "agate" }, x: { handle: null } }, null);
    expect(github.value).toBe("AgateOnChain/agate");
    expect(github.href).toBe("https://github.com/AgateOnChain/agate");
  });

  it("names no X account and no contract address before they exist", () => {
    const { x, contract } = officialPlaces({ github: { owner: "AgateOnChain", repository: null }, x: { handle: null } }, null);
    expect(x.value).toBeNull();
    expect(x.href).toBeNull();
    expect(contract.value).toBeNull();
    expect(contract.href).toBeNull();
  });

  it("shows both once they are filled in, the address whole", () => {
    const { x, contract } = officialPlaces({ github: { owner: "AgateOnChain", repository: null }, x: { handle: "AgateOnchain" } }, LAUNCHED.mint);
    expect(x.value).toBe("@AgateOnchain");
    expect(x.href).toBe("https://x.com/AgateOnchain");
    expect(contract.value).toBe(LAUNCHED.mint);
    expect(contract.href).toBe(`/roots/${LAUNCHED.mint}`);
  });

  it("keeps the published accounts well formed", () => {
    expect(AGATE_ACCOUNTS.github.owner).toMatch(/^[A-Za-z0-9-]{1,39}$/);
    if (AGATE_ACCOUNTS.x.handle !== null) expect(AGATE_ACCOUNTS.x.handle).toMatch(/^[A-Za-z0-9_]{1,15}$/);
  });
});
