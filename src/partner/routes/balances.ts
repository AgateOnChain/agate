import { getAccounts } from "@/lib/solana/fetch";
import { isSolanaAddress } from "@/lib/solana/validate";
import { fail, failFrom, ok } from "@/lib/server/respond";
import { BALANCES_MAX_AGE, parseAccountList, readBalances, type BalanceRow } from "@/lib/token/balances";

export interface BalancesResponse {
  mint: string;
  /** Keyed by token account. Accounts that do not hold this token are left out. */
  accounts: Record<string, BalanceRow>;
  fetchedAt: number;
}

/**
 * What the named token accounts of one mint hold right now: one request to a node, whatever the number of accounts.
 * `after` is the slot of a transfer the caller already knows about. With it, no answer from before that transfer is served.
 */
export async function GET(request: Request, { mint }: { mint: string }) {
  if (!isSolanaAddress(mint)) return fail("INVALID_INPUT", "This is not a valid Solana address.");
  const query = new URL(request.url).searchParams;
  const parsed = parseAccountList(query.get("accounts"));
  if ("error" in parsed) return fail("INVALID_INPUT", parsed.error);

  const after = query.get("after");
  if (after !== null && !/^\d{1,12}$/.test(after)) return fail("INVALID_INPUT", "after must be a slot number.");

  try {
    const summaries = await getAccounts(parsed.accounts, { signal: request.signal, fresh: after !== null });
    const body: BalancesResponse = { mint, accounts: readBalances(mint, summaries), fetchedAt: Date.now() };
    return ok(body, BALANCES_MAX_AGE);
  } catch (err) {
    return failFrom(err);
  }
}
