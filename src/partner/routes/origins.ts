import { getOrigins, type Origin } from "@/lib/solana/origin";
import { fail, failFrom, ok } from "@/lib/server/respond";
import { ORIGINS_MAX } from "@/lib/token/check";
import { isSolanaAddress } from "@/lib/solana/validate";

export interface OriginsResponse {
  /** Keyed by wallet. One that could not be read is missing. */
  origins: Record<string, Origin>;
}

/** When a few wallets were first used and who paid for their start. The holder check of a token asks this about its largest owners. */
export async function GET(request: Request) {
  const wallets = [...new Set((new URL(request.url).searchParams.get("of") ?? "").split(",").filter(Boolean))];
  if (wallets.length === 0 || wallets.length > ORIGINS_MAX) return fail("INVALID_INPUT", `Name between one and ${ORIGINS_MAX} wallets.`);
  if (!wallets.every(isSolanaAddress)) return fail("INVALID_INPUT", "One of these is not a valid Solana address.");
  try {
    const origins = await getOrigins(wallets, { signal: request.signal });
    // An incomplete answer is asked for again sooner.
    return ok({ origins } satisfies OriginsResponse, Object.keys(origins).length === wallets.length ? 600 : 15);
  } catch (err) {
    return failFrom(err);
  }
}
