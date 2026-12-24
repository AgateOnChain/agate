import "server-only";
import { address as toAddress, getAddressEncoder, getProgramDerivedAddress, isOffCurveAddress } from "@solana/kit";
import { PROJECTS } from "@/lib/registry/projects";
import type { KnownLabel } from "./types";

/**
 * Accounts a program derives from a wallet's address.
 *
 * A program-derived address is a hash of the program, some fixed text and, here,
 * a wallet's address. Anyone can repeat the calculation, so a match is a fact
 * about the address, not a guess: it says which program controls the account
 * and which wallet it was derived for. It says nothing about who holds that wallet's key.
 */
export interface Derivation {
  program: string;
  programName: string;
  /** The fixed text the program hashes together with the wallet's address. */
  seed: string;
  /** What the program calls the account. */
  name: string;
}

export const WALLET_DERIVATIONS: readonly Derivation[] = [
  { program: "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P", programName: "pump.fun", seed: "creator-vault", name: "pump.fun creator vault" },
  { program: "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA", programName: "PumpSwap AMM", seed: "creator_vault", name: "PumpSwap creator vault" },
];

export interface DerivedAccount extends Derivation {
  address: string;
  /** The wallet the address was derived from. */
  of: string;
}

const encoder = getAddressEncoder();
const text = new TextEncoder();
const cache = new Map<string, Promise<DerivedAccount[]>>();
const CACHE_LIMIT = 2000;

/** The accounts the known programs derive for one wallet. Empty for an address no key can sign for. */
export function derivedAccounts(wallet: string): Promise<DerivedAccount[]> {
  const hit = cache.get(wallet);
  if (hit) return hit;
  const work = (async () => {
    let owner;
    try {
      owner = toAddress(wallet);
    } catch {
      return [];
    }
    // The programs derive these accounts for the wallet that created a coin, which is a signer.
    if (isOffCurveAddress(owner)) return [];
    const bytes = encoder.encode(owner);
    return Promise.all(
      WALLET_DERIVATIONS.map(async (rule) => {
        const [address] = await getProgramDerivedAddress({ programAddress: toAddress(rule.program), seeds: [text.encode(rule.seed), bytes] });
        return { ...rule, address: address as string, of: wallet };
      }),
    );
  })();
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(wallet, work);
  return work;
}

export function derivedLabel(d: DerivedAccount): KnownLabel {
  return {
    name: d.name,
    kind: "vault",
    source: `Derived by the ${d.programName} program from the text "${d.seed}" and the address ${d.of}. Anyone can repeat the calculation.`,
    derived: { wallet: d.of, program: d.program, programName: d.programName, seed: d.seed },
  };
}

/** Wallets Agate has published for its own token. Their derived accounts are recognised everywhere. */
const published = PROJECTS.flatMap((p) => (p.wallets ?? []).map((w) => w.address));

/**
 * Labels for those of the `wanted` addresses that are derived from one of the `wallets`
 * or from a wallet Agate has published for its own token.
 */
export async function derivedLabels(wallets: Iterable<string>, wanted: Iterable<string>, limit = 60): Promise<Record<string, KnownLabel>> {
  const want = new Set(wanted);
  const labels: Record<string, KnownLabel> = {};
  if (want.size === 0) return labels;
  const candidates = [...new Set([...published, ...wallets])].slice(0, published.length + limit);
  const all = await Promise.all(candidates.map((w) => derivedAccounts(w)));
  for (const list of all) {
    for (const d of list) {
      if (want.has(d.address) && !labels[d.address]) labels[d.address] = derivedLabel(d);
    }
  }
  return labels;
}

export const PUMP_PROGRAM = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";

/**
 * The account pump.fun derives for a mint to hold its supply while it trades on the
 * bonding curve. Every address has one in theory: whether the token was launched
 * there shows only on chain, where the account exists and belongs to the program.
 */
export async function bondingCurveOf(mint: string): Promise<string | null> {
  let of;
  try {
    of = toAddress(mint);
  } catch {
    return null;
  }
  const [curve] = await getProgramDerivedAddress({ programAddress: toAddress(PUMP_PROGRAM), seeds: [text.encode("bonding-curve"), encoder.encode(of)] });
  return curve as string;
}
