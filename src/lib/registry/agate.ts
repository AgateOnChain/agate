import type { DocumentedWallet, Project } from "./projects";

/**
 * Agate's own token.
 *
 * It does not exist yet. While `launch` is null, the treasury page and the home page
 * show a plain "not launched" state and no figures at all: nothing here is invented.
 *
 * After launch, fill in `launch`. Nothing else has to change. The treasury page then reads its wallets, and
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

/** Where the token is meant to launch, as the founder has decided it. A plan and not a partnership. */
export interface PlannedLaunch {
  name: string;
  url: string;
  /** The day it was decided, as text for the page. */
  statedOn: string;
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
  /** Null while the place is open. */
  plannedLaunch: PlannedLaunch | null;
  /** Null until the token exists. */
  launch: Launch | null;
} = {
  slug: "agate",
  name: "Agate",
  symbol: "AGATE",
  summary: "On-chain intelligence for Solana: wallet connections, token movements and treasury activity.",
  plannedSplit: null,
  plannedLaunch: null,
  launch: null,
};

/** Agate's own token with its wallets and policy, once it exists. */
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
