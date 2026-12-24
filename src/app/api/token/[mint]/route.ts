import type { NextRequest } from "next/server";
import { getAccount, getTokenInfo, type TokenInfo } from "@/lib/solana/fetch";
import { labelFor } from "@/lib/solana/labels";
import { hasKeyedProvider, RpcError } from "@/lib/solana/rpc";
import type { KnownLabel, MintInfo } from "@/lib/solana/types";
import { isSolanaAddress } from "@/lib/solana/validate";
import { fail, failFrom, guard, ok } from "@/lib/server/respond";

export interface TokenResponse {
  mint: MintInfo;
  info: TokenInfo | null;
  labels: Record<string, KnownLabel>;
  fetchedAt: number;
  keyedProvider: boolean;
}

export async function GET(request: NextRequest, ctx: RouteContext<"/api/token/[mint]">) {
  const limited = guard(request, "token");
  if (limited) return limited;
  const { mint } = await ctx.params;
  if (!isSolanaAddress(mint)) return fail("INVALID_INPUT", "This is not a valid Solana address.");

  try {
    const account = await getAccount(mint, { signal: request.signal });
    if (account.kind !== "mint" || !account.mint) return fail("NOT_FOUND", "This address is not a token mint.");

    let info: TokenInfo | null = null;
    try {
      info = (await getTokenInfo([mint], { signal: request.signal }))[mint] ?? null;
    } catch (err) {
      if (!(err instanceof RpcError)) throw err;
    }

    const labels: Record<string, KnownLabel> = {};
    const named = new Set<string>([mint, account.mint.mintAuthority ?? "", account.mint.freezeAuthority ?? ""]);
    for (const rule of account.mint.rules) for (const h of rule.holders) named.add(h.address);
    for (const a of named) {
      const l = labelFor(a);
      if (a && l) labels[a] = l;
    }

    const body: TokenResponse = { mint: account.mint, info, labels, fetchedAt: Date.now(), keyedProvider: hasKeyedProvider() };
    return ok(body, 60);
  } catch (err) {
    return failFrom(err);
  }
}
