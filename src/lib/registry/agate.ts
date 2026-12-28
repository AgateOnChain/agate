import { isSolanaAddress } from "@/lib/solana/validate";
import type { DocumentedWallet, Project } from "./projects";

/**
 * Agate's own token.
 *
 * It launches in two steps, so that its address is on the site within minutes and nothing is filled in by guess.
 *
 *   1. The token exists: build the site with `NEXT_PUBLIC_AGATE_MINT`. Every page then shows the address.
 *   2. The wallets are published and checked: fill in `launch`, which carries the address from then on.
 *
 * Before the first step the pages show a plain "not launched" state, and before the second no figures at all.
 * Nothing else has to change. The treasury page then reads its wallets, and
 * `AGATE_RECORD=agate npm run test:live -- record-treasury` makes the reading the home page shows.
 * The reader does not depend on where the token launched: it needs the mint and the published wallets.
 */

/** How creator fees are meant to be used, as the founder has published it. */
export interface PlannedSplit {
  /** The day the plan was published, as text for the page: "22 Dec 2026". */
  statedOn: string;
  /** Shares of every fee claim, adding up to 100. `burns` marks the part that buys the token and burns it. */
  parts: { label: string; percent: number; burns?: boolean }[];
}

export interface Launch {
  mint: string;
  decimals: number;
  tokenProgram: Project["tokenProgram"];
  /** Where the token launched. */
  venue: string;
  /** The day the entries below were checked against Solana mainnet, ISO date. */
  checkedOn: string;
  site: string;
  wallets: DocumentedWallet[];
  statedPolicy: NonNullable<Project["statedPolicy"]>;
  treasury: NonNullable<Project["treasury"]>;
  creationSupply?: Project["creationSupply"];
}

export const AGATE_TOKEN: {
  slug: string;
  name: string;
  symbol: string;
  summary: string;
  /** Null while the split is undecided. The pages then say so and draw no shares. */
  plannedSplit: PlannedSplit | null;
  /** Null until the token exists and its wallets are published. */
  launch: Launch | null;
} = {
  slug: "agate",
  name: "Agate",
  symbol: "AGATE",
  summary: "On-chain intelligence for Solana: wallet connections, token movements and treasury activity.",
  plannedSplit: null,
  launch: null,
};

/** The address a build was given. A wrong one stops the build: no page is better than a false address. */
export function mintFrom(setting: string | undefined): string | null {
  const mint = setting?.trim();
  if (!mint) return null;
  if (!isSolanaAddress(mint)) throw new Error("NEXT_PUBLIC_AGATE_MINT is not a Solana address.");
  return mint;
}

const BUILT_WITH = mintFrom(process.env.NEXT_PUBLIC_AGATE_MINT);

/** The mint address of Agate's own token, or null until it exists. */
export const agateMint = (): string | null => AGATE_TOKEN.launch?.mint ?? BUILT_WITH;

/** Agate's own token with its wallets and policy, once they are published. */
export function ownProject(): Project | null {
  const launch = AGATE_TOKEN.launch;
  if (!launch) return null;
  return {
    slug: AGATE_TOKEN.slug,
    name: AGATE_TOKEN.name,
    symbol: AGATE_TOKEN.symbol,
    mint: launch.mint,
    decimals: launch.decimals,
    tokenProgram: launch.tokenProgram,
    summary: AGATE_TOKEN.summary,
    site: launch.site,
    venue: launch.venue,
    checkedOn: launch.checkedOn,
    provenance: {
      mint: { source: "Mint address published by Agate, name and symbol read from the mint", basis: "chain" },
      summary: { source: "Agate", basis: "project" },
    },
    wallets: launch.wallets,
    statedPolicy: launch.statedPolicy,
    treasury: launch.treasury,
    creationSupply: launch.creationSupply,
  };
}
