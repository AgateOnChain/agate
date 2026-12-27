import "server-only";
import { address as toAddress, getAddressDecoder, getAddressEncoder, getProgramDerivedAddress } from "@solana/kit";

/**
 * Where a token was launched.
 *
 * A launch mints the whole supply into the account of a bonding curve and sells it from there. Which curve it was
 * can be looked up without a list of tokens, because every launch program derives the address of its account from
 * the mint. bond.rip keeps an account of its own for each launch, and that account names the curve.
 */

export const PUMP_PROGRAM = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
export const LAUNCHLAB_PROGRAM = "LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj";
export const DBC_PROGRAM = "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN";
export const BOND_PROGRAM = "FuLFQxK2mSwArxUsdw3VyPnwdJZ6ytvBzYx4dkAVTbaS";

/** One address per program signs for the tokens of all its curves. Each is derived from the fixed text beside it. */
export const LAUNCHLAB_AUTHORITY = "WLHv2UAZm6z4KyaaELi5pjdbJh6RESMva1Rnn8pJVVh"; // "vault_auth_seed"
export const DBC_AUTHORITY = "FhVo3mqL8PW5pH5U2CN4XE33DokiyZnUwuGpH2hmHLuM"; // "pool_authority"

/** What a token can be paired with on Raydium LaunchLab when no bond.rip account says it: SOL, USD1, USDC and USDT. */
export const LAUNCHLAB_QUOTES = [
  "So11111111111111111111111111111111111111112",
  "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
] as const;

/** What bond.rip's account of a launch says about it. */
export interface BondLaunch {
  mint: string;
  /** The account of the curve, at Raydium LaunchLab or Meteora. */
  pool: string;
}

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
const decoder = getAddressDecoder();
const text = new TextEncoder();

async function derive(program: string, ...seeds: (string | Uint8Array)[]): Promise<string> {
  const [found] = await getProgramDerivedAddress({ programAddress: toAddress(program), seeds: seeds.map((s) => (typeof s === "string" ? text.encode(s) : s)) });
  return found;
}

export interface Candidates {
  /** The account pump.fun would keep for this mint. */
  pump: string;
  /** The account bond.rip would keep for this mint. */
  bond: string;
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
  const [pump, bond, ...launchLab] = await Promise.all([
    derive(PUMP_PROGRAM, "bonding-curve", of),
    derive(BOND_PROGRAM, "launch", of),
    ...LAUNCHLAB_QUOTES.map((quote) => derive(LAUNCHLAB_PROGRAM, "pool", of, new Uint8Array(encoder.encode(toAddress(quote))))),
  ]);
  return { pump, bond, launchLab };
}

/** The first eight bytes of every launch account of the bond.rip program. */
const BOND_LAUNCH = [0x90, 0x33, 0x33, 0xa3, 0xce, 0x55, 0xd5, 0x26];
const MINT_AT = 8;
const POOL_AT = 221;

/** Reads bond.rip's account of a launch. Null when the bytes are not one. */
export function readBondLaunch(data: Uint8Array): BondLaunch | null {
  if (data.length < POOL_AT + 32 || BOND_LAUNCH.some((b, i) => data[i] !== b)) return null;
  const at = (offset: number): string => decoder.decode(data.subarray(offset, offset + 32));
  return { mint: at(MINT_AT), pool: at(POOL_AT) };
}

/** The curve behind an account of a launch program, or null when the program is none Agate can read. */
export function curveAt(account: string, program: string | null | undefined, venue?: string): Curve | null {
  if (program === PUMP_PROGRAM) return { venue: venue ?? "pump.fun", program, account, holder: account };
  if (program === LAUNCHLAB_PROGRAM) return { venue: venue ?? "Raydium LaunchLab", program, account, holder: LAUNCHLAB_AUTHORITY };
  if (program === DBC_PROGRAM) return { venue: venue ?? "Meteora", program, account, holder: DBC_AUTHORITY };
  return null;
}
