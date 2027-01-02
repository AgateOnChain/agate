import { getPools, type PoolReading } from "@/lib/solana/pools";
import { isSolanaAddress } from "@/lib/solana/validate";
import { fail, failFrom, ok } from "@/lib/server/respond";

export type PoolResponse = PoolReading & { fetchedAt: number };

/** The pools a token trades in, and what they pay at which price. Short-lived: every trade changes them. */
export async function GET(request: Request, { mint }: { mint: string }) {
  if (!isSolanaAddress(mint)) return fail("INVALID_INPUT", "This is not a valid Solana address.");

  try {
    const body: PoolResponse = { ...(await getPools(mint, { signal: request.signal })), fetchedAt: Date.now() };
    return ok(body, 15);
  } catch (err) {
    return failFrom(err);
  }
}
