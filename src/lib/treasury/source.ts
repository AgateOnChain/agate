import type { KnownLabel } from "../solana/types";

/** The one account every claim was paid from, when Agate knows what that account is. */
export interface ClaimSource {
  name: string;
  /** The program that derived the account for the income wallet alone. Null when the account pays many creators. */
  program: string | null;
}

/**
 * Names the account a project's claims came from. pump.fun derives one account for each creator. bond.rip pays
 * many creators from one, so a payment from it shows who paid, not for which token.
 */
export function claimSource(sources: string[], labels: Record<string, KnownLabel>, income: string): ClaimSource | null {
  if (sources.length !== 1) return null;
  const label = labels[sources[0]];
  if (label?.kind !== "vault") return null;
  if (!label.derived) return { name: label.name, program: null };
  // A vault derived for somebody else's wallet is not a source of this project's income Agate can vouch for.
  return label.derived.wallet === income ? { name: label.name, program: label.derived.programName } : null;
}
