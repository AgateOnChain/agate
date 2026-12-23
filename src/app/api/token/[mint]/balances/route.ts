import type { NextRequest } from "next/server";
import { getAccounts } from "@/lib/solana/fetch";
import { isSolanaAddress } from "@/lib/solana/validate";
import { fail, failFrom, guard, ok } from "@/lib/server/respond";
import { BALANCES_MAX_AGE, parseAccountList, readBalances, type BalanceRow } from "@/lib/token/balances";

export interface BalancesResponse {
  mint: string;
  /** Keyed by token account. Accounts that do not hold this token are left out. */
  accounts: Record<string, BalanceRow>;
  fetchedAt: number;
}

/** What the named token accounts of one mint hold right now: one request to a node, whatever the number of accounts. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/token/[mint]/balances">) {
  const limited = guard(request, "token");
  if (limited) return limited;
  const { mint } = await ctx.params;
  if (!isSolanaAddress(mint)) return fail("INVALID_INPUT", "This is not a valid Solana address.");
  const parsed = parseAccountList(request.nextUrl.searchParams.get("accounts"));
  if ("error" in parsed) return fail("INVALID_INPUT", parsed.error);

  try {
    const summaries = await getAccounts(parsed.accounts, { signal: request.signal });
    const body: BalancesResponse = { mint, accounts: readBalances(mint, summaries), fetchedAt: Date.now() };
    return ok(body, BALANCES_MAX_AGE);
  } catch (err) {
    return failFrom(err);
  }
}
