/**
 * Look-alike addresses.
 *
 * A shortened address shows only its first and last characters. Two different addresses can agree
 * at both ends, by chance or because one was generated to resemble the other. A view that prints
 * two such addresses in the usual short form shows the same thing twice, or nearly, and a reader
 * who recognises an address by its ends can pick the wrong one. This module finds such pairs in a
 * set of addresses and gives each member a short form that still tells it apart.
 *
 * It establishes one fact only: the characters match. It says nothing about who created or
 * controls either address.
 */

/** Characters of each end that the usual short form shows. */
export const SHORT_HEAD = 4;
export const SHORT_TAIL = 4;

export interface LookAlikeRule {
  /** Characters that have to agree at the start, and at the end. */
  each: number;
  /** Characters that have to agree at both ends together. */
  total: number;
}

/**
 * Three characters at each end and seven in all. Imitations seen on mainnet match four at one end
 * and three or four at the other. Two unrelated addresses agree in seven given places about once
 * in 2.2 trillion pairs (58 to the power of 7), so a match in one wallet's history is not expected
 * by chance.
 */
export const LOOKALIKE_RULE: LookAlikeRule = { each: 3, total: 7 };

/** How many characters two strings share from the start. */
export function sharedStart(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i += 1;
  return i;
}

/** How many characters two strings share from the end. */
export function sharedEnd(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[a.length - 1 - i] === b[b.length - 1 - i]) i += 1;
  return i;
}

/** Whether two different addresses agree at both ends closely enough to be mistaken for each other. */
export function resembles(a: string, b: string, rule: LookAlikeRule = LOOKALIKE_RULE): boolean {
  if (a === b) return false;
  const start = sharedStart(a, b);
  if (start < rule.each) return false;
  const end = sharedEnd(a, b);
  return end >= rule.each && start + end >= rule.total;
}

/** For every address in the set that resembles a different one: those others, sorted. */
export function findLookAlikes(addresses: Iterable<string>, rule: LookAlikeRule = LOOKALIKE_RULE): Map<string, string[]> {
  // Only addresses with the same first and last `each` characters can be a pair, so compare within those.
  const buckets = new Map<string, string[]>();
  for (const a of new Set(addresses)) {
    if (a.length < rule.each * 2) continue;
    const key = `${a.slice(0, rule.each)}…${a.slice(-rule.each)}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(a);
    else buckets.set(key, [a]);
  }
  const out = new Map<string, string[]>();
  const add = (a: string, b: string) => {
    const list = out.get(a);
    if (list) list.push(b);
    else out.set(a, [b]);
  };
  for (const bucket of buckets.values()) {
    for (let i = 0; i < bucket.length; i += 1) {
      for (let k = i + 1; k < bucket.length; k += 1) {
        if (!resembles(bucket[i], bucket[k], rule)) continue;
        add(bucket[i], bucket[k]);
        add(bucket[k], bucket[i]);
      }
    }
  }
  for (const list of out.values()) list.sort();
  return out;
}

/**
 * A short form of `address` that cannot be taken for the short form of any of `others`.
 *
 * The start grows, because an address is read from the left, to two characters past the last one
 * it shares with a look-alike, so the difference is never a single glyph. When the starts agree
 * for more than `maxHead` characters the end grows instead. The result is the whole address when
 * nothing shorter is unambiguous.
 */
export function distinctShort(address: string, others: readonly string[], head = SHORT_HEAD, tail = SHORT_TAIL, maxHead = 12): string {
  let h = head;
  let t = tail;
  for (const other of others) {
    if (other === address) continue;
    const start = sharedStart(address, other);
    if (start + 2 <= maxHead) h = Math.max(h, start + 2);
    else t = Math.max(t, sharedEnd(address, other) + 2);
  }
  if (h + t + 1 >= address.length) return address;
  return `${address.slice(0, h)}…${address.slice(-t)}`;
}
