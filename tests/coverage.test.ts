import { describe, expect, it } from "vitest";
import { addCoverage, readNote, type PageCoverage } from "@/lib/solana/coverage";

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

describe("the sentence on which addresses were read", () => {
  const of = (tokenAccounts: number | null, tokenAccountsScanned: number) => readNote({ tokenAccounts, tokenAccountsScanned, unavailable: 0 });

  it("names how many token accounts were read and warns about the others", () => {
    expect(of(15, 3)).toBe("The address itself and 3 of its 15 token accounts. Incoming token transfers to the other accounts can be missing.");
  });

  it("does not warn when every token account was read", () => {
    expect(of(3, 3)).toBe("The address itself and all 3 of its token accounts.");
    expect(of(1, 1)).toBe("The address itself and its one token account.");
  });

  it("warns when none was read", () => {
    expect(of(4, 0)).toBe("Only the address itself, none of its 4 token accounts. Incoming token transfers can be missing.");
    expect(of(1, 0)).toBe("Only the address itself, not its one token account. Incoming token transfers can be missing.");
  });

  it("warns when the token accounts could not be listed", () => {
    expect(of(null, 0)).toBe("Only the address itself. Its token accounts could not be listed, so incoming token transfers can be missing.");
  });

  it("says nothing for an address without token accounts", () => {
    expect(of(0, 0)).toBeNull();
  });

  it("still shows the first page's count after older pages were added", () => {
    const first: PageCoverage = { scanned: 4, tokenAccounts: 15, tokenAccountsScanned: 3, tokenAccountsListed: true, unavailable: 0 };
    const older: PageCoverage = { scanned: 4, tokenAccounts: 0, tokenAccountsScanned: 3, tokenAccountsListed: true, unavailable: 0 };
    const sofar = addCoverage(addCoverage(addCoverage(null, first), older), older);
    expect(readNote(sofar)).toContain("3 of its 15 token accounts");
  });
});
