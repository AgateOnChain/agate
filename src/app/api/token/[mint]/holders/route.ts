import type { NextRequest } from "next/server";
import { getAccount, getAccounts, getLargestHolders, type HolderRow } from "@/lib/solana/fetch";
import { labelFor } from "@/lib/solana/labels";
import { RpcError } from "@/lib/solana/rpc";
import type { AccountKind, KnownLabel } from "@/lib/solana/types";
import { isSolanaAddress } from "@/lib/solana/validate";
import { fail, failFrom, guard, ok } from "@/lib/server/respond";

export interface HoldersResponse {
  mint: string;
  /** The largest token accounts, largest first. */
  holders: HolderRow[];
  /** How many token accounts hold some of it. Null when the provider only lists the largest. */
  holding: number | null;
  owners: Record<string, { kind: AccountKind; ownerProgram: string | null }>;
  labels: Record<string, KnownLabel>;
  fetchedAt: number;
}

/** Reading all accounts of a widely held token takes a node a while. */
export const maxDuration = 90;

/** Who holds the most of a token. On its own route, because it can take many seconds longer than the mint itself. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/token/[mint]/holders">) {
  const limited = guard(request, "holders");
  if (limited) return limited;
  const { mint } = await ctx.params;
  if (!isSolanaAddress(mint)) return fail("INVALID_INPUT", "This is not a valid Solana address.");

  try {
    const account = await getAccount(mint, { signal: request.signal });
    if (account.kind !== "mint" || !account.ownerProgram) return fail("NOT_FOUND", "This address is not a token mint.");
    const { rows: holders, holding } = await getLargestHolders(mint, account.ownerProgram, { signal: request.signal });

    const owners: HoldersResponse["owners"] = {};
    try {
      const full = await getAccounts([...new Set(holders.map((h) => h.owner).filter((o): o is string => !!o))], { signal: request.signal });
      for (const [a, s] of Object.entries(full)) owners[a] = { kind: s.kind, ownerProgram: s.ownerProgram };
    } catch (err) {
      // The amounts are known. What kind of address an owner is only adds to them.
      if (!(err instanceof RpcError)) throw err;
    }

    const labels: Record<string, KnownLabel> = {};
    for (const [a, o] of Object.entries(owners)) {
      for (const named of [a, o.ownerProgram]) {
        const l = named ? labelFor(named) : undefined;
        if (named && l) labels[named] = l;
      }
    }
    const body: HoldersResponse = { mint, holders, holding, owners, labels, fetchedAt: Date.now() };
    return ok(body, 300);
  } catch (err) {
    return failFrom(err);
  }
}
