import type { NextRequest } from "next/server";
import { getFundingHop } from "@/lib/solana/trace";
import { isSolanaAddress } from "@/lib/solana/validate";
import { fail, failFrom, guard, ok } from "@/lib/server/respond";

/** One step of a funding trace: where this address got its first SOL. The browser asks for the next step itself. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/account/[address]/funding">) {
  const limited = guard(request, "activity");
  if (limited) return limited;
  const { address } = await ctx.params;
  if (!isSolanaAddress(address)) return fail("INVALID_INPUT", "This is not a valid Solana address.");

  try {
    const hop = await getFundingHop(address, { signal: request.signal });
    // A first funding never changes once it is finalized. An address without history can get one any moment.
    return ok(hop, hop.status === "found" ? 3600 : 30);
  } catch (err) {
    return failFrom(err);
  }
}
