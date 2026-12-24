import type { NextRequest } from "next/server";
import { getActivity } from "@/lib/solana/fetch";
import type { AccountKind } from "@/lib/solana/types";
import { isSolanaAddress } from "@/lib/solana/validate";
import { fail, failFrom, guard, ok } from "@/lib/server/respond";

const KINDS = new Set(["wallet", "pda", "token-account", "mint", "program", "program-account", "unfunded"]);

export async function GET(request: NextRequest, ctx: RouteContext<"/api/account/[address]/activity">) {
  const limited = guard(request, "activity");
  if (limited) return limited;
  const { address } = await ctx.params;
  if (!isSolanaAddress(address)) return fail("INVALID_INPUT", "This is not a valid Solana address.");

  const q = request.nextUrl.searchParams;
  const limitRaw = q.get("limit");
  const limit = limitRaw === null ? undefined : Number(limitRaw);
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 200)) {
    return fail("INVALID_INPUT", "limit must be a whole number between 1 and 200.");
  }
  const cursor = q.get("cursor") ?? undefined;
  if (cursor && cursor.length > 2000) return fail("INVALID_INPUT", "The cursor is not valid.");
  const kindRaw = q.get("kind") ?? "wallet";
  if (!KINDS.has(kindRaw)) return fail("INVALID_INPUT", "Unknown account kind.");
  // Token accounts are only merged in for addresses that can own them.
  const kind: AccountKind = kindRaw === "pda" || kindRaw === "program-account" ? "wallet" : (kindRaw as AccountKind);

  try {
    const page = await getActivity(address, { limit, cursor, kind }, { signal: request.signal });
    // An old newest page would show the live view what it saw at its last look.
    return cursor ? ok(page, 300) : ok(page, 15, 0);
  } catch (err) {
    return failFrom(err);
  }
}
