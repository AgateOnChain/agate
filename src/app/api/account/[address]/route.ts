import type { NextRequest } from "next/server";
import { getAccount, getHoldings, getTokenInfo, type TokenInfo } from "@/lib/solana/fetch";
import { derivedLabels } from "@/lib/solana/derived";
import { labelFor } from "@/lib/solana/labels";
import { hasKeyedProvider, RpcError } from "@/lib/solana/rpc";
import type { AccountSummary, KnownLabel, TokenHolding } from "@/lib/solana/types";
import { isSolanaAddress } from "@/lib/solana/validate";
import { fail, failFrom, guard, ok } from "@/lib/server/respond";

export interface AccountResponse {
  account: AccountSummary;
  /** Token balances of a wallet. Null when the provider did not return them. */
  holdings: TokenHolding[] | null;
  /** For token accounts: the wallet that owns it. For mints: nothing. */
  tokens: Record<string, TokenInfo>;
  labels: Record<string, KnownLabel>;
  fetchedAt: number;
  keyedProvider: boolean;
}

export async function GET(request: NextRequest, ctx: RouteContext<"/api/account/[address]">) {
  const limited = guard(request, "account");
  if (limited) return limited;
  const { address } = await ctx.params;
  if (!isSolanaAddress(address)) return fail("INVALID_INPUT", "This is not a valid Solana address.");

  try {
    const account = await getAccount(address, { signal: request.signal });
    let holdings: TokenHolding[] | null = null;
    const mints = new Set<string>();
    if (account.kind === "wallet" || account.kind === "pda" || account.kind === "program-account") {
      try {
        holdings = await getHoldings(address, { signal: request.signal });
        // Largest raw balances first is meaningless across tokens, so order: non-zero, then by mint.
        holdings.sort((a, b) => Number(b.amount !== "0") - Number(a.amount !== "0") || a.mint.localeCompare(b.mint));
        for (const h of holdings.slice(0, 120)) mints.add(h.mint);
      } catch (err) {
        if (!(err instanceof RpcError)) throw err;
      }
    }
    if (account.tokenAccount) mints.add(account.tokenAccount.mint);
    if (account.mint) mints.add(account.mint.address);
    let tokens: Record<string, TokenInfo> = {};
    try {
      tokens = await getTokenInfo([...mints], { signal: request.signal });
    } catch (err) {
      if (!(err instanceof RpcError)) throw err;
    }
    const labels: Record<string, KnownLabel> = {};
    for (const a of [address, account.ownerProgram, ...mints]) {
      const l = labelFor(a);
      if (a && l) labels[a] = l;
    }
    // An address derived for a published wallet is recognised by repeating the derivation.
    if (account.kind === "pda" && !labels[address]) Object.assign(labels, await derivedLabels([], [address]));
    const body: AccountResponse = { account, holdings, tokens, labels, fetchedAt: Date.now(), keyedProvider: hasKeyedProvider() };
    return ok(body, 20);
  } catch (err) {
    return failFrom(err);
  }
}
