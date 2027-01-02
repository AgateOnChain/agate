import { AT_MOST, getPools, type PoolReading } from "@/lib/solana/pools";
import { isSolanaAddress } from "@/lib/solana/validate";
import { fail, failFrom, ok } from "@/lib/server/respond";

export type PoolResponse = PoolReading & { fetchedAt: number };

/**
 * The pools a token trades in, and what they pay at which price. `at` names token accounts of exchanges among the
 * token's largest ones, which lead to pools the mint alone does not. Short-lived: every trade changes them.
 */
export async function GET(request: Request, { mint }: { mint: string }) {
  if (!isSolanaAddress(mint)) return fail("INVALID_INPUT", "This is not a valid Solana address.");
  const at = [...new Set((new URL(request.url).searchParams.get("at") ?? "").split(",").filter(Boolean))];
  if (at.length > AT_MOST || !at.every(isSolanaAddress)) return fail("INVALID_INPUT", `Name up to ${AT_MOST} valid Solana addresses.`);

  try {
    const body: PoolResponse = { ...(await getPools(mint, at, { signal: request.signal })), fetchedAt: Date.now() };
    return ok(body, 15);
  } catch (err) {
    return failFrom(err);
  }
}
