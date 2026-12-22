import type { NextRequest } from "next/server";
import { getAccount, getAccounts, getLargestHolders, getTokenInfo, type HolderRow, type TokenInfo } from "@/lib/solana/fetch";
import { labelFor } from "@/lib/solana/labels";
import { hasKeyedProvider, RpcError } from "@/lib/solana/rpc";
import type { AccountKind, ApiError, KnownLabel, MintInfo } from "@/lib/solana/types";
import { isSolanaAddress } from "@/lib/solana/validate";
import { fail, failFrom, guard, ok } from "@/lib/server/respond";

export interface TokenResponse {
  mint: MintInfo;
  info: TokenInfo | null;
  /** The 20 largest token accounts. Null when the provider does not serve the request. */
  holders: HolderRow[] | null;
  holdersError: ApiError["error"] | null;
  owners: Record<string, { kind: AccountKind; ownerProgram: string | null }>;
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

    let holders: HolderRow[] | null = null;
    let holdersError: TokenResponse["holdersError"] = null;
    const owners: TokenResponse["owners"] = {};
    try {
      holders = await getLargestHolders(mint, { signal: request.signal });
      const ownerAddresses = holders.map((h) => h.owner).filter((o): o is string => !!o);
      const full = await getAccounts(ownerAddresses, { signal: request.signal });
      for (const [a, s] of Object.entries(full)) owners[a] = { kind: s.kind, ownerProgram: s.ownerProgram };
    } catch (err) {
      if (!(err instanceof RpcError)) throw err;
      holders = holders ?? null;
      if (!holders) {
        holdersError = {
          code: err.code === "INVALID_INPUT" ? "PROVIDER_ERROR" : err.code,
          message: hasKeyedProvider()
            ? "The provider did not return the largest accounts for this token."
            : "The public Solana endpoints do not serve holder lists. This view needs a keyed RPC provider on the server.",
        };
      }
    }

    const labels: Record<string, KnownLabel> = {};
    const named = new Set<string>([mint, account.mint.mintAuthority ?? "", account.mint.freezeAuthority ?? ""]);
    for (const rule of account.mint.rules) for (const h of rule.holders) named.add(h.address);
    for (const [a, o] of Object.entries(owners)) {
      named.add(a);
      if (o.ownerProgram) named.add(o.ownerProgram);
    }
    for (const a of named) {
      const l = labelFor(a);
      if (a && l) labels[a] = l;
    }

    const body: TokenResponse = {
      mint: account.mint,
      info,
      holders,
      holdersError,
      owners,
      labels,
      fetchedAt: Date.now(),
      keyedProvider: hasKeyedProvider(),
    };
    return ok(body, 60);
  } catch (err) {
    return failFrom(err);
  }
}
