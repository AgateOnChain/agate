/**
 * How much of an address's history was actually read.
 *
 * A wallet's own signature list misses token transfers it did not sign, so the histories of some of its
 * token accounts are read as well. How many, and what the provider failed to return, is part of every answer.
 * This file has no server code in it: the browser adds the pages up with the same function the tests use.
 */

/** What one page of history says it read. */
export interface PageCoverage {
  /** Addresses whose history was read for this page: the address itself plus token accounts. */
  scanned: number;
  /** Token accounts the wallet has. Only the first page lists them; older pages report 0. */
  tokenAccounts: number;
  /** Token accounts whose own history the provider returned for this page. */
  tokenAccountsScanned: number;
  /** False when the wallet's token accounts could not be listed, so none of their histories were read. */
  tokenAccountsListed: boolean;
  /** Transactions the provider listed but did not return. */
  unavailable: number;
}

/** What was read for an address over every page loaded so far. */
export interface Coverage {
  /** Token accounts the wallet has, or null when they could not be listed. */
  tokenAccounts: number | null;
  /** How many of them had their history read. */
  tokenAccountsScanned: number;
  /** Transactions the provider listed but did not return, over all pages. They are missing from every total. */
  unavailable: number;
}

/**
 * Adds a page to what is known about an address.
 *
 * Only the first page lists the wallet's token accounts, so its figures stay for good. Any page can
 * come back without some of its transactions, so those are added up.
 */
export function addCoverage(sofar: Coverage | null, page: PageCoverage): Coverage {
  if (!sofar) {
    return {
      tokenAccounts: page.tokenAccountsListed ? page.tokenAccounts : null,
      tokenAccountsScanned: page.tokenAccountsScanned,
      unavailable: page.unavailable,
    };
  }
  return { ...sofar, unavailable: sofar.unavailable + page.unavailable };
}

/**
 * Says in words which addresses a history was read from. Null for an address without token accounts,
 * where the address itself is all there is to read.
 */
export function readNote(c: Coverage): string | null {
  const total = c.tokenAccounts;
  if (total === null) return "Only the address itself. Its token accounts could not be listed, so incoming token transfers can be missing.";
  if (total === 0) return null;
  const read = Math.min(c.tokenAccountsScanned, total);
  if (read === 0) {
    const which = total === 1 ? "not its one token account" : `none of its ${total} token accounts`;
    return `Only the address itself, ${which}. Incoming token transfers can be missing.`;
  }
  if (read === total) return total === 1 ? "The address itself and its one token account." : `The address itself and all ${total} of its token accounts.`;
  return `The address itself and ${read} of its ${total} token accounts. Incoming token transfers to the other accounts can be missing.`;
}
