"use client";

/** The last sealed question as it left this browser, for the note that shows what Agate received. */
export interface Sent {
  bytes: Uint8Array;
  /** How many questions were sent since the page was opened. */
  count: number;
}

let last: Sent | null = null;
const watchers = new Set<() => void>();

export const lastSent = () => last;

export function noteSent(bytes: Uint8Array) {
  last = { bytes, count: (last?.count ?? 0) + 1 };
  watchers.forEach((call) => call());
}

export function onSent(call: () => void) {
  watchers.add(call);
  return () => void watchers.delete(call);
}
