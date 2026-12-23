import type { NextRequest } from "next/server";
import { getLaunch, type LaunchReading } from "@/lib/solana/launch";
import { isSolanaAddress } from "@/lib/solana/validate";
import { fail, failFrom, guard, ok } from "@/lib/server/respond";

export type LaunchResponse = LaunchReading & { fetchedAt: number };

/**
 * The block a token was created in and who was left with tokens by its end.
 * Reaching the oldest block of an account means reading its whole list of
 * signatures, so this route has a request budget of its own.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/token/[mint]/launch">) {
  const limited = guard(request, "launch");
  if (limited) return limited;
  const { mint } = await ctx.params;
  if (!isSolanaAddress(mint)) return fail("INVALID_INPUT", "This is not a valid Solana address.");

  try {
    const reading = await getLaunch(mint, { signal: request.signal });
    const body: LaunchResponse = { ...reading, fetchedAt: Date.now() };
    // A finalized creation block never changes. What its buyers hold now does.
    return ok(body, reading.status === "found" ? 60 : 300);
  } catch (err) {
    return failFrom(err);
  }
}
