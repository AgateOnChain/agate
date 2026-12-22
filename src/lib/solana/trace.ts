import "server-only";
import { firstFunding, type FundingHop } from "@/lib/roots/funding";
import { getAccounts, getSignatures, getTx, type SignatureRow } from "./fetch";
import { labelFor } from "./labels";
import { hasKeyedProvider } from "./rpc";
import type { KnownLabel } from "./types";

const PAGE = 1000;
/** How many of the oldest successful transactions are read to find the first incoming SOL. */
const CANDIDATES = 10;

/**
 * One step of a funding trace: the oldest transactions of an address, and the
 * first of them in which SOL arrives.
 *
 * A node lists signatures newest first, so reaching the oldest means reading
 * the whole list. That is bounded: an address with more history than the
 * budget is reported as such instead of being read for minutes.
 */
export async function getFundingHop(address: string, opts: { signal?: AbortSignal } = {}): Promise<FundingHop> {
  const maxPages = hasKeyedProvider() ? 10 : 4;
  let before: string | undefined;
  let last: SignatureRow[] = [];
  let previous: SignatureRow[] = [];
  let read = 0;
  let complete = false;
  for (let page = 0; page < maxPages; page += 1) {
    const rows = await getSignatures(address, PAGE, before, opts);
    read += rows.length;
    if (rows.length) {
      previous = last;
      last = rows;
    }
    if (rows.length < PAGE) {
      complete = true;
      break;
    }
    before = rows[rows.length - 1].signature;
  }

  const base: FundingHop = { address, status: "no-history", signaturesRead: read, firstSeen: null, funding: null, accounts: {}, labels: {} };
  if (read === 0) return base;
  if (!complete) return { ...base, status: "too-much-history" };

  // Oldest first. The page before the last one fills up the list when the last page is short.
  const oldestFirst = [...previous, ...last].reverse();
  const firstSeen = { sig: oldestFirst[0].signature, blockTime: oldestFirst[0].blockTime };
  const candidates = oldestFirst.filter((r) => !r.failed).slice(0, CANDIDATES);

  for (const row of candidates) {
    const tx = await getTx(row.signature, opts);
    const funding = firstFunding([tx], address);
    if (!funding) continue;
    const named = [address, ...funding.sources.map((s) => s.address)];
    const summaries = await getAccounts(named, opts);
    const accounts: FundingHop["accounts"] = {};
    const labels: Record<string, KnownLabel> = {};
    for (const a of named) {
      const s = summaries[a];
      if (s) accounts[a] = { kind: s.kind, ownerProgram: s.ownerProgram };
      for (const key of [a, s?.ownerProgram, ...funding.sources.map((x) => x.program)]) {
        const label = labelFor(key);
        if (key && label) labels[key] = label;
      }
    }
    return { ...base, status: "found", firstSeen, funding, accounts, labels };
  }
  return { ...base, status: "no-incoming", firstSeen };
}
