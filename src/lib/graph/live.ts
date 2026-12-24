/**
 * Keeping a network current while someone looks at it: the newest page of activity is read again
 * from time to time and joined to what is already loaded.
 */

export const LIVE = {
  /** Milliseconds between two looks. The shared cache holds a newest page for 15 seconds, so asking sooner brings nothing. */
  every: 20_000,
  /** The longest pause after refusals, in milliseconds. */
  longest: 300_000,
  /** Transactions asked for in one look: the size of the page a network starts with, so both come from the same cache. */
  page: 12,
  /** Further pages one look may read to reach what is already loaded. */
  catchUp: 2,
} as const;

export interface Joined<T> {
  /** Everything, newest first. The list that was passed in when nothing is new. */
  txs: T[];
  /** Signatures that were not loaded before, newest first. */
  added: string[];
  /** True when the page does not reach back to what was loaded: transactions in between can be missing. */
  gap: boolean;
}

/** Joins the newest page to the loaded transactions. Both are ordered newest first, and both orders are kept. */
export function joinNewest<T extends { sig: string }>(loaded: T[], page: T[]): Joined<T> {
  const place = new Map(loaded.map((t, i) => [t.sig, i]));
  const added = page.filter((t) => !place.has(t.sig)).map((t) => t.sig);
  if (added.length === 0) return { txs: loaded, added, gap: false };

  const txs: T[] = [];
  let next = 0;
  for (const t of page) {
    const at = place.get(t.sig);
    if (at === undefined) txs.push(t);
    // Whatever was loaded before this one and is missing from the page keeps its place ahead of it.
    else for (; next <= at; next++) txs.push(loaded[next]);
  }
  for (; next < loaded.length; next++) txs.push(loaded[next]);
  return { txs, added, gap: loaded.length > 0 && added.length === page.length };
}

/**
 * One look. The newest page is shown as soon as it is in. When more happened than it holds, further pages are read
 * until they meet what was loaded, within limits. `show` gets every page read so far, and whether something is
 * missing between them and what was loaded. A refusal is passed on after the gap it leaves was shown.
 */
export async function readNewest<P extends { txs: { sig: string }[]; cursor: string | null }>(
  loaded: () => { sig: string }[],
  ask: (params: { limit: string } | { cursor: string }) => Promise<P>,
  show: (pages: P[], gap: boolean) => void,
): Promise<void> {
  const pages = [await ask({ limit: String(LIVE.page) })];
  const before = loaded();
  const open = () => joinNewest(before, pages.flatMap((p) => p.txs)).gap;
  try {
    while (pages.length <= LIVE.catchUp && open()) {
      const { cursor } = pages[pages.length - 1];
      if (!cursor) break;
      show([...pages], false);
      pages.push(await ask({ cursor }));
    }
  } finally {
    show([...pages], open());
  }
}

/** Milliseconds until the next look, after so many refusals in a row. `asked` is the pause the provider wants, in seconds. */
export function nextWait(refusals: number, asked = 0): number {
  return Math.min(LIVE.longest, Math.max(LIVE.every * 2 ** Math.min(refusals, 10), asked * 1000));
}

/** The lines the arrived transactions run along. A line stands where its oldest arrival stands, so the newest is shown last. `sigs` is ordered newest first. */
export function arrivedLines(lines: Iterable<{ id: string; txs: ReadonlySet<string> }>, sigs: ReadonlySet<string>): string[] {
  const order = [...sigs];
  const found: { id: string; at: number }[] = [];
  for (const line of lines) {
    const at = order.findLastIndex((sig) => line.txs.has(sig));
    if (at >= 0) found.push({ id: line.id, at });
  }
  return found.sort((a, b) => b.at - a.at).map((f) => f.id);
}
