import "server-only";
import { TtlCache } from "@/lib/cache";
import { firstFunding } from "@/lib/roots/funding";
import { getSignatures, getTx, type SignatureRow } from "./fetch";
import { mapLimit, RpcError } from "./rpc";
import type { ParsedTx } from "./types";

/**
 * How a wallet began: when it was first used, and who sent it its first SOL. For a wallet with a long history,
 * whether it trades like a machine instead.
 *
 * This is the short form of a funding trace, made to be asked for twenty wallets at once. It looks at the
 * newest 1,000 transactions only. The start of a wallet with more is not looked for.
 */
export interface Origin {
  /** "read": the whole history was seen. "long": there is more of it than one page. "none": there is no history. */
  status: "read" | "long" | "none";
  /** Time of its first transaction, in seconds. Null unless the whole history was seen. */
  firstSeen: number | null;
  /** Its newest 1,000 transactions fit into one day and the latest is a trade it signed. An exchange is as busy, but does not trade here. */
  bot: boolean;
  /** Who sent the first SOL. `busy` is an address with a long history of its own, such as an exchange: it pays for wallets that have nothing to do with each other. */
  funder: { address: string; busy: boolean } | null;
}

export interface OriginSource {
  signatures(address: string, limit: number): Promise<SignatureRow[]>;
  tx(sig: string): Promise<ParsedTx>;
}

export const HISTORY_PAGE = 1000;
/** How many of the oldest successful transactions are read to find the first SOL. */
const CANDIDATES = 3;
const DAY = 86_400;

/** Whether a wallet with a full page of transactions made them faster than a person could, by trading. */
async function tradesLikeAMachine(address: string, rows: SignatureRow[], source: OriginSource): Promise<boolean> {
  const newest = rows[0].blockTime;
  const oldest = rows[rows.length - 1].blockTime;
  if (newest === null || oldest === null || newest - oldest >= DAY) return false;
  const latest = rows.find((r) => !r.failed);
  if (!latest) return false;
  const tx = await source.tx(latest.signature);
  return tx.category === "swap" && tx.signers.includes(address);
}

export async function readOrigin(address: string, source: OriginSource): Promise<Origin> {
  const rows = await source.signatures(address, HISTORY_PAGE);
  if (rows.length === 0) return { status: "none", firstSeen: null, bot: false, funder: null };
  if (rows.length >= HISTORY_PAGE) return { status: "long", firstSeen: null, bot: await tradesLikeAMachine(address, rows, source), funder: null };

  const oldestFirst = [...rows].reverse();
  const origin: Origin = { status: "read", firstSeen: oldestFirst[0].blockTime, bot: false, funder: null };
  for (const row of oldestFirst.filter((r) => !r.failed).slice(0, CANDIDATES)) {
    const from = firstFunding([await source.tx(row.signature)], address)?.sources[0]?.address;
    if (!from) continue;
    const history = await source.signatures(from, HISTORY_PAGE);
    return { ...origin, funder: { address: from, busy: history.length >= HISTORY_PAGE } };
  }
  return origin;
}

const origins = new TtlCache<Origin>(5000);
/** Who paid first never changes. How long a history is does, slowly. */
const ORIGIN_TTL = 6 * 60 * 60 * 1000;

/** The origins of several wallets. One the provider refused is left out: it was not read, which is not the same as having no history. */
export async function getOrigins(addresses: string[], opts: { signal?: AbortSignal } = {}): Promise<Record<string, Origin>> {
  const source: OriginSource = {
    signatures: (address, limit) => getSignatures(address, limit, undefined, opts),
    tx: (sig) => getTx(sig, opts),
  };
  let refusal: RpcError | null = null;
  const found = await mapLimit(addresses, 3, async (address) => {
    const kept = origins.get(address);
    if (kept) return kept.value;
    try {
      const origin = await readOrigin(address, source);
      if (origin.status !== "none") origins.set(address, origin, ORIGIN_TTL);
      return origin;
    } catch (err) {
      if (!(err instanceof RpcError)) throw err;
      refusal = err;
      return null;
    }
  });
  if (refusal && found.every((o) => o === null)) throw refusal;
  return Object.fromEntries(addresses.flatMap((a, i) => (found[i] ? [[a, found[i]]] : [])));
}
