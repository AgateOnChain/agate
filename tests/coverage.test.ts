import { describe, expect, it } from "vitest";
import { addCoverage, missingNote, type PageCoverage } from "@/lib/solana/coverage";

/** What the first page of a wallet with 15 token accounts reports when 3 of them were read. */
const first: PageCoverage = { scanned: 4, tokenAccounts: 15, tokenAccountsScanned: 3, tokenAccountsListed: true, unavailable: 0 };
/** What an older page reports: it reads the same sources and does not list the token accounts again. */
const older: PageCoverage = { scanned: 4, tokenAccounts: 0, tokenAccountsScanned: 3, tokenAccountsListed: true, unavailable: 0 };

describe("what was read for an address over several pages", () => {
  it("takes the token accounts from the first page", () => {
    expect(addCoverage(null, first)).toEqual({ tokenAccounts: 15, tokenAccountsScanned: 3, unavailable: 0 });
  });

  it("keeps them when older pages arrive, which do not list them again", () => {
    const afterTwo = addCoverage(addCoverage(null, first), older);
    const afterThree = addCoverage(afterTwo, older);
    expect(afterTwo).toEqual({ tokenAccounts: 15, tokenAccountsScanned: 3, unavailable: 0 });
    expect(afterThree).toEqual({ tokenAccounts: 15, tokenAccountsScanned: 3, unavailable: 0 });
  });

  it("adds up the transactions the provider did not return on any page", () => {
    let sofar = addCoverage(null, { ...first, unavailable: 2 });
    sofar = addCoverage(sofar, older);
    sofar = addCoverage(sofar, { ...older, unavailable: 1 });
    expect(sofar.unavailable).toBe(3);
  });

  it("says the token accounts are unknown when the first page could not list them", () => {
    const unlisted: PageCoverage = { scanned: 1, tokenAccounts: 0, tokenAccountsScanned: 0, tokenAccountsListed: false, unavailable: 0 };
    expect(addCoverage(null, unlisted)).toEqual({ tokenAccounts: null, tokenAccountsScanned: 0, unavailable: 0 });
    // An older page says nothing about token accounts, so it cannot turn "unknown" into "none".
    expect(addCoverage(addCoverage(null, unlisted), { ...older, scanned: 1, tokenAccountsScanned: 0 }).tokenAccounts).toBeNull();
  });

  it("reports no token accounts for an address that has none", () => {
    const none: PageCoverage = { scanned: 1, tokenAccounts: 0, tokenAccountsScanned: 0, tokenAccountsListed: true, unavailable: 0 };
    expect(addCoverage(null, none).tokenAccounts).toBe(0);
  });
});

describe("the one sentence a reader gets when something is missing", () => {
  const of = (tokenAccounts: number | null, tokenAccountsScanned: number, unavailable = 0, gaps = 0) => missingNote({ tokenAccounts, tokenAccountsScanned, unavailable }, gaps);

  it("says nothing when everything was read", () => {
    expect(of(3, 3)).toBeNull();
    expect(of(0, 0)).toBeNull();
  });

  it("says nothing before anything was read", () => {
    expect(missingNote(undefined, 0)).toBeNull();
  });

  it("warns when token accounts were left out or could not be listed", () => {
    expect(of(15, 3)).toBe("Some incoming token transfers can be missing.");
    expect(of(null, 0)).toBe("Some incoming token transfers can be missing.");
  });

  it("warns when transactions could not be loaded or came too fast", () => {
    expect(of(3, 3, 2)).toBe("Some transactions could not be loaded and are missing here.");
    expect(of(3, 3, 0, 1)).toBe("Some transactions could not be loaded and are missing here.");
  });

  it("names the missing transactions first when both apply", () => {
    expect(of(15, 3, 1)).toBe("Some transactions could not be loaded and are missing here.");
  });
});
