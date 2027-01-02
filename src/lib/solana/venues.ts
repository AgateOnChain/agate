import "server-only";
import { address as toAddress, getAddressEncoder, getProgramDerivedAddress } from "@solana/kit";

/**
 * Where a token was launched.
 *
 * A launch mints the whole supply into the account of a bonding curve and sells it from there. Which curve it was
 * can be looked up without a list of tokens, because every launch program derives the address of its account from
 * the mint.
 */

export const PUMP_PROGRAM = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
export const LAUNCHLAB_PROGRAM = "LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj";
export const DBC_PROGRAM = "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN";

/** One address per program signs for the tokens of all its curves. Each is derived from the fixed text beside it. */
export const LAUNCHLAB_AUTHORITY = "WLHv2UAZm6z4KyaaELi5pjdbJh6RESMva1Rnn8pJVVh"; // "vault_auth_seed"
export const DBC_AUTHORITY = "FhVo3mqL8PW5pH5U2CN4XE33DokiyZnUwuGpH2hmHLuM"; // "pool_authority"

/** What a token can be paired with on Raydium LaunchLab: SOL, USD1, USDC and USDT. */
export const LAUNCHLAB_QUOTES = [
  "So11111111111111111111111111111111111111112",
  "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
] as const;

export interface Curve {
  /** The site or program the token was launched on, as it is named on the page. */
  venue: string;
  program: string;
  /** The account every transaction of the curve names. Its oldest ones are the launch. */
  account: string;
  /** Who holds the tokens the curve has not sold. */
  holder: string;
}

const encoder = getAddressEncoder();
const text = new TextEncoder();

async function derive(program: string, ...seeds: (string | Uint8Array)[]): Promise<string> {
  const [found] = await getProgramDerivedAddress({ programAddress: toAddress(program), seeds: seeds.map((s) => (typeof s === "string" ? text.encode(s) : s)) });
  return found;
}

export interface Candidates {
  /** The account pump.fun would keep for this mint. */
  pump: string;
  /** The pools Raydium LaunchLab would keep for this mint, one for each quote. */
  launchLab: string[];
}

/**
 * Every address a launch of this mint could have. They exist in theory for any address:
 * whether a token was launched there shows only on chain, where the account exists and belongs to the program.
 */
export async function launchCandidates(mint: string): Promise<Candidates | null> {
  let of;
  try {
    of = new Uint8Array(encoder.encode(toAddress(mint)));
  } catch {
    return null;
  }
  const [pump, ...launchLab] = await Promise.all([
    derive(PUMP_PROGRAM, "bonding-curve", of),
    ...LAUNCHLAB_QUOTES.map((quote) => derive(LAUNCHLAB_PROGRAM, "pool", of, new Uint8Array(encoder.encode(toAddress(quote))))),
  ]);
  return { pump, launchLab };
}

/** The curve behind an account of a launch program, or null when the mint alone does not lead to curves of that program. */
export function curveAt(account: string, program: string | null | undefined): Curve | null {
  if (program === PUMP_PROGRAM) return { venue: "pump.fun", program, account, holder: account };
  if (program === LAUNCHLAB_PROGRAM) return { venue: "Raydium LaunchLab", program, account, holder: LAUNCHLAB_AUTHORITY };
  return null;
}
