import { ownProject } from "./agate";

/**
 * The project whose token, wallets and treasury Agate knows by name: its own, once it has launched.
 *
 * Every other token is read the same way for everyone, by its mint address. Agate keeps no list of
 * other projects, so there is nothing here that could be taken for an endorsement.
 */

export interface Provenance {
  /** Where the value comes from, in words a reader can check. */
  source: string;
  /** "chain": read from Solana by Agate. "project": stated by the project, not verified by Agate. */
  basis: "chain" | "project";
}

export interface DocumentedWallet {
  address: string;
  /** What the project says this wallet is for. */
  role: string;
  provenance: Provenance;
}

export interface Project {
  slug: string;
  name: string;
  symbol: string;
  mint: string;
  decimals: number;
  tokenProgram: "spl-token" | "token-2022";
  summary: string;
  site: string;
  /** Where the token launched, as stated by the project or visible from the mint address. */
  venue: string;
  checkedOn: string;
  provenance: {
    mint: Provenance;
    summary: Provenance;
  };
  /** Wallets the project itself has published. Agate reads their activity; it does not vouch for the roles. */
  wallets?: DocumentedWallet[];
  /** How the project says it uses its funds, in its own terms. */
  statedPolicy?: { text: string; provenance: Provenance };
  /** What Agate needs to read the project's treasury activity. All of it is the project's own statement. */
  treasury?: {
    /** The published wallet that income arrives in. */
    income: string;
    /** How the project says each claim is divided. `wallet` is a published wallet; without it the part stays where it arrived. */
    statedSplit: { label: string; wallet?: string; percent: number }[];
    /** The published wallet the project says buys its token back and burns it, and the share of its receipts it says it uses for that. */
    statedBurn?: { wallet: string; percentOfReceipts: number; text: string };
    provenance: Provenance;
  };
  /** Units in existence when the token was created, in base units, when a source for it is known. */
  creationSupply?: { amount: string; provenance: Provenance };
}

const OWN = ownProject();

/** Agate's own token once it exists, and nothing else. Empty until then. */
export const PROJECTS: Project[] = OWN ? [OWN] : [];

const bySlug = new Map(PROJECTS.map((p) => [p.slug, p]));
const byMint = new Map(PROJECTS.map((p) => [p.mint, p]));
const byWallet = new Map<string, { project: Project; wallet: DocumentedWallet }>();
for (const p of PROJECTS) for (const w of p.wallets ?? []) byWallet.set(w.address, { project: p, wallet: w });

export const projectBySlug = (slug: string) => bySlug.get(slug);
/** Projects whose published wallets Agate can read as a treasury. */
export const treasuryProjects = () => PROJECTS.filter((p) => p.treasury && p.wallets?.length);
export const projectByMint = (mint: string) => byMint.get(mint);
export const documentedWallet = (address: string) => byWallet.get(address);
