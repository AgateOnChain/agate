/**
 * Facts about this deployment that pages print. Nothing here is a guess:
 * each value is either written down by hand with its date or read from the
 * environment the server runs in.
 */

/** The day the legal texts were last changed. Change it together with the text. */
export const LEGAL_UPDATED = "22 December 2026";

/** How the names of the RPC providers are written out on the pages. */
export const PROVIDER_LABEL: Record<string, string> = {
  helius: "Helius, with a key that stays on the server",
  custom: "A custom RPC endpoint configured on the server",
  "solana-public": "api.mainnet-beta.solana.com, a public endpoint",
  publicnode: "solana-rpc.publicnode.com, a public endpoint",
};

/**
 * Who hosts this copy of the site, when the platform says so itself.
 * Vercel sets VERCEL=1 for builds and functions that run on it. Anywhere else this is null,
 * and the pages then say that the host is not named instead of naming one.
 */
export function hostingProvider(): string | null {
  return process.env.VERCEL === "1" ? "Vercel" : null;
}

/**
 * The address this copy of the site is reached at, for the few links that must be absolute:
 * the picture a shared link unfolds into, and the address search engines are given.
 *
 * AGATE_SITE_URL wins when it is set. Otherwise the platform's own answer is used: on Vercel the
 * production domain for a production build and the deployment's address for a preview.
 * Anywhere else it is this machine.
 */
export function siteOrigin(): string {
  const explicit = process.env.AGATE_SITE_URL?.trim();
  if (explicit) {
    const url = new URL(explicit); // A value that is not an address stops the build here, with the value in the message.
    return url.origin;
  }
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (process.env.VERCEL_ENV === "production" && production) return `https://${production}`;
  const preview = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
  if (preview) return `https://${preview}`;
  return `http://localhost:${process.env.PORT || 3000}`;
}

/** One sentence on what Agate is, for search results and link previews. */
export const SITE_DESCRIPTION =
  "Explore wallet connections, trace token movements and verify treasury activity across Solana. Agate shows observed transfers with their evidence, read-only.";

/**
 * What still has to be settled before the legal texts can apply. The founder decides these,
 * a lawyer reviews them. They are listed on the pages so that nobody mistakes a draft for a final text.
 */
export const OPEN_LEGAL_POINTS = {
  operator: "The operator's name, postal address and a contact for requests.",
  law: "The law that applies and the place of jurisdiction.",
  review: "A review of every legal text by a lawyer.",
} as const;
