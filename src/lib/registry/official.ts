import { rootsHref } from "@/lib/look";
import { AGATE_TOKEN } from "./agate";

/**
 * The accounts and the address that speak for Agate.
 *
 * The header, the menu, the footer and the home page all read them from here. An entry that does not exist yet
 * is null, and the site then says "coming soon" and links nowhere: a guessed name could belong to someone else.
 */
export interface Accounts {
  github: {
    /** The account or organization that holds the repository, once it exists. */
    owner: string | null;
    /** The repository's name once it is public. */
    repository: string | null;
  };
  x: {
    /** Without the @, once the account is open. */
    handle: string | null;
  };
}

export const AGATE_ACCOUNTS: Accounts = {
  github: { owner: "AgateOnChain", repository: "agate" },
  x: { handle: "AgateOnChain" },
};

export interface OfficialPlace {
  name: string;
  /** What to show. Null while the place does not exist. */
  value: string | null;
  href: string | null;
}

export function officialPlaces(
  accounts: Accounts = AGATE_ACCOUNTS,
  mint: string | null = AGATE_TOKEN.launch?.mint ?? null,
): Record<"github" | "x" | "contract", OfficialPlace> {
  const { owner, repository } = accounts.github;
  const { handle } = accounts.x;
  const path = owner && repository ? `${owner}/${repository}` : owner;
  return {
    github: { name: "GitHub", value: path, href: path ? `https://github.com/${path}` : null },
    x: { name: "X", value: handle ? `@${handle}` : null, href: handle ? `https://x.com/${handle}` : null },
    contract: { name: "Contract address", value: mint, href: mint ? rootsHref(mint) : null },
  };
}
